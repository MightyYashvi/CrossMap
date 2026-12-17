"""Settings shared by the matching engine and the API.

Everything can be changed with environment variables (or a .env file in the repo root),
so nothing here needs editing on a new laptop or on the server.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]          # repo root (CrossMap-main/)
load_dotenv(ROOT / ".env")

# Where Yashvi's pipeline writes *_enriched.json, and where matches.json goes.
DATA_DIR = Path(os.getenv("CROSSMAP_DATA_DIR", ROOT / "data" / "output"))

# Same LLM settings as pipeline/enrich_rules.py, so one .env works for both.
LLM_MODEL = os.getenv("LLM_MODEL", "")
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_BASE_URL = os.getenv("LLM_BASE_URL") or None
# Optional: a separate (cheaper/faster) model just for judging pairs.
JUDGE_MODEL = os.getenv("JUDGE_MODEL") or LLM_MODEL

# Embeddings for candidate search: "tfidf" (no setup), "fastembed" (free, local
# bge-small model, pip install fastembed) or "openai" (needs an embeddings endpoint).
EMBED_BACKEND = os.getenv("EMBED_BACKEND", "tfidf")
EMBED_MODEL = os.getenv("EMBED_MODEL", "")

# Document families. Rules are only ever compared inside a family:
# an ecolabel criterion is never matched against a privacy law.
FAMILIES = {
    "ecolabel": ["FFFM-A", "FF-B", "IM"],
    "privacy": ["PDPA", "DPDP"],
}
DOC_INFO = {
    "FFFM-A": {"name": "GECA Furniture, Fittings, Foam & Mattresses (Level A)", "family": "ecolabel", "region": "Australia"},
    "FF-B": {"name": "GECA Furniture & Fittings (Level B)", "family": "ecolabel", "region": "Australia"},
    "IM": {"name": "GECA Infant Mattresses", "family": "ecolabel", "region": "Australia"},
    "PDPA": {"name": "Singapore Personal Data Protection Act 2012", "family": "privacy", "region": "Singapore"},
    "DPDP": {"name": "India Digital Personal Data Protection Act 2023", "family": "privacy", "region": "India"},
}

# Match labels. GECA uses different words for the same idea.
LABELS = ["equivalent", "stricter", "conflicting", "no_match"]
GECA_WORDS = {"equivalent": "Shared", "stricter": "Tiered", "conflicting": "Inconsistent", "not_covered": "Unique"}

# A match goes to the "needs a human" list below this confidence.
REVIEW_THRESHOLD = float(os.getenv("REVIEW_THRESHOLD", "0.7"))

# Topics that are about the regulator itself (the Board, tribunals, appointments),
# not about what a company has to do. Hidden from the expansion view by default.
NON_COMPANY_TOPICS = {"regulator_admin"}
# Laws also have "other" sections about the regulator (salaries, resignations, Parliament).
REGULATOR_WORDS = r"\b(Board|Chairperson|Members?|Tribunal|Commission|Appeal Panel|Parliament|Central Government|Minister|public servants?)\b"


def family_of(doc: str) -> str:
    for fam, docs in FAMILIES.items():
        if doc in docs:
            return fam
    return "other"
