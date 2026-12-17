"""Load rules from the pipeline output (data/output/<DOC>_enriched.json)."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from . import config


def available_docs(data_dir: Path | None = None) -> list[str]:
    """Documents that have an enriched file, in the order of config.DOC_INFO first."""
    d = Path(data_dir or config.DATA_DIR)
    found = sorted(p.name[: -len("_enriched.json")] for p in d.glob("*_enriched.json"))
    known = [doc for doc in config.DOC_INFO if doc in found]
    return known + [doc for doc in found if doc not in known]


def load_rules(data_dir: Path | None = None, docs: list[str] | None = None) -> list[dict]:
    """All usable rules as plain dicts (rules marked not_applicable or without text are skipped)."""
    d = Path(data_dir or config.DATA_DIR)
    out = []
    for doc in docs or available_docs(d):
        p = d / f"{doc}_enriched.json"
        if not p.exists():
            raise FileNotFoundError(f"{p} not found - run the pipeline first")
        for r in json.loads(p.read_text()):
            if r.get("not_applicable") or not r.get("requirement_text"):
                continue
            r.setdefault("extra", {})
            out.append(r)
    return out


def doc_order(docs: list[str]) -> dict[str, int]:
    """Fixed order used to decide which rule is 'a' and which is 'b' in a pair."""
    base = list(config.DOC_INFO)
    ordered = [x for x in base if x in docs] + sorted(x for x in docs if x not in base)
    return {doc: i for i, doc in enumerate(ordered)}


@lru_cache(maxsize=1)
def _cached(data_dir: str, mtimes: tuple) -> list[dict]:
    return load_rules(Path(data_dir))


def load_rules_cached(data_dir: Path | None = None) -> list[dict]:
    """Same as load_rules, but only re-reads the files when they change (used by the API)."""
    d = Path(data_dir or config.DATA_DIR)
    mtimes = tuple(sorted((p.name, p.stat().st_mtime) for p in d.glob("*_enriched.json")))
    return _cached(str(d), mtimes)
