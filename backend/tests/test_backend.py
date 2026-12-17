"""Run from the repo root:  python -m pytest backend/tests -q

Uses a small set of real rules in tests/fixtures (copied from the pipeline output)
and a fake AI, so no API key is needed.
"""
import json
import shutil
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from crossmap import config, store, views  # noqa: E402
from crossmap.candidates import find_candidates  # noqa: E402
from crossmap.data import load_rules  # noqa: E402
from crossmap.judge import LLMJudge, Verdict, build_prompt, finalize  # noqa: E402
from crossmap.numeric import compare_limits  # noqa: E402


@pytest.fixture()
def data_dir(tmp_path, monkeypatch):
    for p in (HERE / "fixtures").glob("*.json"):
        shutil.copy(p, tmp_path / p.name)
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    return tmp_path


@pytest.fixture()
def rules(data_dir):
    return load_rules(data_dir)


def R(rules, rid):
    return next(r for r in rules if r["rule_id"] == rid)


# ------------------------------------------------------------- candidates ---
def test_candidates_find_known_pairs_and_never_cross_families(rules):
    cands = find_candidates(rules, top_k=2)
    keys = {(c["rule_a"], c["rule_b"]) for c in cands}
    for pair in [("FFFM-A-GN-2.2", "FF-B-GN-2.2"), ("FFFM-A-EV-4.6", "FF-B-EV-6.5"),
                 ("FFFM-A-EV-4.6", "IM-EV-6.5"), ("PDPA-S26", "DPDP-S16"), ("PDPA-S24", "DPDP-S8")]:
        assert pair in keys, pair
    assert all(config.family_of(c["doc_a"]) == config.family_of(c["doc_b"]) for c in cands)
    assert all(c["doc_a"] != c["doc_b"] for c in cands)


# ---------------------------------------------------------------- numbers ---
def test_numbers_decide_clear_cases_only(rules):
    assert compare_limits(R(rules, "FFFM-A-GN-2.2"), R(rules, "FF-B-GN-2.2"))["verdict"] == "a"   # 7/10 vs 5 years
    assert compare_limits(R(rules, "FF-B-GN-2.2"), R(rules, "IM-GN-2.2"))["verdict"] == "same"
    # "> 50 g" vs "> 100 g": direction depends on wording, so no verdict
    assert compare_limits(R(rules, "FFFM-A-EV-4.6"), R(rules, "FF-B-EV-6.5"))["verdict"] is None


# ------------------------------------------------------------------ judge ---
def test_verdict_cleans_labels():
    assert Verdict(label="Tiered", stricter_rule="a", confidence="0.9").label == "stricter"
    assert Verdict(label="Shared").label == "equivalent"
    assert Verdict(label="unique").label == "no_match"
    assert Verdict(label="equivalent", confidence=3).confidence == 1.0
    with pytest.raises(Exception):
        Verdict(label="maybe")


class _FakeCompletions:
    def __init__(self, replies):
        self.replies, self.calls = list(replies), []

    def create(self, **kw):
        self.calls.append(kw)
        content = self.replies.pop(0)
        msg = type("M", (), {"content": content})
        return type("R", (), {"choices": [type("C", (), {"message": msg})]})


def test_llm_judge_retries_bad_json(rules, monkeypatch):
    monkeypatch.setattr(config, "JUDGE_MODEL", "fake-model")
    j = LLMJudge.__new__(LLMJudge)
    j.model = j.name = "fake-model"
    fake = _FakeCompletions(['{"label": "maybe"}',
                             '{"label": "stricter", "stricter_rule": "A", "reason": "7 vs 5 years", "confidence": 0.9}'])
    j.client = type("Client", (), {"chat": type("Chat", (), {"completions": fake})})
    v = j(R(rules, "FFFM-A-GN-2.2"), R(rules, "FF-B-GN-2.2"), "ecolabel")
    assert v.label == "stricter" and v.stricter_rule == "A"
    assert len(fake.calls) == 2 and "invalid" in fake.calls[1]["messages"][0]["content"]


def test_prompt_contains_both_rules_and_numbers(rules):
    p = build_prompt(R(rules, "FFFM-A-GN-2.2"), R(rules, "FF-B-GN-2.2"), "ecolabel")
    assert "FFFM-A GN-2.2" in p and "FF-B GN-2.2" in p and "seven years" in p and "five years" in p
    assert "GECA" in p


def _cand(a, b):
    return {"rule_a": a["rule_id"], "rule_b": b["rule_id"], "family": config.family_of(a["source_doc"]),
            "similarity": 0.5}


def test_finalize_flags_disagreement_with_numbers(rules):
    a, b = R(rules, "FFFM-A-GN-2.2"), R(rules, "FF-B-GN-2.2")
    ok = finalize(_cand(a, b), a, b, Verdict(label="stricter", stricter_rule="A", confidence=0.9), "m")
    assert ok["stricter_side"] == "a" and not ok["needs_human"]
    wrong_side = finalize(_cand(a, b), a, b, Verdict(label="stricter", stricter_rule="B", confidence=0.9), "m")
    assert wrong_side["needs_human"] and "numbers suggest the other rule is stricter" in wrong_side["why_human"]
    eq = finalize(_cand(a, b), a, b, Verdict(label="equivalent", confidence=0.95), "m")
    assert eq["needs_human"]
    low = finalize(_cand(a, b), a, b, Verdict(label="equivalent", confidence=0.4), "m")
    assert "low confidence" in low["why_human"]
    none = finalize(_cand(a, b), a, b, Verdict(label="no_match", confidence=0.9), "m")
    assert not none["needs_human"]


# ------------------------------------------------------------------ views ---
def _doc(rule_id):
    return next(d for d in config.DOC_INFO if rule_id.startswith(d + "-"))


def _m(a, b, label, side=None, conf=0.9):
    return {"match_id": f"{a}__{b}", "rule_a": a, "rule_b": b, "doc_a": _doc(a), "doc_b": _doc(b),
            "family": config.family_of(_doc(a)), "label": label, "stricter_side": side, "reason": "r",
            "confidence": conf, "needs_human": False, "status": "pending"}


def test_expansion_groups(rules):
    ms = [_m("PDPA-S26", "DPDP-S16", "equivalent"),
          _m("PDPA-S24", "DPDP-S8", "stricter", "b"),
          _m("PDPA-S13", "DPDP-S6", "conflicting")]
    ex = views.expansion(rules, ms, "PDPA", "DPDP")
    ids = {g: [r["rule_id"] for r in ex[g]] for g in ("new", "tougher", "different", "already_covered")}
    assert ids["already_covered"] == ["DPDP-S16"]
    assert ids["tougher"] == ["DPDP-S8"]
    assert ids["different"] == ["DPDP-S6"]
    assert "DPDP-S9" in ids["new"]                       # children: nothing in PDPA
    assert "DPDP-S20" not in sum(ids.values(), [])       # Board salaries: not a company duty


def test_rejected_match_counts_as_not_covered(rules, data_dir):
    m = _m("PDPA-S26", "DPDP-S16", "equivalent")
    store.save_matches([m])
    assert views.expansion(rules, store.load_matches(), "PDPA", "DPDP")["already_covered"]
    store.save_review(m["match_id"], "rejected", None, None, "wrong")
    ex = views.expansion(rules, store.load_matches(), "PDPA", "DPDP")
    assert "DPDP-S16" in [r["rule_id"] for r in ex["new"]]


def test_ladder_orders_strictest_first(rules):
    ms = [_m("FFFM-A-GN-2.2", "FF-B-GN-2.2", "stricter", "a"),
          _m("FFFM-A-GN-2.2", "IM-GN-2.2", "stricter", "a"),
          _m("FF-B-GN-2.2", "IM-GN-2.2", "equivalent")]
    lad = views.ladder(rules, ms)
    warranty = next(c for c in lad if c["title"] == "Warranty")
    assert warranty["steps"][0]["rule_id"] == "FFFM-A-GN-2.2" and warranty["steps"][0]["rank"] == 1
    assert {s["rank"] for s in warranty["steps"][1:]} == {2}


# -------------------------------------------------------------------- API ---
def test_api_review_flow(rules, data_dir):
    from fastapi.testclient import TestClient
    sys.path.insert(0, str(HERE.parents[1]))
    from backend.app import app
    store.save_matches([_m("FFFM-A-GN-2.2", "FF-B-GN-2.2", "stricter", "a", conf=0.5) | {"needs_human": True}])
    c = TestClient(app)
    assert c.get("/review-queue").json()["count"] == 1
    r = c.post("/matches/FFFM-A-GN-2.2__FF-B-GN-2.2/review", json={"decision": "accepted"})
    assert r.status_code == 200 and r.json()["match"]["status"] == "accepted"
    assert c.get("/review-queue").json()["count"] == 0
    assert c.post("/matches/nope/review", json={"decision": "accepted"}).status_code == 404
    assert c.get("/export?format=xlsx").status_code == 200
    assert json.loads((data_dir / "reviews.json").read_text())
