#!/usr/bin/env python3
"""Match rules across documents: candidate search, then the AI judge.

Run from the repo root (same place you run the pipeline):

  python backend/run_matching.py --candidates-only      # just count pairs, no AI calls
  python backend/run_matching.py --limit 10             # judge the first 10 pairs (try the prompt)
  python backend/run_matching.py                        # judge everything (resumes if stopped)
  python backend/run_matching.py --heuristic            # placeholder matches, no AI (for the website)
  python backend/run_matching.py --docs PDPA DPDP       # only these documents

Writes data/output/matches.json. Already-judged pairs are skipped on the next run, so you
can stop it (Ctrl+C) and start again. Use --redo to judge everything again.
"""
from __future__ import annotations

import argparse
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from crossmap import config  # noqa: E402
from crossmap.candidates import find_candidates  # noqa: E402
from crossmap.data import load_rules  # noqa: E402
from crossmap.judge import PROMPT_VERSION, HeuristicJudge, LLMJudge, finalize  # noqa: E402
from crossmap.store import load_raw_matches, save_matches  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--docs", nargs="*", help="documents to match (default: all *_enriched.json)")
    ap.add_argument("--top-k", type=int, default=3, help="candidates per rule per document (default 3)")
    ap.add_argument("--min-sim", type=float, default=0.10, help="ignore weaker pairs (default 0.10)")
    ap.add_argument("--embed", default=config.EMBED_BACKEND, help="tfidf | fastembed | openai")
    ap.add_argument("--candidates-only", action="store_true", help="find pairs, do not call the AI")
    ap.add_argument("--heuristic", action="store_true", help="no AI: placeholder labels for building the UI")
    ap.add_argument("--limit", type=int, help="judge at most N new pairs")
    ap.add_argument("--workers", type=int, default=2, help="parallel AI calls (lower it if rate-limited)")
    ap.add_argument("--redo", action="store_true", help="judge pairs again even if already judged")
    a = ap.parse_args(argv)

    rules = load_rules(docs=a.docs)
    by_id = {r["rule_id"]: r for r in rules}
    print(f"{len(rules)} rules from {len({r['source_doc'] for r in rules})} documents")

    t0 = time.time()
    cands = find_candidates(rules, top_k=a.top_k, min_sim=a.min_sim, backend=a.embed)
    per_pair = Counter(f"{c['doc_a']} x {c['doc_b']}" for c in cands)
    print(f"{len(cands)} candidate pairs ({time.time() - t0:.1f}s): " +
          ", ".join(f"{k}: {v}" for k, v in per_pair.items()))
    if a.candidates_only:
        return

    judge = HeuristicJudge() if a.heuristic else LLMJudge()
    existing = {m["match_id"]: m for m in load_raw_matches()}
    run_docs = {r["source_doc"] for r in rules}
    # a real run replaces the placeholder matches of the documents it covers
    if not a.heuristic:
        existing = {k: v for k, v in existing.items()
                    if not (v.get("judge") == "heuristic" and v["doc_a"] in run_docs and v["doc_b"] in run_docs)}

    def done(c):
        m = existing.get(f"{c['rule_a']}__{c['rule_b']}")
        return m is not None and m.get("prompt_version") == PROMPT_VERSION and m.get("judge") == judge.name

    todo = cands if a.redo else [c for c in cands if not done(c)]
    if a.limit:
        todo = todo[: a.limit]
    print(f"{len(todo)} pairs to judge with {judge.name} ({len(cands) - len(todo)} already done)")

    def run(c):
        A, B = by_id[c["rule_a"]], by_id[c["rule_b"]]
        if isinstance(judge, HeuristicJudge):
            v = judge(A, B, c["family"], similarity=c["similarity"])
        else:
            v = judge(A, B, c["family"])
        return finalize(c, A, B, v, judge.name)

    errors = 0
    workers = 1 if isinstance(judge, HeuristicJudge) else max(1, a.workers)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(run, c): c for c in todo}
        for i, f in enumerate(as_completed(futures), 1):
            c = futures[f]
            try:
                m = f.result()
            except Exception as e:  # keep going; failed pairs are retried next run
                errors += 1
                print(f"  [{i}/{len(todo)}] {c['rule_a']} x {c['rule_b']}: ERROR {e}")
                continue
            existing[m["match_id"]] = m
            flag = " NEEDS HUMAN" if m["needs_human"] else ""
            side = f" ({m['doc_' + m['stricter_side']]} stricter)" if m["stricter_side"] else ""
            print(f"  [{i}/{len(todo)}] {m['rule_a']} x {m['rule_b']}: {m['label']}{side} "
                  f"{m['confidence']:.2f}{flag}")
            if i % 10 == 0:
                save_matches(list(existing.values()))         # save as we go
    # keep only pairs that are still candidates (e.g. after changing --top-k)
    # (pairs of documents not in this run are left untouched)
    keep = {f"{c['rule_a']}__{c['rule_b']}" for c in cands}
    final = [m for k, m in existing.items()
             if k in keep or not (m["doc_a"] in run_docs and m["doc_b"] in run_docs)]
    save_matches(final)

    labels = Counter(m["label"] for m in final)
    human = sum(m["needs_human"] for m in final)
    print(f"\nSaved {len(final)} judged pairs -> {config.DATA_DIR / 'matches.json'}")
    print("labels: " + ", ".join(f"{k} {v}" for k, v in labels.most_common()) + f"; needs a human: {human}")
    if errors:
        print(f"{errors} pairs failed - run the same command again to retry them")


if __name__ == "__main__":
    main()
