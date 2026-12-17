"""Reading and writing matches and human reviews.

data/output/matches.json   written by run_matching.py (the AI's verdicts)
data/output/reviews.json   written by the API when someone accepts/rejects a match

Reviews live in their own file so re-running the matcher never wipes human decisions.
"""
from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path

from . import config

_lock = threading.Lock()


def matches_path(data_dir: Path | None = None) -> Path:
    return Path(data_dir or config.DATA_DIR) / "matches.json"


def reviews_path(data_dir: Path | None = None) -> Path:
    return Path(data_dir or config.DATA_DIR) / "reviews.json"


def _read(p: Path, default):
    return json.loads(p.read_text()) if p.exists() else default


def _write(p: Path, obj) -> None:
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, indent=2, ensure_ascii=False))
    tmp.replace(p)                       # atomic: a crash never leaves half a file


def load_raw_matches(data_dir: Path | None = None) -> list[dict]:
    return _read(matches_path(data_dir), [])


def save_matches(matches: list[dict], data_dir: Path | None = None) -> None:
    with _lock:
        _write(matches_path(data_dir), matches)


def load_reviews(data_dir: Path | None = None) -> dict[str, dict]:
    return _read(reviews_path(data_dir), {})


def save_review(match_id: str, decision: str, label: str | None, side: str | None, note: str,
                data_dir: Path | None = None) -> dict:
    with _lock:
        reviews = load_reviews(data_dir)
        if decision == "pending" and not label and not note:
            reviews.pop(match_id, None)            # "undo"
            rec = {}
        else:
            rec = {"status": decision, "human_label": label, "human_stricter_side": side, "note": note,
                   "reviewed_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
            reviews[match_id] = rec
        _write(reviews_path(data_dir), reviews)
    return rec


def load_matches(data_dir: Path | None = None) -> list[dict]:
    """AI verdicts with any human review applied on top."""
    reviews = load_reviews(data_dir)
    out = []
    for m in load_raw_matches(data_dir):
        m = dict(m)
        r = reviews.get(m["match_id"])
        if r:
            m.update({k: v for k, v in r.items() if k != "reviewed_at"})
            m["reviewed_at"] = r.get("reviewed_at")
        out.append(m)
    return out


def final_label(m: dict) -> str:
    """The label that counts: a person's correction beats the AI; a rejected match counts as no match."""
    if m.get("status") == "rejected":
        return "no_match"
    return m.get("human_label") or m["label"]


def final_side(m: dict) -> str | None:
    if final_label(m) != "stricter":
        return None
    return m.get("human_stricter_side") or m.get("stricter_side")
