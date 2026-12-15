"""Suggest extra columns that fit a set of documents.

Every rule already has the base columns (ID, requirement, topic, strictness, evidence).
This asks the LLM which EXTRA columns would help for this kind of document
(e.g. limit/unit for ecolabels, "who it applies to" for privacy laws).
The website shows these as tickboxes.

Usage:
    python pipeline/suggest_columns.py FFFM-A FF-B IM
    python pipeline/suggest_columns.py PDPA DPDP
"""
import json
import random
import sys
from pathlib import Path

from pydantic import BaseModel, ValidationError, field_validator

sys.path.insert(0, str(Path(__file__).parent))
from enrich_rules import client, MODEL, RateLimitError  # reuse the same LLM setup
import time

OUT = Path("data/output")
BASE_COLUMNS = ["rule_id", "requirement", "topic", "requirement_type", "evidence_types"]


class Column(BaseModel):
    name: str                 # snake_case, e.g. "limit_value"
    label: str                # human label, e.g. "Limit"
    description: str          # what goes in it
    example_values: list[str] = []

    @field_validator("name", mode="before")
    @classmethod
    def snake(cls, v):
        return str(v).strip().lower().replace(" ", "_").replace("-", "_")

    @field_validator("example_values", mode="before")
    @classmethod
    def to_list(cls, v):
        if isinstance(v, str):
            v = [v]
        return [str(x) for x in (v or [])][:4]


class Suggestion(BaseModel):
    document_type: str        # e.g. "ecolabel standard", "privacy law"
    columns: list[Column]


PROMPT = """You help build a table of rules extracted from these documents: {docs}.

Every rule ALREADY has these columns: {base}.
Below is a sample of the rules. Suggest 3 to 6 EXTRA columns that would make
comparing these rules across documents easier for this kind of document.
Only suggest columns whose values can be found in the rule text itself.
Do not repeat the existing columns.

Return ONLY a JSON object:
{{"document_type": "...", "columns": [{{"name": "snake_case", "label": "Short Label",
  "description": "what goes in this column", "example_values": ["...", "..."]}}]}}

Sample rules:
{sample}
"""


def load_rules(doc):
    for suffix in ("_enriched.json", "_rules.json"):
        p = OUT / f"{doc}{suffix}"
        if p.exists():
            return [r for r in json.loads(p.read_text()) if r.get("requirement_text")]
    sys.exit(f"No rules file for {doc} in {OUT}")


def main():
    docs = sys.argv[1:] or ["FFFM-A", "FF-B", "IM"]
    rules = [r for d in docs for r in load_rules(d)]
    random.seed(0)
    sample = random.sample(rules, min(20, len(rules)))
    sample_text = "\n".join(f"- [{r['rule_id']}] {r['section']}: {r['requirement_text'][:300]}" for r in sample)

    msg = PROMPT.format(docs=", ".join(docs), base=", ".join(BASE_COLUMNS), sample=sample_text)
    for attempt in range(5):
        try:
            resp = client.chat.completions.create(
                model=MODEL, messages=[{"role": "user", "content": msg}],
                response_format={"type": "json_object"}, temperature=0,
            )
            s = Suggestion.model_validate_json(resp.choices[0].message.content)
            break
        except RateLimitError:
            time.sleep(15 * (attempt + 1))
        except ValidationError as e:
            msg += f"\n\nYour last answer was invalid: {str(e)[:400]}. Return valid JSON only."
    else:
        sys.exit("Failed to get column suggestions after 5 attempts")

    # Drop anything that duplicates a base column
    s.columns = [c for c in s.columns if c.name not in BASE_COLUMNS]

    out = OUT / f"suggested_columns_{'_'.join(docs)}.json"
    out.write_text(json.dumps(s.model_dump(), indent=2, ensure_ascii=False))
    print(f"Document type: {s.document_type}")
    for c in s.columns:
        print(f"  [ ] {c.label:<22} {c.description[:60]}  e.g. {', '.join(c.example_values[:2])}")
    print(f"\nSaved -> {out}")


if __name__ == "__main__":
    main()
