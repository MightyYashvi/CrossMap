import json
import sys

sys.argv = ["x"]
sys.path.insert(0, "pipeline")
from enrich_rules import value_in_text

for doc in ["FFFM-A", "FF-B", "IM"]:
    path = f"data/output/{doc}_enriched.json"
    rules = json.load(open(path))
    for r in rules:
        if r.get("extra"):
            r["flags"] = [
                f"limit value '{lim['value']}' not found in text"
                for lim in r["extra"]["limits"]
                if not value_in_text(lim["value"], r["original_text"])
            ]
            r["needs_review"] = bool(r["flags"]) or r["extra"]["confidence"] < 0.7
    json.dump(rules, open(path, "w"), indent=2, ensure_ascii=False)
    print(doc, "->", len(rules), "rules,", sum(r["needs_review"] for r in rules), "need review")
