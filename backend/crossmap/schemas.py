"""The shapes the backend sends to the website. CS3 builds against these.

Rule  = one criterion/section, exactly as pipeline/enrich_rules.py writes it.
Match = the judge's verdict on one pair of rules from two different documents.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Label = Literal["equivalent", "stricter", "conflicting", "no_match"]
Status = Literal["pending", "accepted", "rejected"]


class Limit(BaseModel):
    item: str = ""
    comparator: str = "none"
    value: str = ""
    unit: Optional[str] = None
    value_number: Optional[float] = None


class Extra(BaseModel):
    summary: str = ""
    topic: str = "other"
    requirement_type: str = "other"
    limits: list[Limit] = []
    banned_items: list[str] = []
    applies_to: list[str] = []
    evidence_types: list[str] = []
    confidence: float = 0.5


class Evidence(BaseModel):
    id: str = ""
    text: str = ""


class Rule(BaseModel):
    rule_id: str                      # "FFFM-A-GN-2.2", "PDPA-S24"
    source_doc: str                   # "FFFM-A"
    code: str                         # "GN-2.2"
    section: str = ""                 # "WARRANTY"
    page: Optional[int] = None
    requirement_text: str = ""
    original_text: str = ""
    evidence: list[Evidence] = []
    extra: Extra = Extra()
    flags: list[str] = []
    needs_review: bool = False


class Match(BaseModel):
    match_id: str                     # "FFFM-A-GN-2.2__FF-B-GN-2.2"
    rule_a: str                       # rule_id; doc_a always comes first in document order
    rule_b: str
    doc_a: str
    doc_b: str
    family: str                       # "ecolabel" | "privacy"
    label: Label                      # equivalent | stricter | conflicting | no_match
    stricter_side: Optional[Literal["a", "b"]] = None   # only when label == "stricter"
    reason: str = ""                  # one sentence, quotes the numbers where there are any
    confidence: float = Field(0.5, ge=0, le=1)
    similarity: float = 0.0           # candidate-search score, 0-1
    needs_human: bool = False
    why_human: list[str] = []         # e.g. ["low confidence", "numbers disagree with label"]
    status: Status = "pending"        # set by a person on the review screen
    human_label: Optional[Label] = None      # if the reviewer changed the label
    human_stricter_side: Optional[Literal["a", "b"]] = None
    note: str = ""
    judge: str = ""                   # model name, or "heuristic" for placeholder data


class Review(BaseModel):
    """Body of POST /matches/{match_id}/review."""
    decision: Literal["accepted", "rejected", "pending"]
    label: Optional[Label] = None             # optional correction
    stricter_side: Optional[Literal["a", "b"]] = None
    note: str = ""
