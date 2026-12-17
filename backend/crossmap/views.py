"""The views the website shows, computed from rules + matches (+ human reviews).

coverage    for one document pair: what each rule of A matches in B, or "not covered"
expansion   "I follow X, now I'm adding Y: what's new for me?" (also: FF-B -> FFFM-A level-up)
ladder      GECA strictness ladder: the same criterion across standards, strictest first
checklist   GreenNest: one to-do list across privacy + ecolabel, with the proof to keep
proof       "map once, comply many": which piece of proof covers how many rules
export      flat tables for CSV / Excel
"""
from __future__ import annotations

import re
from collections import Counter, defaultdict

from . import config
from .numeric import show
from .store import final_label, final_side

MATCH_PRIORITY = {"equivalent": 0, "stricter": 1, "conflicting": 2}


def is_company_duty(r: dict) -> bool:
    """False for law sections about the regulator itself (the Board, its members, appeals to tribunals)."""
    ex = r.get("extra") or {}
    topic = ex.get("topic", "other")
    if topic in config.NON_COMPANY_TOPICS:
        return False
    if topic == "other" and config.family_of(r["source_doc"]) == "privacy":
        text = f"{r.get('section', '')} {ex.get('summary', '')}"
        return not re.search(config.REGULATOR_WORDS, text)
    return True


def _brief(r: dict) -> dict:
    ex = r.get("extra") or {}
    return {
        "rule_id": r["rule_id"], "doc": r["source_doc"], "code": r["code"], "section": r.get("section", ""),
        "summary": ex.get("summary", ""), "topic": ex.get("topic", "other"),
        "limits": [f"{l.get('item')}: {l.get('comparator')} {show(l)}" for l in ex.get("limits", [])],
        "evidence_types": ex.get("evidence_types", []), "page": r.get("page"),
    }


def _links(matches: list[dict]) -> dict[str, list[dict]]:
    """rule_id -> live matches touching it (no_match and rejected ones dropped), seen from that rule."""
    out = defaultdict(list)
    for m in matches:
        lab = final_label(m)
        if lab == "no_match":
            continue
        side = final_side(m)
        for me, other, my_side in ((m["rule_a"], m["rule_b"], "a"), (m["rule_b"], m["rule_a"], "b")):
            out[me].append({
                "match_id": m["match_id"], "other_rule": other,
                "label": lab, "stricter": None if side is None else ("this" if side == my_side else "other"),
                "reason": m.get("reason", ""), "confidence": m.get("confidence"),
                "needs_human": m.get("needs_human", False), "status": m.get("status", "pending"),
            })
    return out


def _doc_of(rule_id: str, by_id: dict) -> str:
    return by_id[rule_id]["source_doc"] if rule_id in by_id else rule_id


# ---------------------------------------------------------------- coverage ---
def coverage(rules: list[dict], matches: list[dict], doc_a: str, doc_b: str) -> dict:
    by_id = {r["rule_id"]: r for r in rules}
    links = _links(matches)
    rows, counts = [], Counter()
    for r in (r for r in rules if r["source_doc"] == doc_a):
        ms = [dict(l, other_doc=_doc_of(l["other_rule"], by_id)) for l in links.get(r["rule_id"], [])]
        ms = [l for l in ms if l["other_doc"] == doc_b]
        ms.sort(key=lambda l: (MATCH_PRIORITY[l["label"]], -(l["confidence"] or 0)))
        status = ms[0]["label"] if ms else "not_covered"
        counts[status] += 1
        rows.append({**_brief(r), "status": status, "geca_word": config.GECA_WORDS.get(status), "matches": ms})
    return {"doc_a": doc_a, "doc_b": doc_b, "counts": dict(counts), "rules": rows}


# --------------------------------------------------------------- expansion ---
def expansion(rules: list[dict], matches: list[dict], from_doc: str, to_doc: str,
              include_regulator: bool = False) -> dict:
    """For every rule of `to_doc`: is it already covered by what you do for `from_doc`?

    new             nothing in from_doc covers it
    tougher         from_doc has it, but to_doc asks for more
    different       from_doc has something on the subject, but it works differently
    already_covered from_doc has the same rule, or a tougher one
    """
    by_id = {r["rule_id"]: r for r in rules}
    links = _links(matches)
    groups = {"new": [], "tougher": [], "different": [], "already_covered": []}
    for r in (r for r in rules if r["source_doc"] == to_doc):
        if not include_regulator and not is_company_duty(r):
            continue
        ms = [dict(l, other_doc=_doc_of(l["other_rule"], by_id)) for l in links.get(r["rule_id"], [])]
        ms = [l for l in ms if l["other_doc"] == from_doc]
        if any(l["label"] == "equivalent" or (l["label"] == "stricter" and l["stricter"] == "other") for l in ms):
            g = "already_covered"
        elif any(l["label"] == "stricter" for l in ms):
            g = "tougher"
        elif ms:
            g = "different"
        else:
            g = "new"
        groups[g].append({**_brief(r), "matches": [dict(l, other=_brief(by_id[l["other_rule"]])) for l in ms
                                                   if l["other_rule"] in by_id]})
    return {"from": from_doc, "to": to_doc, "counts": {k: len(v) for k, v in groups.items()}, **groups}


# ------------------------------------------------------------------ ladder ---
def ladder(rules: list[dict], matches: list[dict], docs: list[str] | None = None,
           topic: str | None = None) -> list[dict]:
    """Group matched criteria across standards and rank them from strictest to most relaxed."""
    docs = docs or config.FAMILIES["ecolabel"]
    by_id = {r["rule_id"]: r for r in rules if r["source_doc"] in docs}
    parent = {rid: rid for rid in by_id}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    live = [m for m in matches if m["rule_a"] in by_id and m["rule_b"] in by_id and final_label(m) != "no_match"]
    for m in live:
        parent[find(m["rule_a"])] = find(m["rule_b"])

    clusters = defaultdict(list)
    for rid in by_id:
        clusters[find(rid)].append(rid)

    out = []
    for members in clusters.values():
        cdocs = {by_id[r]["source_doc"] for r in members}
        if len(cdocs) < 2:
            continue
        score = Counter()
        edges = [m for m in live if m["rule_a"] in members]
        for m in edges:
            side = final_side(m)
            if final_label(m) == "stricter" and side:
                win, lose = (m["rule_a"], m["rule_b"]) if side == "a" else (m["rule_b"], m["rule_a"])
                score[win] += 1
                score[lose] -= 1
        topics = Counter((by_id[r].get("extra") or {}).get("topic", "other") for r in members)
        c_topic = topics.most_common(1)[0][0]
        if topic and topic != c_topic and topic not in topics:
            continue
        ordered = sorted(members, key=lambda r: (-score[r], docs.index(by_id[r]["source_doc"]), r))
        ranks, rank, prev = {}, 0, None
        for r in ordered:
            if score[r] != prev:
                rank += 1
                prev = score[r]
            ranks[r] = rank
        title = Counter(by_id[r].get("section", "") for r in members).most_common(1)[0][0]
        out.append({
            "title": title.title(), "topic": c_topic,
            "has_differences": any(final_label(m) != "equivalent" for m in edges),
            "missing_in": [d for d in docs if d not in cdocs],
            "steps": [{**_brief(by_id[r]), "rank": ranks[r], "strictness_score": score[r]} for r in ordered],
            "matches": [{"match_id": m["match_id"], "rule_a": m["rule_a"], "rule_b": m["rule_b"],
                         "label": final_label(m), "stricter_side": final_side(m), "reason": m.get("reason", ""),
                         "needs_human": m.get("needs_human", False)} for m in edges],
        })
    out.sort(key=lambda c: (not c["has_differences"], c["topic"], c["title"]))
    return out


# ------------------------------------------------------------------- proof ---
def proof_index(rules: list[dict], docs: list[str]) -> list[dict]:
    """For each kind of proof (e.g. breach_response_plan): how many rules in how many documents it serves."""
    idx = defaultdict(lambda: defaultdict(list))
    for r in rules:
        if r["source_doc"] not in docs:
            continue
        if not is_company_duty(r):
            continue
        for ev in set((r.get("extra") or {}).get("evidence_types", [])):
            if ev in ("other", "documentation"):
                continue                                   # too generic to be useful
            idx[ev][r["source_doc"]].append({"rule_id": r["rule_id"], "code": r["code"], "section": r.get("section", "")})
    out = [{"evidence_type": ev, "documents": len(by_doc), "rules": sum(len(v) for v in by_doc.values()),
            "by_document": dict(by_doc)} for ev, by_doc in idx.items()]
    out.sort(key=lambda x: (-x["documents"], -x["rules"]))
    return out


# --------------------------------------------------------------- checklist ---
def checklist(rules: list[dict], matches: list[dict], moves: list[tuple[str, str]]) -> dict:
    """One to-do list for a company making several moves at once.
    moves: [("PDPA", "DPDP"), ("FF-B", "FFFM-A")] = already follow the first, now adding the second."""
    items = []
    for from_doc, to_doc in moves:
        ex = expansion(rules, matches, from_doc, to_doc)
        for why in ("new", "tougher", "different"):
            for r in ex[why]:
                items.append({
                    "move": f"{from_doc} -> {to_doc}", "why": why, "rule_id": r["rule_id"], "doc": r["doc"],
                    "code": r["code"], "section": r["section"], "todo": r["summary"], "topic": r["topic"],
                    "limits": r["limits"], "proof_to_keep": [e for e in r["evidence_types"] if e != "other"],
                    "compared_with": [{"rule_id": m["other_rule"], "label": m["label"], "reason": m["reason"]}
                                      for m in r["matches"]],
                })
    order = {"tougher": 0, "new": 1, "different": 2}
    items.sort(key=lambda i: (i["move"], order[i["why"]], i["topic"]))
    all_docs = [d for mv in moves for d in mv]
    return {"moves": [f"{a} -> {b}" for a, b in moves], "count": len(items), "items": items,
            "proof": proof_index(rules, all_docs),
            "disclaimer": "A starting point to discuss with your advisers, not legal advice."}


# ------------------------------------------------------------------ export ---
def export_tables(rules: list[dict], matches: list[dict], docs: list[str] | None = None) -> dict[str, list[dict]]:
    """Flat rows for CSV/Excel: Matches (incl. not covered) and Rules."""
    by_id = {r["rule_id"]: r for r in rules}
    docs = docs or sorted({r["source_doc"] for r in rules})
    rows = []
    for m in matches:
        lab = final_label(m)
        if lab == "no_match" or m["doc_a"] not in docs or m["doc_b"] not in docs:
            continue
        a, b = by_id.get(m["rule_a"], {}), by_id.get(m["rule_b"], {})
        side = final_side(m)
        rows.append({
            "Document A": m["doc_a"], "Rule A": a.get("code"), "Title A": a.get("section"),
            "Document B": m["doc_b"], "Rule B": b.get("code"), "Title B": b.get("section"),
            "Label": lab, "GECA term": config.GECA_WORDS.get(lab, ""),
            "Stricter document": {"a": m["doc_a"], "b": m["doc_b"]}.get(side or "", ""),
            "Reason": m.get("reason", ""), "Confidence": m.get("confidence"),
            "Needs human": "yes" if m.get("needs_human") else "", "Review status": m.get("status", "pending"),
            "Text A": (a.get("requirement_text") or "")[:1000], "Text B": (b.get("requirement_text") or "")[:1000],
        })
    # rules that match nothing in another document of the same family
    for da in docs:
        for db in docs:
            if da == db or config.family_of(da) != config.family_of(db):
                continue
            for r in coverage(rules, matches, da, db)["rules"]:
                if r["status"] == "not_covered":
                    rows.append({"Document A": da, "Rule A": r["code"], "Title A": r["section"],
                                 "Document B": db, "Rule B": "", "Title B": "", "Label": "not_covered",
                                 "GECA term": "Unique", "Stricter document": "",
                                 "Reason": f"No matching rule found in {db}.", "Confidence": "",
                                 "Needs human": "", "Review status": "",
                                 "Text A": (by_id[r["rule_id"]].get("requirement_text") or "")[:1000], "Text B": ""})
    rule_rows = []
    for r in rules:
        if r["source_doc"] not in docs:
            continue
        ex = r.get("extra") or {}
        rule_rows.append({
            "Document": r["source_doc"], "Rule": r["code"], "Title": r.get("section"), "Page": r.get("page"),
            "What it asks": ex.get("summary"), "Topic": ex.get("topic"), "Type": ex.get("requirement_type"),
            "Limits": "; ".join(f"{l.get('item')}: {l.get('comparator')} {show(l)}" for l in ex.get("limits", [])),
            "Banned items": "; ".join(ex.get("banned_items", [])), "Applies to": "; ".join(ex.get("applies_to", [])),
            "Evidence": "; ".join(ex.get("evidence_types", [])),
            "Flags": "; ".join(r.get("flags", [])), "Original text": (r.get("requirement_text") or "")[:3000],
        })
    return {"Matches": rows, "Rules": rule_rows}
