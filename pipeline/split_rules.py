import re
import json
import sys
from collections import Counter
from pathlib import Path

OUT = Path("data/output")
DOCS = sys.argv[1:] or ["FFFM-A", "FF-B", "IM"]

CODE = r"[A-Z]{2,4}-\d+(?:\.\d+)*"
# Heading: code (optional colon), then a CAPS title on the same line, or nothing (title on next line)
HEADING = re.compile(rf"^({CODE}):?\s*([A-Z0-9][A-Z0-9 ,&/()'’\-–<>]*)?\s*$")
CAPS_LINE = re.compile(r"^[A-Z0-9][A-Z0-9 ,&/()'’\-–]*$")
CRITERION = re.compile(rf"^Criterion\s+({CODE})\s*:\s*(.*)")
DOC_ITEM = re.compile(rf"^DoC\s+({CODE})\.?\s*:\s*(.*)")
PAGE_MARK = re.compile(r"^--- PAGE (\d+) ---$")
PAGE_NUM = re.compile(r"^Page \d+ of \d+")
BODY_START = "GENERAL STANDARD REQUIREMENTS"             # first part of every GECA Gen 3 standard
BODY_END = ("EVIDENCE OF CONFORMANCE", "APPENDIX A")   # stop before the checklist appendix
# Big part titles between sections, e.g. "MATERIAL AND SUBSTANCE SAFETY", "HS HEALTH AND SOCIAL"
PART_TITLE = re.compile(r"^(GENERAL STANDARD REQUIREMENTS|MATERIAL AND SUBSTANCE SAFETY|(?:GN|MS|HS|EV)(?: [A-Z][A-Z ,&]+)?)$")
NOTE_START = ("Exception", "Note:", "Note ")             # text after DoCs that is not evidence


def load_lines(doc):
    """Read extracted text, drop page numbers, the running header, and everything after the body."""
    raw = [l.strip() for l in (OUT / f"{doc}_text.txt").read_text().splitlines()]

    # Running header = the most common line that mentions the standard name (e.g. "... Standard (Gen 3.0)")
    counts = Counter(l for l in raw if "Standard (Gen" in l or "Standard (" in l)
    header = counts.most_common(1)[0][0] if counts else None

    # Skip the cover, contents and intro: start at the first part title
    start = next((i for i, l in enumerate(raw) if l == BODY_START), 0)

    page, lines = 0, []
    for s in raw[:start]:
        m = PAGE_MARK.match(s)
        if m:
            page = int(m.group(1))
    for s in raw[start:]:
        m = PAGE_MARK.match(s)
        if m:
            page = int(m.group(1))
            continue
        if lines and s.startswith(BODY_END):
            break
        if not s or PAGE_NUM.match(s) or s == header:
            continue
        # header sometimes shares a line with the page number
        if header and header in s and PAGE_NUM.search(s.replace(header, "").strip() or "x"):
            continue
        lines.append((page, s))
    return lines


def split_into_chunks(lines):
    """Cut at every heading. Handles titles on the next line and titles that wrap."""
    chunks, cur, i = [], None, 0
    while i < len(lines):
        page, s = lines[i]
        if PART_TITLE.match(s):
            if cur:
                chunks.append(cur)
            cur = None          # drop the part's intro text; it is not part of any criterion
            i += 1
            continue
        h = HEADING.match(s)
        if h and not s.startswith("Criterion"):
            code, title = h.group(1), (h.group(2) or "").strip()
            # Pull in title lines that continue on the next line(s)
            j = i + 1
            while j < len(lines) and CAPS_LINE.match(lines[j][1]) and not HEADING.match(lines[j][1]) \
                    and not PART_TITLE.match(lines[j][1]) and len(lines[j][1]) < 90:
                title = f"{title} {lines[j][1]}".strip()
                j += 1
            if cur:
                chunks.append(cur)
            cur = {"code": code, "title": title, "page": page, "lines": []}
            i = j
            continue
        if cur:
            cur["lines"].append(s)
        i += 1
    if cur:
        chunks.append(cur)
    return chunks


def parse_chunk(chunk, doc):
    """Separate intro, criterion text, DoC evidence items and notes."""
    intro, criterion, evidence, notes = [], [], [], []
    mode = "intro"
    for s in chunk["lines"]:
        if s.startswith("Demonstration of Conformance"):
            mode = "doc"
            extra = s[len("Demonstration of Conformance"):].strip(" :")
            if extra:
                notes.append(extra)
            continue
        c = CRITERION.match(s)
        if c:
            mode = "criterion"
            criterion.append(c.group(2))
            continue
        d = DOC_ITEM.match(s)
        if d:
            mode = "doc"
            evidence.append({"id": d.group(1), "text": d.group(2)})
            continue
        if mode == "doc" and s.startswith(NOTE_START):
            mode = "notes"
        if mode == "intro":
            intro.append(s)
        elif mode == "criterion":
            criterion.append(s)
        elif mode == "doc" and evidence:
            evidence[-1]["text"] += " " + s
        else:
            notes.append(s)

    full_text = "\n".join(chunk["lines"])
    return {
        "rule_id": f"{doc}-{chunk['code']}",
        "source_doc": doc,
        "code": chunk["code"],
        "section": chunk["title"],
        "page": chunk["page"],
        "not_applicable": "Currently not applicable" in full_text and not criterion,
        "intro": " ".join(intro),
        "requirement_text": " ".join(criterion),
        "evidence": evidence,
        "doc_notes": notes,
        "original_text": full_text,
    }


def main():
    for doc in DOCS:
        lines = load_lines(doc)
        chunks = split_into_chunks(lines)

        best = {}
        for ch in chunks:
            if ch["code"] not in best or len(ch["lines"]) > len(best[ch["code"]]["lines"]):
                best[ch["code"]] = ch

        rules = [parse_chunk(ch, doc) for ch in best.values()]
        rules.sort(key=lambda r: r["page"])

        criteria = [r for r in rules if r["requirement_text"]]
        not_app = [r for r in rules if r["not_applicable"]]
        sections = [r for r in rules if not r["requirement_text"] and not r["not_applicable"]]

        # Sanity check: every "Criterion XX-n:" line in the body should become one rule
        expected = sum(1 for _, s in lines if CRITERION.match(s))
        no_docs = [r["code"] for r in criteria if not r["evidence"]]

        (OUT / f"{doc}_rules.json").write_text(json.dumps(rules, indent=2, ensure_ascii=False))

        print(f"\n=== {doc} ===")
        print(f"  Headings found:        {len(rules)}")
        print(f"  Criteria with text:    {len(criteria)}  (PDF has {expected} 'Criterion' lines)")
        print(f"  Not applicable:        {len(not_app)}")
        print(f"  Section headers only:  {len(sections)}")
        print(f"  Duplicates dropped:    {len(chunks) - len(best)}")
        if no_docs:
            print(f"  Criteria with no DoCs: {', '.join(no_docs)}")
        if len(criteria) != expected:
            print("  WARNING: criteria count does not match the PDF")


if __name__ == "__main__":
    main()
