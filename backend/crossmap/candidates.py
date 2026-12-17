"""Step 1 of matching: find likely pairs cheaply, so the AI judge only sees a few.

For every two documents in the same family, each rule keeps its top-k most similar
rules in the other document (both directions). Rules with the same criterion code
(e.g. GN-2.2 in two GECA standards) are always paired too.

Similarity backends (EMBED_BACKEND):
  tfidf      word overlap, no download, no API, works offline (default)
  fastembed  free local embedding model (BAAI/bge-small-en-v1.5), pip install fastembed
  openai     embeddings API (OpenAI text-embedding-3-small or any compatible endpoint)
The final score is a blend of TF-IDF and the embedding score when an embedding backend is set.
"""
from __future__ import annotations

import math
import re
from collections import Counter
from itertools import combinations

import numpy as np

from . import config
from .data import doc_order

STOP = set("""a an the and or of to in on for by with as at be is are was were been being this that these
those it its from any all such shall may must not no other than which who whom whose under into
where when if then there their her his she he they them per each every within without upon
also only so than more less same section subsection act clause criterion provision provisions
including include includes etc""".split())


def rule_text(r: dict) -> str:
    """The text we compare: title, AI summary, the requirement, and the names of any limits."""
    ex = r.get("extra") or {}
    limits = " ".join(l.get("item", "") for l in ex.get("limits", []))
    return " ".join([
        r.get("section", ""), r.get("section", ""),          # title counts double
        ex.get("summary", ""), r.get("requirement_text", "")[:1500], limits,
    ])


def _stem(w: str) -> str:
    for suf in ("ations", "ation", "ings", "ing", "ies", "ed", "es", "s"):
        if w.endswith(suf) and len(w) - len(suf) >= 4:
            return w[: -len(suf)] + ("y" if suf == "ies" else "")
    return w


# Different rulebooks use different words for the same duty. Each word below also adds a
# shared "concept" token, so "erase" in one law can meet "retention" in another.
CONCEPTS = {
    "retention": "retain retention erase erasure delete deletion dispose destroy destruction cease",
    "security": "protect protection security safeguard safeguards unauthorised unauthorized",
    "breach": "breach breaches notifiable incident",
    "consent": "consent consents withdraw withdrawal agree agreement",
    "notice": "notice notify notification inform purpose purposes",
    "access": "access summary obtain",
    "correction": "correct correction completion update inaccurate accuracy accurate",
    "transfer": "transfer overseas outside abroad cross-border country territory",
    "officer": "officer dpo responsible designate appoint",
    "grievance": "grievance complaint complaints redress redressal",
    "penalty": "penalty penalties fine fines offence offences",
    "appeal": "appeal appeals tribunal",
    "warranty": "warranty guarantee",
    "children": "child children minor infant parent guardian",
    "voc": "voc tvoc volatile emission emissions",
    "recycling": "recycling recyclable recycle resin plastic",
}
_CONCEPT_OF = {_stem(w): c for c, words in CONCEPTS.items() for w in words.split()}


def _tokens(text: str) -> list[str]:
    words = [_stem(w) for w in re.findall(r"[a-z][a-z0-9\-]+", text.lower()) if w not in STOP]
    concepts = [f"#{_CONCEPT_OF[w]}" for w in words if w in _CONCEPT_OF]
    return words + [f"{a}_{b}" for a, b in zip(words, words[1:])] + concepts


def tfidf_matrix(texts: list[str]) -> np.ndarray:
    """Rows are L2-normalised TF-IDF vectors (sublinear tf), so a dot product is cosine similarity."""
    docs = [Counter(_tokens(t)) for t in texts]
    df = Counter(term for d in docs for term in d)
    vocab = {t: i for i, t in enumerate(sorted(t for t, c in df.items() if c >= 1))}
    n = len(texts)
    idf = np.zeros(len(vocab))
    for t, i in vocab.items():
        idf[i] = math.log((1 + n) / (1 + df[t])) + 1
    m = np.zeros((n, len(vocab)), dtype=np.float32)
    for r, d in enumerate(docs):
        for t, c in d.items():
            m[r, vocab[t]] = (1 + math.log(c)) * idf[vocab[t]]
    norms = np.linalg.norm(m, axis=1, keepdims=True)
    return m / np.where(norms == 0, 1, norms)


def embed_matrix(texts: list[str], backend: str) -> np.ndarray | None:
    if backend == "tfidf":
        return None
    if backend == "fastembed":
        from fastembed import TextEmbedding  # pip install fastembed
        model = TextEmbedding(config.EMBED_MODEL or "BAAI/bge-small-en-v1.5")
        m = np.array(list(model.embed(texts)), dtype=np.float32)
    elif backend == "openai":
        from openai import OpenAI
        client = OpenAI(api_key=config.LLM_API_KEY, base_url=config.LLM_BASE_URL)
        model = config.EMBED_MODEL or "text-embedding-3-small"
        vecs = []
        for i in range(0, len(texts), 64):
            resp = client.embeddings.create(model=model, input=[t[:6000] for t in texts[i:i + 64]])
            vecs += [d.embedding for d in resp.data]
        m = np.array(vecs, dtype=np.float32)
    else:
        raise ValueError(f"unknown EMBED_BACKEND {backend!r} (use tfidf, fastembed or openai)")
    return m / np.linalg.norm(m, axis=1, keepdims=True)


SUBSECTION = re.compile(r"(?:^|\s)\((?:\d+[A-Z]?|[a-z]{1,2})\)\s")


def chunks(r: dict) -> list[str]:
    """Split a long rule into its subsections, '(1) ... (2) ...'. Laws often pack several
    duties into one section (India's DPDP s.8 covers security, breach notice, erasure and the DPO),
    so a short rule elsewhere should be able to match just the relevant subsection."""
    text = r.get("requirement_text", "")
    parts = [p.strip() for p in SUBSECTION.split(text) if len(p.strip()) > 40]
    head = r.get("section", "")
    return [f"{head} {p[:800]}" for p in parts] or [rule_text(r)]


def _max_chunk_similarity(rules: list[dict]) -> np.ndarray:
    owner, texts = [], []
    for i, r in enumerate(rules):
        for c in chunks(r):
            owner.append(i)
            texts.append(c)
    m = tfidf_matrix(texts)
    cs = m @ m.T
    owner = np.array(owner)
    n = len(rules)
    out = np.zeros((n, n), dtype=np.float32)
    # max over chunk pairs for every rule pair
    for i in range(n):
        rows = cs[owner == i]
        best_per_chunk = rows.max(axis=0)
        out[i] = np.array([best_per_chunk[owner == j].max() for j in range(n)])
    return np.maximum(out, out.T)


def similarity(rules: list[dict], backend: str | None = None) -> np.ndarray:
    """Rule-by-rule similarity, 0-1: whole-rule TF-IDF blended with the best-matching subsection."""
    backend = backend or config.EMBED_BACKEND
    texts = [rule_text(r) for r in rules]
    s = tfidf_matrix(texts)
    sim = 0.5 * (s @ s.T) + 0.5 * _max_chunk_similarity(rules)
    e = embed_matrix(texts, backend)
    if e is not None:
        # embedding cosines for short texts sit around 0.5-0.9; rescale before blending
        es = np.clip((e @ e.T - 0.5) / 0.5, 0, 1)
        sim = 0.5 * sim + 0.5 * es
    return np.clip(sim, 0, 1)


GENERIC_TOPICS = {"other", "general", "regulator_admin", "definitions_scope", "enforcement_penalties"}


def find_candidates(rules: list[dict], top_k: int = 3, min_sim: float = 0.10,
                    backend: str | None = None) -> list[dict]:
    """Return candidate pairs [{rule_a, rule_b, doc_a, doc_b, family, similarity, reason}],
    each pair once, with rule_a from the document that comes first in document order."""
    sim = similarity(rules, backend)
    by_doc: dict[str, list[int]] = {}
    for i, r in enumerate(rules):
        by_doc.setdefault(r["source_doc"], []).append(i)
    order = doc_order(list(by_doc))
    docs = sorted(by_doc, key=order.get)

    pairs: dict[tuple[int, int], dict] = {}

    def add(i, j, why):
        key = (i, j)
        if key not in pairs:
            pairs[key] = {"similarity": round(float(sim[i, j]), 4), "why": set()}
        pairs[key]["why"].add(why)

    for da, db in combinations(docs, 2):
        if config.family_of(da) != config.family_of(db):
            continue                      # never compare across families
        ia, ib = by_doc[da], by_doc[db]
        block = sim[np.ix_(ia, ib)]
        # top-k in both directions
        for r, i in enumerate(ia):
            for c in np.argsort(-block[r])[:top_k]:
                if block[r, c] >= min_sim or c == np.argmax(block[r]):
                    add(i, ib[c], "top_k")
        for c, j in enumerate(ib):
            for r in np.argsort(-block[:, c])[:top_k]:
                if block[r, c] >= min_sim or r == np.argmax(block[:, c]):
                    add(ia[r], j, "top_k")
        # laws: each rule also meets its 2 closest rules on the same topic (from the pipeline).
        # (GECA standards share criterion codes instead, handled below.)
        for src, dst, transpose in (((ia, ib, False), (ib, ia, True)) if config.family_of(da) == "privacy" else ()):
            for i in src:
                t = (rules[i].get("extra") or {}).get("topic", "other")
                if t in GENERIC_TOPICS:
                    continue
                same = [j for j in dst if (rules[j].get("extra") or {}).get("topic") == t]
                for j in sorted(same, key=lambda j: -sim[i, j])[:2]:
                    add(*((j, i) if transpose else (i, j)), "same_topic")
        # same criterion code in two standards of the same scheme (GECA GN-2.2 <-> GN-2.2)
        codes_b = {rules[j]["code"]: j for j in ib}
        for i in ia:
            j = codes_b.get(rules[i]["code"])
            if j is not None and config.family_of(da) == "ecolabel":
                add(i, j, "same_code")

    out = []
    for (i, j), v in pairs.items():
        a, b = rules[i], rules[j]
        out.append({
            "rule_a": a["rule_id"], "rule_b": b["rule_id"],
            "doc_a": a["source_doc"], "doc_b": b["source_doc"],
            "family": config.family_of(a["source_doc"]),
            "similarity": v["similarity"], "why": sorted(v["why"]),
        })
    out.sort(key=lambda p: (order[p["doc_a"]], order[p["doc_b"]], p["rule_a"], -p["similarity"]))
    return out
