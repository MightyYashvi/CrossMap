"""CrossMap API (FastAPI).

Run from the repo root:
    uvicorn backend.app:app --reload
Interactive docs (try every endpoint in the browser): http://127.0.0.1:8000/docs
"""
from __future__ import annotations

import io
import json
import os
import sys
from collections import Counter
from pathlib import Path
from typing import Literal, Optional

sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi import FastAPI, HTTPException, Query  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.middleware.gzip import GZipMiddleware  # noqa: E402
from fastapi.responses import StreamingResponse  # noqa: E402

from crossmap import config, views  # noqa: E402
from crossmap.data import available_docs, load_rules_cached  # noqa: E402
from crossmap.schemas import Match, Review, Rule  # noqa: E402
from crossmap.store import final_label, load_matches, save_review  # noqa: E402

app = FastAPI(title="CrossMap API", version="0.1",
              description="Rules, cross-document matches, review queue, expansion view, strictness ladder and export.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"], allow_headers=["*"],
)
# Rule texts compress ~6x (GET /rules: 851 KB -> 146 KB). Small responses are sent as they are.
app.add_middleware(GZipMiddleware, minimum_size=1000)


# ------------------------------------------------------------------ helpers ---
def _rules():
    return load_rules_cached()


def _matches():
    return load_matches()


def _check_doc(doc: str):
    if doc not in available_docs():
        raise HTTPException(404, f"unknown document {doc!r}; available: {available_docs()}")


def _split(s: Optional[str]) -> Optional[list[str]]:
    return [x.strip() for x in s.split(",") if x.strip()] if s else None


# ---------------------------------------------------------------- documents ---
@app.get("/health")
def health():
    return {"ok": True, "rules": len(_rules()), "matches": len(_matches())}


@app.get("/documents")
def documents():
    rules = _rules()
    n = Counter(r["source_doc"] for r in rules)
    review = Counter(r["source_doc"] for r in rules if r.get("needs_review"))
    return [{"doc": d, **config.DOC_INFO.get(d, {"name": d, "family": config.family_of(d), "region": ""}),
             "rules": n[d], "rules_needing_review": review[d]} for d in available_docs()]



@app.get("/rules", response_model=list[Rule])
def rules(doc: Optional[str] = None, topic: Optional[str] = None,
          q: Optional[str] = Query(None, description="search title, summary and text")):
    out = _rules()
    if doc:
        _check_doc(doc)
        out = [r for r in out if r["source_doc"] == doc]
    if topic:
        out = [r for r in out if (r.get("extra") or {}).get("topic") == topic]
    if q:
        ql = q.lower()
        out = [r for r in out if ql in (r.get("section", "") + " " + (r.get("extra") or {}).get("summary", "")
                                        + " " + r.get("requirement_text", "")).lower()]
    return out


@app.get("/rules/{rule_id}", response_model=Rule)
def rule(rule_id: str):
    for r in _rules():
        if r["rule_id"] == rule_id:
            return r
    raise HTTPException(404, f"no rule {rule_id!r}")


@app.get("/columns")
def columns(docs: Optional[str] = Query(None, description="e.g. FFFM-A,FF-B,IM")):
    """Base columns every rule has, plus the AI-suggested extra columns (pipeline/suggest_columns.py)."""
    base = [
        {"name": "code", "label": "ID"}, {"name": "extra.summary", "label": "What it asks"},
        {"name": "extra.topic", "label": "Topic"}, {"name": "extra.requirement_type", "label": "How strict"},
        {"name": "extra.evidence_types", "label": "Evidence needed"},
    ]
    want = _split(docs)
    suggested = []
    for p in sorted(config.DATA_DIR.glob("suggested_columns_*.json")):
        file_docs = p.stem.replace("suggested_columns_", "").split("_")
        if want and not set(file_docs) & set(want):
            continue
        s = json.loads(p.read_text())
        suggested.append({"documents": file_docs, "document_type": s.get("document_type"), "columns": s.get("columns", [])})
    return {"base": base, "suggested": suggested}


# ------------------------------------------------------------------ matches ---
@app.get("/matches", response_model=list[Match])
def matches(doc_a: Optional[str] = None, doc_b: Optional[str] = None,
            label: Optional[Literal["equivalent", "stricter", "conflicting", "no_match"]] = None,
            needs_human: Optional[bool] = None,
            status: Optional[Literal["pending", "accepted", "rejected"]] = None,
            rule_id: Optional[str] = Query(None, description="matches touching this rule"),
            include_no_match: bool = False):
    out = _matches()
    docs = {d for d in (doc_a, doc_b) if d}
    for d in docs:
        _check_doc(d)
    if docs:
        out = [m for m in out if docs <= {m["doc_a"], m["doc_b"]}]
    if rule_id:
        out = [m for m in out if rule_id in (m["rule_a"], m["rule_b"])]
    if label:
        out = [m for m in out if final_label(m) == label]
    elif not include_no_match:
        out = [m for m in out if m["label"] != "no_match" or m.get("human_label")]
    if needs_human is not None:
        out = [m for m in out if bool(m.get("needs_human")) == needs_human]
    if status:
        out = [m for m in out if m.get("status", "pending") == status]
    return sorted(out, key=lambda m: (-m.get("confidence", 0)))


@app.get("/matches/{match_id}")
def match(match_id: str):
    """One match with both full rules, for the side-by-side screen."""
    by_id = {r["rule_id"]: r for r in _rules()}
    for m in _matches():
        if m["match_id"] == match_id:
            return {"match": m, "rule_a": by_id.get(m["rule_a"]), "rule_b": by_id.get(m["rule_b"])}
    raise HTTPException(404, f"no match {match_id!r}")


@app.post("/matches/{match_id}/review")
def review(match_id: str, body: Review):
    """Accept or reject a match, optionally correcting its label. decision=pending undoes a review."""
    if not any(m["match_id"] == match_id for m in _matches()):
        raise HTTPException(404, f"no match {match_id!r}")
    if body.label == "stricter" and not body.stricter_side:
        raise HTTPException(422, "say which side is stricter (stricter_side: a or b)")
    save_review(match_id, body.decision, body.label, body.stricter_side, body.note)
    return match(match_id)


@app.get("/review-queue")
def review_queue(doc: Optional[str] = None):
    """The 'needs a human' list: unsure matches nobody has reviewed yet, least confident first."""
    by_id = {r["rule_id"]: r for r in _rules()}
    out = []
    for m in _matches():
        if not m.get("needs_human") or m.get("status", "pending") != "pending":
            continue
        if doc and doc not in (m["doc_a"], m["doc_b"]):
            continue
        out.append({"match": m, "rule_a": by_id.get(m["rule_a"]), "rule_b": by_id.get(m["rule_b"])})
    out.sort(key=lambda x: x["match"].get("confidence", 0))
    return {"count": len(out), "items": out}


# -------------------------------------------------------------------- views ---
@app.get("/coverage")
def coverage(doc_a: str, doc_b: str):
    """Every rule of doc_a and what it matches in doc_b (or not_covered)."""
    _check_doc(doc_a)
    _check_doc(doc_b)
    return views.coverage(_rules(), _matches(), doc_a, doc_b)


@app.get("/expansion")
def expansion(from_doc: str = Query(..., alias="from", description="what you already follow, e.g. PDPA"),
              to_doc: str = Query(..., alias="to", description="what you are adding, e.g. DPDP"),
              include_regulator: bool = Query(False, description="also show rules about the regulator itself")):
    """'I follow X, now I'm adding Y: what's new for me?' Also works for FF-B -> FFFM-A (move up to Level A)."""
    _check_doc(from_doc)
    _check_doc(to_doc)
    if config.family_of(from_doc) != config.family_of(to_doc):
        raise HTTPException(422, "pick two documents of the same kind (two laws, or two ecolabel standards)")
    return views.expansion(_rules(), _matches(), from_doc, to_doc, include_regulator)


@app.get("/ladder")
def ladder(topic: Optional[str] = None, docs: Optional[str] = Query(None, description="default FFFM-A,FF-B,IM")):
    """GECA strictness ladder: the same criterion across standards, strictest first."""
    return views.ladder(_rules(), _matches(), _split(docs), topic)


@app.get("/checklist")
def checklist(moves: str = Query("PDPA:DPDP,FF-B:FFFM-A",
                                 description="from:to pairs, comma separated, e.g. PDPA:DPDP,FF-B:FFFM-A")):
    """GreenNest view: one to-do list across all the moves a company is making, plus the proof to keep."""
    pairs = []
    for mv in _split(moves) or []:
        if ":" not in mv:
            raise HTTPException(422, f"bad move {mv!r}; use from:to")
        a, b = mv.split(":", 1)
        _check_doc(a)
        _check_doc(b)
        pairs.append((a, b))
    return views.checklist(_rules(), _matches(), pairs)


@app.get("/proof")
def proof(docs: str = Query(..., description="e.g. PDPA,DPDP")):
    """'Map once, comply many': each kind of proof and how many rules/documents it serves."""
    return views.proof_index(_rules(), _split(docs) or [])


@app.get("/stats")
def stats():
    ms = _matches()
    live = [m for m in ms if final_label(m) != "no_match"]
    return {
        "rules": len(_rules()), "pairs_judged": len(ms), "matches": len(live),
        "labels": dict(Counter(final_label(m) for m in live)),
        "needs_human": sum(1 for m in live if m.get("needs_human")),
        "reviewed": dict(Counter(m.get("status", "pending") for m in ms if m.get("status") != "pending")),
        "judges": dict(Counter(m.get("judge", "") for m in ms)),
    }


@app.get("/export")
def export(format: Literal["csv", "xlsx"] = "xlsx", docs: Optional[str] = None):
    """Download matches (and, in Excel, the rules table too)."""
    import pandas as pd
    tables = views.export_tables(_rules(), _matches(), _split(docs))
    if format == "csv":
        buf = io.StringIO()
        pd.DataFrame(tables["Matches"]).to_csv(buf, index=False)
        return StreamingResponse(iter([buf.getvalue().encode("utf-8-sig")]), media_type="text/csv",
                                 headers={"Content-Disposition": "attachment; filename=crossmap_matches.csv"})
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as xl:
        for name, rows in tables.items():
            df = pd.DataFrame(rows)
            df.to_excel(xl, sheet_name=name, index=False)
            ws = xl.sheets[name]
            for col in ws.columns:                       # readable column widths
                width = min(60, max(10, *(len(str(c.value or "")) for c in col[:50])))
                ws.column_dimensions[col[0].column_letter].width = width
            ws.freeze_panes = "A2"
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": "attachment; filename=crossmap.xlsx"})
