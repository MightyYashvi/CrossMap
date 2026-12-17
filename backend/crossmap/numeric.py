"""Compare the numeric limits of two rules, to check the judge's "stricter" calls.

Only clear cases are decided:
  minimums  (>=, "at least"):  the higher number is stricter   (warranty >= 7 years beats >= 5)
  maximums  (<=, <, "at most"): the lower number is stricter    (TVOC <= 0.22 beats <= 0.5)
Anything else (">" thresholds such as "plastic parts over 50 g", different units,
unrelated items) is left undecided, because the direction depends on wording.
"""
from __future__ import annotations

import re

UNIT_ALIASES = {
    "year": "years", "yr": "years", "yrs": "years", "month": "months", "day": "days",
    "hour": "hours", "hr": "hours", "hrs": "hours", "percent": "%", "% by weight": "%",
    "gram": "g", "grams": "g", "µg/m³": "µg/m3", "ug/m3": "µg/m3", "mg/m³": "mg/m3",
    "mg/ l": "mg/l", "mg/l": "mg/l",
}
MIN_COMPARATORS = {">="}
MAX_COMPARATORS = {"<=", "<"}


def norm_unit(u: str | None) -> str:
    u = (u or "").strip().lower()
    return UNIT_ALIASES.get(u, u)


SYNONYMS = {"guarantee": "warranty", "guaranteed": "warranty", "parts": "part", "emissions": "emission",
            "tvoc": "voc", "concentration": "content"}


def _words(s: str) -> set[str]:
    ws = {w for w in re.findall(r"[a-z0-9]+", (s or "").lower()) if len(w) > 2}
    return {SYNONYMS.get(w, w) for w in ws}


def comparable(la: dict, lb: dict) -> bool:
    """Same unit and the item names share at least one meaningful word."""
    if la.get("value_number") is None or lb.get("value_number") is None:
        return False
    if norm_unit(la.get("unit")) != norm_unit(lb.get("unit")) or not norm_unit(la.get("unit")):
        return False
    wa, wb = _words(la.get("item", "")), _words(lb.get("item", ""))
    generic = {"minimum", "maximum", "period", "content", "limit", "the", "for", "and", "products"}
    return bool((wa & wb) - generic)


def show(lim: dict) -> str:
    """'seven years' rather than 'seven years years'."""
    value, unit = str(lim.get("value", "")).strip(), (lim.get("unit") or "").strip()
    return value if not unit or unit.lower() in value.lower() else f"{value} {unit}"


def compare_limits(rule_a: dict, rule_b: dict) -> dict:
    """Returns {"pairs": [...], "verdict": "a" | "b" | "same" | "mixed" | None}.

    verdict: which rule is stricter on the numbers both state; None if nothing comparable.
    """
    la_list = (rule_a.get("extra") or {}).get("limits", [])
    lb_list = (rule_b.get("extra") or {}).get("limits", [])
    pairs, votes = [], set()
    for la in la_list:
        for lb in lb_list:
            if not comparable(la, lb):
                continue
            ca, cb = la.get("comparator"), lb.get("comparator")
            va, vb = la["value_number"], lb["value_number"]
            side = None
            if ca in MIN_COMPARATORS and cb in MIN_COMPARATORS:
                side = "same" if va == vb else ("a" if va > vb else "b")
            elif ca in MAX_COMPARATORS and cb in MAX_COMPARATORS:
                side = "same" if va == vb else ("a" if va < vb else "b")
            elif va == vb and ca == cb:
                side = "same"
            pairs.append({"item_a": la.get("item"), "a": f"{ca} {show(la)}",
                          "item_b": lb.get("item"), "b": f"{cb} {show(lb)}", "stricter": side})
            if side:
                votes.add(side)
    if not votes:
        verdict = None
    elif votes == {"same"}:
        verdict = "same"
    else:
        sides = votes - {"same"}
        verdict = sides.pop() if len(sides) == 1 else "mixed"
    return {"pairs": pairs, "verdict": verdict}
