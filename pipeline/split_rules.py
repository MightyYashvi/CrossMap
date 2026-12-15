import json
import re
from collections import Counter
from pathlib import Path

OUT = Path("data/output")
DOCS = ["FFFM-A", "FF-B", "IM"]

HEADING = re.compile(r"^([A-Z]{2,4}-\d+(?:\.\d+)*)\s+([A-Z0-9][A-Z0-9 ,&/()'’\-–]+?)\s*$")
CRITERION = re.compile(r"^Criterion\s+([A-Z]{2,4}-[\d.]+)\s*:\s*(.*)")
DOC_ITEM = re.compile(r"^DoC\s+([A-Z]{2,4}-[\d.]+?)\.?\s*:\s*(.*)")
PAGE_MARK = re.compile(r"^--- PAGE (\d+) ---$")
PAGE_NUM = re.compile(r"^Page \d+ of \d+$")


def load_lines(doc):
    """Read extracted text, drop page numbers and the repeated running header."""
    raw = [l.strip() for l in (OUT / f"{doc}_text.txt").read_text().splitlines()]

    # The running header is the line that most often comes right after "Page X of Y"
    after_page_num = [raw[i + 1] for i in range(len(raw) - 1) if PAGE_NUM.match(raw[i])]
    header = Counter(after_page_num).most_common(1)[0][0] if after_page_num else None

    page, lines = 0, []
    for s in raw:
        m = PAGE_MARK.match(s)
        if m:
            page = int(m.group(1))
            continue
        if not s or PAGE_NUM.match(s) or s == header:
            continue
        lines.append((page, s))
    return lines


def split_into_chunks(lines):
    """Cut the document at every heading like 'MS-2.4 HAZARDOUS SUBSTANCES ...'."""
    chunks, cur = [], None
    for page, s in lines:
        h = HEADING.match(s)
        if h:
            if cur:
                chunks.append(cur)
            cur = {"code": h.group(1), "title": h.group(2).strip(), "page": page, "lines": []}
        elif cur:
            cur["lines"].append(s)
    if cur:
        chunks.append(cur)
    return chunks


def parse_chunk(chunk, doc):
    """Separate intro, criterion text and DoC evidence items."""
    intro, criterion, evidence, notes = [], [], [], []
    mode = "intro"
    for s in chunk["lines"]:
        if s.startswith("Demonstration of Conformance"):
            mode = "doc"
            extra = s[len("Demonstration of Conformance"):].strip()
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
        "not_applicable": "Currently not applicable" in full_text,
        "intro": " ".join(intro),
        "requirement_text": " ".join(criterion),
        "evidence": evidence,
        "doc_notes": notes,
        "original_text": full_text,
    }


def main():
    for doc in DOCS:
        chunks = split_into_chunks(load_lines(doc))

        # If a code appears twice (e.g. table of contents), keep the longest chunk
        best = {}
        for ch in chunks:
            if ch["code"] not in best or len(ch["lines"]) > len(best[ch["code"]]["lines"]):
                best[ch["code"]] = ch

        rules = [parse_chunk(ch, doc) for ch in best.values()]
        rules.sort(key=lambda r: r["page"])

        criteria = [r for r in rules if r["requirement_text"]]
        not_app = [r for r in rules if r["not_applicable"]]
        sections = [r for r in rules if not r["requirement_text"] and not r["not_applicable"]]

        (OUT / f"{doc}_rules.json").write_text(json.dumps(rules, indent=2, ensure_ascii=False))

        print(f"\n=== {doc} ===")
        print(f"  Headings found:       {len(rules)}")
        print(f"  Criteria with text:   {len(criteria)}")
        print(f"  Not applicable:       {len(not_app)}")
        print(f"  Section headers only: {len(sections)}")
        print(f"  Duplicates dropped:   {len(chunks) - len(best)}")
        for r in criteria[:3]:
            print(f"  - {r['code']} {r['section']} (p.{r['page']}): "
                  f"{r['requirement_text'][:80]}... [{len(r['evidence'])} DoCs]")


if __name__ == "__main__":
    main()
