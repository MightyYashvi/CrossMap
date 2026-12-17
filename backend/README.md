# Backend: matching engine + API (CS 2)

Takes the rules from the pipeline (`data/output/*_enriched.json`), finds which rules match
across documents, labels each match with an AI judge, and serves everything to the website.

```
pipeline (Yashvi)                 backend (this folder)                          website (CS3)
*_enriched.json  ──►  1. candidate search  ──►  2. AI judge  ──►  matches.json  ──►  FastAPI  ──►  Next.js
                       (cheap, finds pairs)     (labels pairs)     + reviews.json
```

## Run it

From the repo root, with the same `.env` as the pipeline (`LLM_MODEL`, `LLM_API_KEY`, `LLM_BASE_URL`):

```bash
pip install -r backend/requirements.txt

python backend/run_matching.py --candidates-only   # 1. count pairs, no AI calls (~1 s)
python backend/run_matching.py --limit 10          # 2. judge 10 pairs, read the output, tweak if needed
python backend/run_matching.py                     # 3. judge all (~456 pairs). Stop/restart any time: it resumes
python backend/score.py data/gold_ecolabel.xlsx    # 4. accuracy against the gold set

uvicorn backend.app:app --reload                   # API on http://127.0.0.1:8000  (try it at /docs)
python -m pytest backend/tests -q                  # tests (fake AI, no key needed)
```

`data/output/matches.json` currently holds **placeholder** matches made with `--heuristic`
(no AI, every one marked "needs human") so the website can be built straight away.
The real run replaces them.

Options for `run_matching.py`: `--docs PDPA DPDP` (only some documents), `--workers 2` (parallel AI calls;
use 1 if you hit rate limits), `--top-k 3` (candidates per rule), `--redo` (judge everything again).
Set `JUDGE_MODEL` in `.env` to use a different model for judging than for extraction.

## How matching works

**1. Candidate search** (`crossmap/candidates.py`). Every rule is compared with every rule of the
other documents **in the same family** (ecolabels with ecolabels, laws with laws, never across).
Each rule keeps its 3 most similar rules in each other document, both directions. Rules with
the same GECA code (GN-2.2 ↔ GN-2.2) are always paired, and each law section also meets the 2 closest
sections on the same topic. Similarity = TF-IDF on title + summary + text, plus:
- a small concept list, so "erase" in one law can meet "retention" in another;
- **subsection matching**: laws pack several duties into one section (India's DPDP s.8 covers security,
  breach notice, erasure and the DPO), so a short rule is also compared with each `(1)`, `(2)`... subsection.

Result on our 5 documents: **456 pairs** to judge (out of ~7,300 possible). All 6 gold pairs, 10/10
GECA pairs and 24/26 PDPA↔DPDP pairs we spot-checked are found. About 550k tokens for a full run. Optional: `EMBED_BACKEND=fastembed` adds a free local
embedding model (`pip install fastembed`, downloads ~130 MB once).

**2. AI judge** (`crossmap/judge.py`). For each pair the LLM gets both rules (title, summary,
limits, text, evidence) and returns:

```json
{"label": "stricter", "stricter_rule": "A", "reason": "FFFM-A requires 7 years (10 for mattresses), FF-B only 5 years.", "confidence": 0.93}
```

Labels: `equivalent` (GECA: Shared), `stricter` (Tiered), `conflicting` (Inconsistent), `no_match`.
"Not covered" (GECA: Unique) is not a judge label: a rule is not covered when none of its pairs
in the other document is a match.

**3. Doubt goes to a human.** A match is put on the "needs a human" list when:
- the judge's confidence is below 0.7 (`REVIEW_THRESHOLD`);
- the judge disagrees with the numbers: it says "equivalent" but the limits differ, says "stricter"
  but the numbers are equal, or picks the wrong side (`crossmap/numeric.py` checks minimums and
  maximums with the same unit);
- it is "conflicting" (always checked by a person);
- the pipeline flagged one of the two rules (`needs_review`);
- it is an unsure "no match" between very similar rules (possible missed match).

People accept/reject on the review screen; decisions go to `reviews.json`, separate from
`matches.json`, so re-running the matcher never wipes them. A rejected match counts as no match.

## API

All responses are JSON. Interactive docs with every parameter: `/docs`.

| Method | Path | What it gives the website |
|---|---|---|
| GET | `/documents` | the 5 documents, family, region, rule counts |
| GET | `/rules?doc=&topic=&q=` | rules (full Rule objects), filter by document/topic/search text |
| GET | `/rules/{rule_id}` | one rule |
| GET | `/columns?docs=FFFM-A,FF-B,IM` | base columns + AI-suggested extra columns (column picker) |
| GET | `/matches?doc_a=&doc_b=&label=&needs_human=&status=&rule_id=` | matches (no_match hidden unless `include_no_match=true`) |
| GET | `/matches/{match_id}` | one match + both full rules (side-by-side screen) |
| POST | `/matches/{match_id}/review` | body `{"decision": "accepted"\|"rejected"\|"pending", "label": optional, "stricter_side": "a"\|"b", "note": ""}` |
| GET | `/review-queue?doc=` | the "needs a human" list, least confident first, with both rules |
| GET | `/coverage?doc_a=PDPA&doc_b=DPDP` | each rule of A: matched (how) or `not_covered` |
| GET | `/expansion?from=PDPA&to=DPDP` | "what's new for me?": `new`, `tougher`, `different`, `already_covered` |
| GET | `/expansion?from=FF-B&to=FFFM-A` | same view for GECA: what it takes to move up to Level A |
| GET | `/ladder?topic=` | strictness ladder: same criterion across the 3 GECA standards, strictest first |
| GET | `/checklist?moves=PDPA:DPDP,FF-B:FFFM-A` | GreenNest: one to-do list across both moves + proof to keep |
| GET | `/proof?docs=PDPA,DPDP` | "map once, comply many": each kind of proof and how many rules it serves |
| GET | `/export?format=xlsx\|csv&docs=` | download (Excel has a Matches sheet incl. not-covered rows, and a Rules sheet) |
| GET | `/stats` | counts for a dashboard |

### Match object

```json
{
  "match_id": "FFFM-A-GN-2.2__FF-B-GN-2.2",
  "rule_a": "FFFM-A-GN-2.2", "rule_b": "FF-B-GN-2.2",
  "doc_a": "FFFM-A", "doc_b": "FF-B", "family": "ecolabel",
  "label": "stricter",                 // equivalent | stricter | conflicting | no_match (the AI's label)
  "stricter_side": "a",                // which rule is stricter, only for "stricter"
  "reason": "FFFM-A requires 7 years (10 for mattresses), FF-B only 5 years.",
  "confidence": 0.93, "similarity": 0.81,
  "needs_human": false, "why_human": [],
  "status": "pending",                 // pending | accepted | rejected (set on the review screen)
  "human_label": null, "human_stricter_side": null, "note": "",
  "judge": "gpt-4o-mini"               // or "heuristic" for placeholder data
}
```

`rule_a` always comes from the document listed first (FFFM-A, FF-B, IM, PDPA, DPDP). If a person
corrected the label, show `human_label` instead of `label`. The Rule object is exactly what the
pipeline writes (`schema_example.json`).

## Deploy (Render)

`render.yaml` in the repo root: Render → New → Blueprint → pick the repo. Add `LLM_*` variables
only if you want to run matching on the server (the API itself needs no key). The website then
calls `https://<your-service>.onrender.com`.

Note: on Render's free plan the disk resets on every deploy, so reviews made on the live site
are lost then. Fine for the demo; moving `reviews.json` into Supabase is the next step if needed.

## Files

| file | what |
|---|---|
| `run_matching.py` | command line: candidates → judge → `matches.json` |
| `app.py` | FastAPI app |
| `score.py` | accuracy against gold workbooks (extraction + matching) |
| `crossmap/candidates.py` | candidate search (TF-IDF, subsections, optional embeddings) |
| `crossmap/judge.py` | judge prompt, AI call with retries, needs-a-human checks |
| `crossmap/numeric.py` | compares limits (minimums/maximums, same unit) |
| `crossmap/views.py` | coverage, expansion, ladder, checklist, proof, export |
| `crossmap/store.py` | matches.json + reviews.json |
| `crossmap/schemas.py` | Rule / Match / Review shapes |
| `crossmap/config.py` | document list, families, thresholds, env settings |
