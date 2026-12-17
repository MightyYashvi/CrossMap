"""Step 2 of matching: an AI judge labels each candidate pair.

Labels: equivalent | stricter (+ which side) | conflicting | no_match, with a one-sentence
reason and a confidence. Afterwards we check the verdict against the numbers both rules
state and send anything doubtful to the "needs a human" list.

Uses the same OpenAI-compatible settings as pipeline/enrich_rules.py
(LLM_MODEL, LLM_API_KEY, LLM_BASE_URL in .env). JUDGE_MODEL can override the model.
"""
from __future__ import annotations

import time
from typing import Optional

from pydantic import BaseModel, Field, ValidationError, field_validator

from . import config
from .numeric import compare_limits, show

PROMPT_VERSION = "v1"

LABEL_ALIASES = {
    "equivalent": "equivalent", "equal": "equivalent", "same": "equivalent", "shared": "equivalent",
    "stricter": "stricter", "tiered": "stricter", "stronger": "stricter", "tougher": "stricter",
    "conflicting": "conflicting", "conflict": "conflicting", "inconsistent": "conflicting",
    "no_match": "no_match", "no match": "no_match", "unrelated": "no_match", "none": "no_match",
    "unique": "no_match", "not_covered": "no_match", "not covered": "no_match",
}


class Verdict(BaseModel):
    label: str
    stricter_rule: Optional[str] = None      # "A" or "B" when label == stricter
    reason: str = ""
    confidence: float = Field(0.5, ge=0, le=1)

    @field_validator("label", mode="before")
    @classmethod
    def clean_label(cls, v):
        v = str(v or "").strip().lower().replace("-", "_")
        if v not in LABEL_ALIASES:
            raise ValueError(f"label must be one of equivalent, stricter, conflicting, no_match (got {v!r})")
        return LABEL_ALIASES[v]

    @field_validator("stricter_rule", mode="before")
    @classmethod
    def clean_side(cls, v):
        v = str(v or "").strip().upper()
        return v if v in ("A", "B") else None

    @field_validator("confidence", mode="before")
    @classmethod
    def clamp(cls, v):
        try:
            return min(1.0, max(0.0, float(v)))
        except (TypeError, ValueError):
            return 0.5


CONTEXT = {
    "ecolabel": (
        "You compare criteria from two GECA ecolabel standards (Good Environmental Choice Australia). "
        "Different standards cover different product groups and certification levels (Level A is the "
        "higher tier), so the same criterion can appear with different limits, scope or evidence."
    ),
    "privacy": (
        "You compare provisions from two national personal data protection laws. Focus on what an "
        "organisation has to do. Laws are split differently: one side may be a long section that packs "
        "several duties together. If ANY part of the longer provision covers the same duty as the other "
        "provision, compare that part only."
    ),
}

PROMPT = """{context}

Decide how Rule A relates to Rule B. Use exactly one label:
- "equivalent": same requirement, essentially the same strength (small wording differences are fine).
- "stricter": same requirement, but one rule is tougher: a higher minimum, a lower maximum, a shorter
  deadline, a wider scope, or more proof needed. Careful with thresholds that TRIGGER a duty
  ("parts over 50 g must be labelled"): the lower trigger is stricter because it covers more.
  Say which one in "stricter_rule" ("A" or "B").
- "conflicting": same subject, but the requirements differ in a way that is NOT simply tougher or
  looser (different conditions, methods, units or approaches), so meeting one does not show you meet the other.
- "no_match": they are about different things, or only loosely related.

Return ONLY a JSON object:
{{"label": "...", "stricter_rule": "A" | "B" | null, "reason": "...", "confidence": 0.0-1.0}}
reason: ONE sentence, at most 30 words. Name the documents ({doc_a}, {doc_b}), not "A"/"B".
Quote the numbers when numbers decide it. Never invent numbers that are not in the text.
confidence: how sure you are, 0 to 1. Use below 0.7 if the texts are ambiguous.

=== Rule A: {doc_a} {code_a} - {section_a} ===
Summary: {summary_a}
Limits: {limits_a}
Text: {text_a}

=== Rule B: {doc_b} {code_b} - {section_b} ===
Summary: {summary_b}
Limits: {limits_b}
Text: {text_b}
{numbers}"""


def _limits(r: dict) -> str:
    lims = (r.get("extra") or {}).get("limits", [])
    if not lims:
        return "none stated"
    return "; ".join(f"{l.get('item')}: {l.get('comparator')} {show(l)}" for l in lims[:8])


def _text(r: dict, n: int = 2500) -> str:
    t = r.get("requirement_text", "")
    ev = " | ".join(e.get("text", "") for e in r.get("evidence", []))
    if ev:
        t += f"\nEvidence required: {ev}"
    return t if len(t) <= n else t[:n] + " [...]"


def build_prompt(a: dict, b: dict, family: str) -> str:
    num = compare_limits(a, b)
    numbers = ""
    if num["pairs"]:
        lines = [f"- {p['item_a']}: A {p['a']}  vs  {p['item_b']}: B {p['b']}" for p in num["pairs"][:6]]
        numbers = "\nNumbers stated in both rules (check them, do not assume they are the same item):\n" + "\n".join(lines)
    ea, eb = a.get("extra") or {}, b.get("extra") or {}
    return PROMPT.format(
        context=CONTEXT.get(family, "You compare requirements from two rulebooks."),
        doc_a=a["source_doc"], code_a=a["code"], section_a=a.get("section", ""),
        summary_a=ea.get("summary", ""), limits_a=_limits(a), text_a=_text(a),
        doc_b=b["source_doc"], code_b=b["code"], section_b=b.get("section", ""),
        summary_b=eb.get("summary", ""), limits_b=_limits(b), text_b=_text(b),
        numbers=numbers,
    )


class LLMJudge:
    def __init__(self, model: str | None = None):
        from openai import OpenAI
        self.model = model or config.JUDGE_MODEL
        if not self.model:
            raise SystemExit("Set LLM_MODEL (or JUDGE_MODEL) in .env - the same one the pipeline uses")
        self.client = OpenAI(api_key=config.LLM_API_KEY, base_url=config.LLM_BASE_URL)
        self.name = self.model

    def __call__(self, a: dict, b: dict, family: str) -> Verdict:
        from openai import RateLimitError
        msg = build_prompt(a, b, family)
        last = None
        for attempt in range(5):
            try:
                resp = self.client.chat.completions.create(
                    model=self.model, messages=[{"role": "user", "content": msg}],
                    response_format={"type": "json_object"}, temperature=0,
                )
            except RateLimitError as e:
                last = f"rate limit: {e}"
                time.sleep(15 * (attempt + 1))
                continue
            content = resp.choices[0].message.content or ""
            try:
                return Verdict.model_validate_json(content)
            except ValidationError as e:
                last = f"invalid JSON: {str(e)[:300]}"
                msg += f"\n\nYour last answer was invalid: {str(e)[:400]}. Return valid JSON only."
        raise RuntimeError(f"judge failed after 5 attempts: {last}")


class HeuristicJudge:
    """No AI: a rough guess from similarity, criterion codes and numbers.
    Only for placeholder data so the website can be built before the real run.
    Every result is marked needs_human."""
    name = "heuristic"

    def __call__(self, a: dict, b: dict, family: str, similarity: float = 0.0) -> Verdict:
        num = compare_limits(a, b)["verdict"]
        same_code = a["code"] == b["code"]
        if similarity < 0.2 and not same_code:
            return Verdict(label="no_match", reason="Low text similarity (placeholder, not AI-judged).", confidence=0.3)
        if num in ("a", "b"):
            stricter = a if num == "a" else b
            return Verdict(label="stricter", stricter_rule=num.upper(), confidence=0.4,
                           reason=f"{stricter['source_doc']} states a tougher number (placeholder, not AI-judged).")
        if num == "mixed":
            return Verdict(label="conflicting", reason="Numbers point both ways (placeholder, not AI-judged).", confidence=0.3)
        return Verdict(label="equivalent", confidence=0.4 if (same_code or similarity > 0.35) else 0.3,
                       reason="Similar wording (placeholder, not AI-judged).")


def finalize(cand: dict, a: dict, b: dict, v: Verdict, judge_name: str) -> dict:
    """Turn a verdict into a Match dict, with the 'needs a human' checks applied."""
    side = v.stricter_rule.lower() if (v.label == "stricter" and v.stricter_rule) else None
    why = []
    if v.confidence < config.REVIEW_THRESHOLD:
        why.append("low confidence")
    if v.label == "stricter" and side is None:
        why.append("judge said stricter but not which side")
    num = compare_limits(a, b)["verdict"]
    if v.label in ("equivalent", "stricter") and num:
        if v.label == "equivalent" and num in ("a", "b"):
            why.append("judge said equivalent but the numbers differ")
        elif v.label == "stricter" and num == "same":
            why.append("judge said stricter but the numbers are the same")
        elif v.label == "stricter" and num in ("a", "b") and side and num != side:
            why.append("numbers suggest the other rule is stricter")
        elif num == "mixed":
            why.append("numbers point both ways")
    if v.label == "conflicting":
        why.append("conflicts are always checked by a person")
    if v.label != "no_match" and (a.get("needs_review") or b.get("needs_review")):
        why.append("extraction flagged one of the rules")
    if judge_name == "heuristic":
        why.append("placeholder - not judged by AI yet")
    if v.label == "no_match":
        # a doubtful "no match" between very similar rules may be a missed match
        why = ["unsure 'no match' between similar rules"] if (
            v.confidence < config.REVIEW_THRESHOLD and cand.get("similarity", 0) >= 0.3
            and judge_name != "heuristic") else []
    return {
        "match_id": f"{a['rule_id']}__{b['rule_id']}",
        "rule_a": a["rule_id"], "rule_b": b["rule_id"],
        "doc_a": a["source_doc"], "doc_b": b["source_doc"], "family": cand["family"],
        "label": v.label, "stricter_side": side, "reason": v.reason.strip(),
        "confidence": round(v.confidence, 2), "similarity": cand.get("similarity", 0.0),
        "needs_human": bool(why),
        "why_human": why,
        "status": "pending", "human_label": None, "human_stricter_side": None, "note": "",
        "judge": judge_name, "prompt_version": PROMPT_VERSION,
    }
