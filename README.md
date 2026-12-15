# CrossMap

Upload 2–5 rulebook PDFs → get a checkable table of rules and cross-document matches.

## What it does
1. **Upload** 2–5 PDF rulebooks
2. **Split** each into separate rules using numbering and headings
3. **Suggest columns** that fit the documents (e.g. limit, unit for ecolabels)
4. **Match** rules across documents (embedding search + AI judge)
5. **Review** matches side by side; unsure ones go to a human
6. **Export** as CSV or Excel

## Match labels
| Label | GECA term | Meaning |
|---|---|---|
| Equivalent | Shared | Same rule |
| Stricter | Tiered | Same rule, tougher version |
| Conflicting | Inconsistent | Same topic, clashing wording |
| Not covered | Unique | Only one rulebook has it |

## Examples
- **Ecolabels:** GECA FFFM-A, FF-B, IM
- **Privacy laws:** Singapore PDPA, India DPDP Act

## Team
- Extraction pipeline: Yashvi
- Matching engine + backend: CS 2
- Website: CS 3
- Ecolabel domain + gold set: CS + Sustainability
- Privacy domain, self-check, GTM: Business

## Stack
FastAPI, Pydantic, LLM with structured output, embeddings, Supabase (pgvector), Next.js

## Folders
- `pipeline/` PDF extraction and rule splitting
- `backend/` matching engine and API
- `frontend/` website
- `data/` PDFs, outputs and gold sets
