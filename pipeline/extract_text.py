from pathlib import Path

import pymupdf as fitz
import pdfplumber

RAW = Path("data/raw")
OUT = Path("data/output")
OUT.mkdir(parents=True, exist_ok=True)

for pdf_path in RAW.glob("*.pdf"):
    name = pdf_path.stem
    print(f"\n=== {name} ===")

    # Text, page by page
    doc = fitz.open(pdf_path)
    with open(OUT / f"{name}_text.txt", "w") as f:
        for i, page in enumerate(doc, start=1):
            text = page.get_text()
            f.write(f"\n--- PAGE {i} ---\n{text}")
            if not text.strip():
                print(f"  Page {i}: NO TEXT (maybe scanned)")
    print(f"  Pages: {len(doc)}")

    # Tables
    table_count = 0
    with pdfplumber.open(pdf_path) as pdf, open(OUT / f"{name}_tables.txt", "w") as f:
        for i, page in enumerate(pdf.pages, start=1):
            for t in page.extract_tables():
                table_count += 1
                f.write(f"\n--- PAGE {i}, TABLE {table_count} ---\n")
                for row in t:
                    f.write(" | ".join(str(c) for c in row) + "\n")
    print(f"  Tables found: {table_count}")
