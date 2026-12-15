import json
import os
import sys
import time
from pathlib import Path
from typing import Literal, Optional

from dotenv import load_dotenv
from openai import OpenAI, RateLimitError
from pydantic import BaseModel, Field, ValidationError, field_validator

load_dotenv()
OUT = Path("data/output")

MODEL = os.getenv("LLM_MODEL")
if not MODEL:
    sys.exit("Set LLM_MODEL in .env")
client = OpenAI(api_key=os.getenv("LLM_API_KEY"), base_url=os.getenv("LLM_BASE_URL") or None)

LAWS = {"DPDP", "PDPA"}   # documents that are laws, not ecolabel standards

ECO_TOPICS = ["general", "performance", "chemicals", "emissions", "materials",
              "packaging", "end_of_life", "energy_water", "social", "other"]
LAW_TOPICS = ["definitions_scope", "consent", "notice", "purpose_limitation", "individual_rights",
              "security", "breach_notification", "cross_border_transfer", "retention", "accuracy",
              "accountability", "children", "marketing_do_not_call", "enforcement_penalties",
              "regulator_admin", "other"]
ECO_EVIDENCE = ["lab_test", "certificate", "supplier_declaration", "signed_declaration",
                "documentation", "site_visit", "other"]
LAW_EVIDENCE = ["policy", "notice_or_form", "consent_records", "contract", "records_logs",
                "breach_response_plan", "officer_appointment", "documentation", "other"]

Topic = Literal[tuple(ECO_TOPICS + LAW_TOPICS)]
Evidence = Literal[tuple(ECO_EVIDENCE + LAW_EVIDENCE)]


COMPARATORS = {"<", "<=", ">", ">=", "=", "range", "none"}
SYMBOL_MAP = {"≤": "<=", "≥": ">=", "=<": "<=", "=>": ">=", "==": "=", "less than": "<",
              "greater than": ">", "at least": ">=", "at most": "<=", "not more than": "<="}


class Limit(BaseModel):
    item: str = ""                 # e.g. "Formaldehyde" or "Warranty period"
    comparator: str = "none"       # one of COMPARATORS (cleaned up below)
    value: str = ""                # exactly as written, e.g. "0.01" or "seven years"
    unit: Optional[str] = None     # e.g. "mg/m2/hr", "years"
    value_number: Optional[float] = None   # numeric version, e.g. "seven" -> 7

    @field_validator("comparator", mode="before")
    @classmethod
    def clean_comparator(cls, v):
        v = str(v or "none").strip().lower()
        v = SYMBOL_MAP.get(v, v)
        return v if v in COMPARATORS else "none"

    @field_validator("value", "item", mode="before")
    @classmethod
    def to_text(cls, v):
        return "" if v is None else str(v)

    @field_validator("value_number", mode="before")
    @classmethod
    def to_number(cls, v):
        if v is None or isinstance(v, (int, float)):
            return v
        try:
            return float(str(v).replace(",", "").split()[0])
        except (ValueError, IndexError):
            return None


TOPICS = set(Topic.__args__)
EVIDENCE = set(Evidence.__args__)
REQ_TYPES = {"ban", "limit", "must_have", "process", "documentation", "other"}


class Enrichment(BaseModel):
    summary: str
    topic: str = "other"
    requirement_type: str = "other"
    limits: list[Limit] = []
    banned_items: list[str] = []
    applies_to: list[str] = []
    evidence_types: list[str] = []
    confidence: float = Field(default=0.5, ge=0, le=1)

    @field_validator("topic", mode="before")
    @classmethod
    def clean_topic(cls, v):
        v = str(v or "").strip().lower().replace(" ", "_")
        return v if v in TOPICS else "other"

    @field_validator("requirement_type", mode="before")
    @classmethod
    def clean_req(cls, v):
        v = str(v or "").strip().lower().replace(" ", "_")
        return v if v in REQ_TYPES else "other"

    @field_validator("evidence_types", mode="before")
    @classmethod
    def clean_evidence(cls, v):
        items = [str(x).strip().lower().replace(" ", "_") for x in (v or [])]
        return [x if x in EVIDENCE else "other" for x in items]

    @field_validator("limits", mode="before")
    @classmethod
    def drop_empty_limits(cls, v):
        return [l for l in (v or []) if isinstance(l, dict) and l.get("value") not in (None, "")]

    @field_validator("banned_items", "applies_to", mode="before")
    @classmethod
    def to_str_list(cls, v):
        if isinstance(v, str):
            v = [v]
        return [str(x) for x in (v or []) if x]

    @field_validator("confidence", mode="before")
    @classmethod
    def clamp(cls, v):
        try:
            return min(1.0, max(0.0, float(v)))
        except (TypeError, ValueError):
            return 0.5


PROMPT = """You extract structured data from one {kind}.

Return ONLY a JSON object with these keys:
- summary: one plain-English sentence saying what the criterion requires
- topic: one of {topics}.
  Hints: {hints}
- limits: list of {{item, comparator, value, unit, value_number}} for every numeric threshold. comparator is one of < <= > >= = range none.
  Copy value and unit EXACTLY as written in the text. value_number is the same value as a plain number (e.g. "seven" -> 7, "0.5mg/L" -> 0.5). If there are no numbers, return [].
- banned_items: if the criterion bans or prohibits specific substances or materials, list each one by name; else []
- applies_to: list of product types this criterion applies to, if stated; else []
- evidence_types: what a company would keep to prove it complies; list from {evidence_types}
- confidence: number from 0 to 1, how sure you are

Rules: never invent numbers. Use null for anything not stated.

{label} {code} {section}
Requirement: {requirement}
Evidence (DoCs): {evidence}
Full text:
{original}
"""


def norm(s):
    return "".join(str(s).lower().split())


NUMBER_WORDS = {"0": "zero", "1": "one", "2": "two", "3": "three", "4": "four", "5": "five",
                "6": "six", "7": "seven", "8": "eight", "9": "nine", "10": "ten", "11": "eleven",
                "12": "twelve", "15": "fifteen", "20": "twenty", "30": "thirty", "50": "fifty",
                "100": "one hundred"}


def value_in_text(value, text):
    """True if the value appears in the text, also accepting '2 years' when the text says 'two years'."""
    t = norm(text)
    if norm(value) in t:
        return True
    words = str(value).split()
    if words and words[0] in NUMBER_WORDS:
        spelled = " ".join([NUMBER_WORDS[words[0]]] + words[1:])
        if norm(spelled) in t:
            return True
    if words and words[0] == "1" and len(words) > 1:
        # "1 year" also matches "a year" / "an hour"
        rest = " ".join(words[1:])
        return norm("a " + rest) in t or norm("an " + rest) in t
    return False


ECO_HINTS = ("scope -> general; warranty, durability, fitness for purpose -> performance; VOC, formaldehyde, "
             "PM10 -> emissions; wood, fabric, recycled content -> materials; wages, safety, human rights, "
             "legal compliance -> social")
LAW_HINTS = ("definitions or who the law applies to -> definitions_scope; when consent is needed, deemed consent, "
             "withdrawal -> consent; telling people the purpose -> notice; using data only for the stated purpose "
             "-> purpose_limitation; access, correction, erasure, grievance, nomination -> individual_rights; "
             "safeguards -> security; reporting breaches -> breach_notification; sending data overseas -> "
             "cross_border_transfer; deleting data when no longer needed -> retention; data protection officer, "
             "policies, audits -> accountability; fines, offences, appeals -> enforcement_penalties; the regulator "
             "or board itself -> regulator_admin")


def enrich(rule):
    is_law = rule["source_doc"] in LAWS
    msg = PROMPT.format(
        kind="section of a data protection law" if is_law else "criterion of a GECA ecolabel standard",
        label="Section" if is_law else "Criterion",
        topics=", ".join(LAW_TOPICS if is_law else ECO_TOPICS),
        hints=LAW_HINTS if is_law else ECO_HINTS,
        evidence_types=", ".join(LAW_EVIDENCE if is_law else ECO_EVIDENCE),
        code=rule["code"], section=rule["section"], requirement=rule["requirement_text"],
        evidence=" | ".join(f"{e['id']}: {e['text']}" for e in rule["evidence"]),
        original=rule["original_text"][:6000],
    )
    last_error = None
    for attempt in range(5):
        try:
            resp = client.chat.completions.create(
                model=MODEL,
                messages=[{"role": "user", "content": msg}],
                response_format={"type": "json_object"},
                temperature=0,
            )
        except RateLimitError as e:
            last_error = f"rate limit: {e}"
            wait = 15 * (attempt + 1)
            print(f"    rate limited, waiting {wait}s...")
            time.sleep(wait)
            continue
        content = resp.choices[0].message.content or ""
        try:
            return Enrichment.model_validate_json(content)
        except ValidationError as e:
            last_error = f"invalid JSON: {str(e)[:300]} | got: {content[:200]}"
            msg += f"\n\nYour last answer was invalid: {str(e)[:500]}. Return valid JSON only."
    raise RuntimeError(f"failed after 5 attempts. Last error: {last_error}")


def main():
    doc = sys.argv[1] if len(sys.argv) > 1 else "FFFM-A"
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else None

    rules = json.loads((OUT / f"{doc}_rules.json").read_text())
    out_path = OUT / f"{doc}_enriched.json"
    done = {r["rule_id"]: r for r in json.loads(out_path.read_text())} if out_path.exists() else {}

    def failed(rid):
        return any(str(f).startswith("error:") for f in done[rid].get("flags", []))

    todo = [r for r in rules if r["requirement_text"] and (r["rule_id"] not in done or failed(r["rule_id"]))]
    if limit:
        todo = todo[:limit]
    print(f"{doc}: {len(todo)} rules to enrich ({len(done)} already done)")

    for i, rule in enumerate(todo, 1):
        try:
            e = enrich(rule)
            flags = []
            for lim in e.limits:
                if not value_in_text(lim.value, rule["original_text"]):
                    flags.append(f"limit value '{lim.value}' not found in text")
            rule["extra"] = e.model_dump()
            rule["flags"] = flags
            rule["needs_review"] = bool(flags) or e.confidence < 0.7
        except Exception as ex:
            rule["extra"], rule["flags"], rule["needs_review"] = {}, [f"error: {ex}"], True

        done[rule["rule_id"]] = rule
        out_path.write_text(json.dumps(list(done.values()), indent=2, ensure_ascii=False))
        tag = "REVIEW" if rule["needs_review"] else "ok"
        print(f"  [{i}/{len(todo)}] {rule['code']:<10} {tag:<6} {rule['extra'].get('summary', '')[:70]}")
        if rule["flags"]:
            print(f"      flags: {rule['flags']}")

    review = sum(r["needs_review"] for r in done.values())
    print(f"\nDone. {len(done)} enriched, {review} need review -> {out_path}")


if __name__ == "__main__":
    main()
