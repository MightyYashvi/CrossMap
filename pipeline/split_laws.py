"""Split a law PDF into one rule per section.

Handles two layouts:
  - DPDP (India Gazette): "6. (1) The consent ..." with the section title in the page margin
  - PDPA (Singapore Statutes Online): title on its own line, then "13.  ..." or "14.—(1)  ..."

Section numbers must go up in order (5, 6, 6A, 7 ...). That stops stray numbered lines
(list items, years, page numbers) from being mistaken for new sections.

Usage:
    python pipeline/split_laws.py            # both
    python pipeline/split_laws.py PDPA
"""
import json
import re
import sys
from pathlib import Path

import pymupdf

RAW = Path("data/raw")
OUT = Path("data/output")
OUT.mkdir(parents=True, exist_ok=True)

LAWS = sys.argv[1:] or ["DPDP", "PDPA"]

# "6. (1) text"  /  "13.  text"  /  "14.—(1)  text"  /  "26B.—(1) text"
SECTION_START = re.compile(r"^(\d{1,3}[A-Z]{0,2})\.\s*(?:—|–|-)?\s*(\(1\)|[A-Z“\"(]|\[)")
REPEALED = re.compile(r"^\d{1,3}[A-Z]{0,2}\.?\s*\[?\(?Repealed", re.I)


def sec_key(code):
    """'15A' -> (15, 'A') so sections can be compared in order."""
    m = re.match(r"(\d+)([A-Z]*)", code)
    return int(m.group(1)), m.group(2)


def is_next(code, last):
    """True if `code` can follow `last` (e.g. 6 -> 7, 15 -> 15A, 15A -> 16)."""
    if last is None:
        return sec_key(code) == (1, "")
    n, s = sec_key(code)
    ln, ls = sec_key(last)
    if n == ln:
        return s > ls                  # 15 -> 15A, 26A -> 26B
    return n == ln + 1 and s in ("", "A")  # 6 -> 7, 26 -> 27, 26 -> 26A handled above


# ---------- DPDP: body column + margin titles ----------

def dpdp_lines(path):
    """Return (page, y, text) body lines, plus margin title blocks per page."""
    doc = pymupdf.open(path)
    body, margins = [], {}
    for pno, page in enumerate(doc, start=1):
        w = page.rect.width
        blocks = sorted(page.get_text("blocks"), key=lambda b: (round(b[1]), b[0]))  # reading order
        for x0, y0, x1, y1, text, *_ in blocks:
            text = text.strip()
            if not text:
                continue
            short_lines = max(len(l) for l in text.splitlines()) <= 22
            in_margin = x1 < w * 0.20 or x0 > w * 0.80
            touches_margin = x0 < w * 0.20 or x1 > w * 0.80
            if in_margin or (short_lines and touches_margin):   # margin title (maybe merged with a citation)
                note = " ".join(l for l in text.splitlines() if not re.fullmatch(r"\s*\d+ of \d{4}\.?\s*", l))
                if note.strip():
                    margins.setdefault(pno, []).append((y0, " ".join(note.split())))
            elif "GAZETTE OF INDIA" in text or text.startswith("SEC.") and len(text) < 60:
                continue                                 # running header
            else:
                for line in text.splitlines():
                    if line.strip():
                        body.append((pno, y0, line.strip()))
    return body, margins


def margin_title(margins, page, y):
    """Closest margin note on the same page, near the section's first line."""
    cands = [(abs(my - y), t) for my, t in margins.get(page, [])
             if not re.fullmatch(r"[\d ]+of \d{4}\.?", t)]   # skip '24 of 1997.' citations
    if not cands:
        return ""
    d, t = min(cands)
    return t.rstrip(".") if d < 80 else ""


def split_dpdp(path):
    body, margins = dpdp_lines(path)
    # Body starts at the first "1. (1)" line; stops at THE SCHEDULE
    sections, cur, last = [], None, None
    for page, y, line in body:
        if " ".join(line.split()).startswith(("THE SCHEDULE", "Breach of provisions of this Act", "UPLOADED BY",
                             "DR. REETA", "Sl. No.", "[See section 33")):
            break
        m = SECTION_START.match(line)
        if m and is_next(m.group(1), last):
            if cur:
                sections.append(cur)
            last = m.group(1)
            cur = {"code": last, "title": margin_title(margins, page, y), "page": page, "lines": [line]}
        elif cur:
            cur["lines"].append(line)
    if cur:
        sections.append(cur)
    return sections


# ---------- PDPA: title line above the section ----------

def pdpa_lines(path):
    doc = pymupdf.open(path)
    lines = []
    for pno, page in enumerate(doc, start=1):
        for line in page.get_text().splitlines():
            s = line.strip()
            if not s or s.startswith(("Singapore Statutes Online", "Current version as at",
                                       "PDF created date on")):
                continue
            if re.fullmatch(r"\[\d+/\d{4}(; ?\d+/\d{4})*\]", s):   # amendment tags like [40/2020]
                continue
            lines.append((pno, s))
    return lines


def split_pdpa(path):
    lines = pdpa_lines(path)
    # Skip the arrangement of sections: start at the body's PART 1 heading
    start = next((i for i, (_, s) in enumerate(lines) if s == "PART 1"), 0)
    sections, cur, last = [], None, None
    for i in range(start, len(lines)):
        page, s = lines[i]
        if re.match(r"^(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH) SCHEDULE", s) \
                or s.startswith("LEGISLATIVE HISTORY"):
            break
        m = SECTION_START.match(s)
        if m and is_next(m.group(1), last):
            prev = lines[i - 1][1] if i > 0 else ""
            structural = SECTION_START.match(prev) or REPEALED.match(prev) or HEADING_LINE.match(prev) \
                or prev.startswith("Division")
            title = "" if structural else prev
            if REPEALED.match(s):
                title = "(Repealed)"
            if cur:
                # the new title is the last line before the number; take it back from the previous section
                if title and title != "(Repealed)" and cur["lines"] and cur["lines"][-1] == title:
                    cur["lines"].pop()
                sections.append(cur)
            last = m.group(1)
            cur = {"code": last, "title": title, "page": page, "lines": [s]}
            continue
        if REPEALED.match(s) and cur is None:
            continue
        if cur:
            cur["lines"].append(s)
    if cur:
        sections.append(cur)
    # Drop structural headings (PART / Division) left at the end of a section
    for sec in sections:
        while sec["lines"] and re.match(r"^(PART \d+[A-Z]?|Division \d+)", sec["lines"][-1]):
            sec["lines"].pop()
    return sections


# ---------- shared output ----------

HEADING_LINE = re.compile(r"^(CHAPTER [IVXLC]+|PART \d+[A-Z]?)\s*$")


def trim_trailing_headings(lines):
    """Drop a CHAPTER/PART heading (and its all-caps title lines) left at the end of a section."""
    for i in range(len(lines) - 1, max(-1, len(lines) - 6), -1):
        if HEADING_LINE.match(lines[i]):
            rest = lines[i + 1:]
            if all(l.upper() == l or l.startswith("Division") for l in rest):
                return lines[:i]
    return lines


def to_rule(sec, doc):
    sec["lines"] = trim_trailing_headings(sec["lines"])
    text = "\n".join(sec["lines"])
    repealed = bool(re.search(r"\[Repealed|\(Repealed\)", text[:120])) or not text.strip()
    return {
        "rule_id": f"{doc}-S{sec['code']}",
        "source_doc": doc,
        "code": f"S{sec['code']}",
        "section": sec["title"],
        "page": sec["page"],
        "not_applicable": repealed,
        "intro": "",
        "requirement_text": "" if repealed else " ".join(sec["lines"]),
        "evidence": [],          # laws have no DoCs; evidence is inferred later by the LLM
        "doc_notes": [],
        "original_text": text,
    }


def main():
    for doc in LAWS:
        path = RAW / f"{doc}.pdf"
        sections = split_dpdp(path) if doc == "DPDP" else split_pdpa(path)
        rules = [to_rule(s, doc) for s in sections]
        (OUT / f"{doc}_rules.json").write_text(json.dumps(rules, indent=2, ensure_ascii=False))

        live = [r for r in rules if r["requirement_text"]]
        no_title = [r["code"] for r in live if not r["section"]]
        print(f"\n=== {doc} ===")
        print(f"  Sections found:   {len(rules)}  (last: {rules[-1]['code'] if rules else '-'})")
        print(f"  With text:        {len(live)}")
        print(f"  Repealed:         {len(rules) - len(live)}")
        if no_title:
            print(f"  Missing titles:   {', '.join(no_title)}")
        for r in live[:3]:
            print(f"  - {r['code']:<5} {r['section'][:45]:<45} p.{r['page']}  {r['requirement_text'][:60]}...")


if __name__ == "__main__":
    main()
