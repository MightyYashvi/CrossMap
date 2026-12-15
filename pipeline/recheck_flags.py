"""Recompute review flags on enriched files without calling the LLM again.

Usage: python pipeline/recheck_flags.py
"""
import json
import os
import sys

sys.argv = sys.argv[:1]
sys.path.insert(0, os.path.dirname(__file__))
from enrich_rules import value_in_text  # noqa: E402

DOCS = ["FFFM-A", "FF-B", "IM", "PDPA", "DPDP"]

for doc in DOCS:
    path = f"data/output/{doc}_enriched.json"
    if not os.path.exists(path):
        print(f"{doc} -> not enriched yet, skipped")
        continue
    rules = json.load(open(path))
    for r in rules:
        extra = r.get("extra")
        if not extra:
            continue
        r["flags"] = [f"limit value {l['value']!r} not found in text"
                      for l in extra.get("limits", [])
                      if not value_in_text(l["value"], r["original_text"])]
        r["needs_review"] = bool(r["flags"]) or extra.get("confidence", 1) < 0.7
    json.dump(rules, open(path, "w"), indent=2, ensure_ascii=False)
    review = [r["code"] for r in rules if r.get("needs_review")]
    print(f"{doc} -> {len(rules)} rules, {len(review)} need review {review if review else ''}")
