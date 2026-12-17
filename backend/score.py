#!/usr/bin/env python3
"""Score the AI against the hand-labelled gold sets.

  python backend/score.py data/gold_ecolabel.xlsx
  python backend/score.py data/gold_ecolabel.xlsx data/gold_privacy.xlsx --out data/output/score_report.md

Each gold workbook can have two sheets (same layout as CrossMap_30_criteria.xlsx):

  "Criteria"  extraction gold: Standard, Criterion no., Topic, Limit, Unit, ...
              -> did the pipeline get the topic, the numbers and the units right?
  "Pairs"     matching gold: Standard A, Criterion A, Standard B, Criterion B, Label, Reason
              Label: Equivalent | Stricter | Conflicting | Not covered (GECA words also work).
              "Stricter" means Standard A is the stricter one; write "Stricter (B)" if it's B.
              For "Not covered", leave Criterion B empty.
              -> did candidate search find the pair, and did the judge give the right label?
"""
from __future__ import annotations

import argparse
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from crossmap import config, views  # noqa: E402
from crossmap.data import load_rules  # noqa: E402
from crossmap.numeric import norm_unit  # noqa: E402
from crossmap.store import final_label, final_side, load_matches  # noqa: E402

GOLD_LABELS = {
    "equivalent": "equivalent", "shared": "equivalent", "same": "equivalent",
    "stricter": "stricter", "tiered": "stricter",
    "conflicting": "conflicting", "inconsistent": "conflicting",
    "not covered": "not_covered", "not_covered": "not_covered", "unique": "not_covered",
    "no match": "no_match", "no_match": "no_match", "unrelated": "no_match",
}


def _rows(path: Path, sheet: str) -> list[dict]:
    import openpyxl
    wb = openpyxl.load_workbook(path, data_only=True)
    if sheet not in wb.sheetnames:
        return []
    ws = wb[sheet]
    rows = list(ws.iter_rows(values_only=True))
    head = [str(h).strip() if h else "" for h in rows[0]]
    out = []
    for r in rows[1:]:
        if not any(r):
            continue
        out.append({h: ("" if v is None else str(v).strip()) for h, v in zip(head, r)})
    return out


def _gold_label(text: str) -> tuple[str | None, str | None]:
    t = text.lower().strip()
    side = None
    m = re.match(r"(stricter|tiered)\s*\(?\s*([ab])\s*\)?", t)
    if m:
        return "stricter", m.group(2)
    lab = GOLD_LABELS.get(t)
    if lab == "stricter":
        side = "a"
    return lab, side


def _numbers(text: str) -> set[float]:
    return {float(x) for x in re.findall(r"\d+(?:\.\d+)?", text.replace(",", ""))}


# ----------------------------------------------------------------- pairs ---
def score_pairs(gold: list[dict], rules: list[dict], matches: list[dict]) -> tuple[list[str], dict]:
    by_id = {r["rule_id"]: r for r in rules}
    by_pair = {}
    for m in matches:
        by_pair[(m["rule_a"], m["rule_b"])] = (m, False)
        by_pair[(m["rule_b"], m["rule_a"])] = (m, True)          # flipped
    lines, conf = [], Counter()
    n = found = correct = side_ok = side_n = 0
    errors = []
    for g in gold:
        lab, gside = _gold_label(g.get("Label", ""))
        if not lab:
            continue
        ra = f"{g.get('Standard A')}-{g.get('Criterion A')}"
        if lab == "not_covered":
            db = g.get("Standard B")
            if ra not in by_id or not db:
                continue
            cov = views.coverage(rules, matches, g["Standard A"], db)
            status = next((r["status"] for r in cov["rules"] if r["rule_id"] == ra), "missing")
            n += 1
            ok = status == "not_covered"
            correct += ok
            conf[("not_covered", status)] += 1
            if not ok:
                errors.append(f"| {ra} | (nothing in {db}) | not covered | {status} | AI matched it to something |")
            continue
        rb = f"{g.get('Standard B')}-{g.get('Criterion B')}"
        if ra not in by_id or rb not in by_id:
            lines.append(f"- skipped {ra} x {rb}: rule id not found in the pipeline output")
            continue
        n += 1
        hit = by_pair.get((ra, rb))
        if not hit:
            pred, pside = "not_a_candidate", None
        else:
            m, flipped = hit
            found += 1
            pred = final_label(m)
            pside = final_side(m)
            if pside and flipped:
                pside = "a" if pside == "b" else "b"
        ok = pred == lab
        correct += ok
        conf[(lab, pred)] += 1
        if lab == "stricter" and pred == "stricter":
            side_n += 1
            side_ok += pside == gside
            if pside != gside:
                ok = False
        if not ok:
            reason = hit[0].get("reason", "") if hit else "candidate search did not pair them"
            errors.append(f"| {ra} | {rb} | {lab}{' (' + gside.upper() + ')' if gside else ''} | "
                          f"{pred}{' (' + pside.upper() + ')' if pside else ''} | {reason[:140]} |")
    stats = {"pairs": n, "found_by_search": found, "label_correct": correct, "stricter_side_correct": side_ok,
             "stricter_side_total": side_n}
    if n:
        lines += [f"- Gold pairs scored: **{n}**",
                  f"- Candidate search found the pair: **{found}/{n - conf_total(conf, 'not_covered')}**",
                  f"- Label correct (including direction for 'stricter'): **{correct}/{n} = {correct / n:.0%}**"]
        if side_n:
            lines.append(f"- Direction right when both said 'stricter': {side_ok}/{side_n}")
        labs = ["equivalent", "stricter", "conflicting", "no_match", "not_covered"]
        preds = labs + ["not_a_candidate", "missing"]
        used = [p for p in preds if any(conf[(g, p)] for g in labs)]
        lines += ["", "Confusion (rows = gold, columns = AI):", "",
                  "| gold \\ AI | " + " | ".join(used) + " |", "|---" * (len(used) + 1) + "|"]
        for gl in labs:
            if any(conf[(gl, p)] for p in used):
                lines.append(f"| {gl} | " + " | ".join(str(conf[(gl, p)]) for p in used) + " |")
        if errors:
            lines += ["", "What the AI got wrong:", "", "| rule A | rule B | gold | AI | AI's reason |",
                      "|---|---|---|---|---|"] + errors
    return lines, stats


def conf_total(conf: Counter, gold_label: str) -> int:
    return sum(v for (g, _), v in conf.items() if g == gold_label)


# -------------------------------------------------------------- criteria ---
def score_criteria(gold: list[dict], rules: list[dict]) -> tuple[list[str], dict]:
    by_id = {r["rule_id"]: r for r in rules}
    n = topic_ok = num_total = num_found = unit_ok = unit_n = 0
    rows = []
    for g in gold:
        rid = f"{g.get('Standard')}-{g.get('Criterion no.')}"
        r = by_id.get(rid)
        if not r:
            rows.append(f"| {rid} | not found in pipeline output | | | |")
            continue
        n += 1
        ex = r.get("extra") or {}
        gt = g.get("Topic", "").lower().replace(" ", "_")
        t_ok = gt == ex.get("topic")
        topic_ok += t_ok
        gnums = _numbers(g.get("Limit", ""))
        anums = {l.get("value_number") for l in ex.get("limits", []) if l.get("value_number") is not None}
        hit = {x for x in gnums if any(abs(x - y) < 1e-9 for y in anums)}
        num_total += len(gnums)
        num_found += len(hit)
        gunit = norm_unit(g.get("Unit", "").split("(")[0].split(";")[0])
        aunits = {norm_unit(l.get("unit")) for l in ex.get("limits", [])}
        u_ok = None
        if gunit:
            unit_n += 1
            u_ok = any(a and (a in gunit or gunit in a) for a in aunits)
            unit_ok += bool(u_ok)
        missing = sorted(gnums - hit)
        if not t_ok or missing or u_ok is False:
            rows.append(f"| {rid} | {g.get('Topic')} vs AI {ex.get('topic')} {'✓' if t_ok else '✗'} | "
                        f"{g.get('Limit')} | {', '.join(map(str, missing)) or '✓'} | "
                        f"{g.get('Unit')} {'✓' if u_ok else ('✗' if u_ok is False else '')} |")
    lines = []
    if n:
        lines += [f"- Criteria scored: **{n}**",
                  f"- Topic same as gold: **{topic_ok}/{n}** (gold and AI use slightly different topic lists, see below)",
                  f"- Numbers in the gold limit that the AI also extracted: **{num_found}/{num_total}**",
                  f"- Unit found: **{unit_ok}/{unit_n}**"]
        if rows:
            lines += ["", "Rows with a difference:", "", "| criterion | topic | gold limit | numbers missed | unit |",
                      "|---|---|---|---|---|"] + rows
    return lines, {"criteria": n, "topic_ok": topic_ok, "numbers_found": num_found, "numbers_total": num_total}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("gold", nargs="+", type=Path, help="gold workbook(s)")
    ap.add_argument("--out", type=Path, default=config.DATA_DIR / "score_report.md")
    a = ap.parse_args(argv)
    rules, matches = load_rules(), load_matches()
    judges = Counter(m.get("judge") for m in matches)
    report = ["# CrossMap accuracy against the gold sets", ""]
    if judges.get("heuristic"):
        report += ["> **Warning:** some matches are placeholders from `--heuristic`, not the AI judge. "
                   "Run `python backend/run_matching.py` first for real scores.", ""]
    for path in a.gold:
        report += [f"## {path.name}", ""]
        crit = _rows(path, "Criteria")
        if crit:
            lines, _ = score_criteria(crit, rules)
            report += ["### Extraction (pipeline)", ""] + lines + [""]
        pairs = _rows(path, "Pairs")
        if pairs:
            lines, _ = score_pairs(pairs, rules, matches)
            report += ["### Matching (candidate search + judge)", ""] + lines + [""]
        if not crit and not pairs:
            report += ["No 'Criteria' or 'Pairs' sheet found.", ""]
    report += ["_Small gold sets: treat these as an early accuracy check, not a final score._"]
    a.out.write_text("\n".join(report) + "\n")
    print("\n".join(report))
    print(f"\n-> {a.out}")


if __name__ == "__main__":
    main()
