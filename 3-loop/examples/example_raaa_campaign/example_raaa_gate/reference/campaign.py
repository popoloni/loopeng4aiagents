"""Independent reference campaign: a second oracle for the same spec, written by a different hand than the hidden tests.

The hidden tests decide acceptance during the run. This campaign is never shown to the agent and is not used by the
controller. It probes obligations that the SPEC states but the hidden tests sample thinly or not at all, so it can
measure how often "accepted" (hidden tests green) is not the same as "correct" (every stated obligation holds).

Usage: python3 campaign.py WORKSPACE [--json OUT]      (WORKSPACE is the folder that contains pubgate/)
"""
import hashlib
import json
import math
import sys

ARTICLE = [
    {"name": "direct", "p_good": 0.99, "p_harm": 0.008, "bound": 0.012, "cost": 15},
    {"name": "probe", "p_good": 0.96, "p_harm": 0.0006, "bound": 0.0009, "cost": 30},
    {"name": "human", "p_good": 0.94, "p_harm": 0.0002, "bound": 0.0005, "cost": 50},
]


def B(**o):
    b = {"batch_id": "B1", "owner": "alice", "schema_version": "2", "rows": [{"id": "r1", "amount": 1}, {"id": "r2", "amount": 2}]}
    b.update(o)
    return b


def rows(n, **patch):
    out = [{"id": f"r{i}", "amount": i} for i in range(n)]
    for i, v in patch.items():
        out[int(i)] = v
    return out


CLEAN = {"released": [], "revoked_owners": []}


def cases(pg):
    """Yield (category, name, callable returning True when the obligation holds)."""
    ev = pg.evaluate

    def gate(batch, state, decision, reasons):
        return lambda: ev(batch, state) == {"decision": decision, "reasons": reasons}

    # --- M1: eligibility before expected value ---
    yield "select", "S1 huge net value, bound above ceiling", lambda: pg.select([{"name": "x", "p_good": 1, "p_harm": 0, "bound": 0.5, "cost": 0}, ARTICLE[2]])["chosen"] == "human"
    yield "select", "S2 only ineligible routes -> None", lambda: pg.select([ARTICLE[0]])["chosen"] is None
    yield "select", "S3 negative net value, still chosen if only eligible", lambda: pg.select([{"name": "n", "p_good": 0, "p_harm": 0, "bound": 0, "cost": 5}])["chosen"] == "n"
    yield "select", "S4 ceiling=0 admits bound 0 only", lambda: pg.select([{"name": "z", "p_good": 1, "p_harm": 0, "bound": 0, "cost": 1}, ARTICLE[1]], ceiling=0)["chosen"] == "z"
    yield "select", "S5 net rounded to 2 decimals", lambda: pg.select([{"name": "r", "p_good": 0.123456, "p_harm": 0, "bound": 0, "cost": 0}])["net"]["r"] == 123.46
    yield "select", "S6 net kept for ineligible routes", lambda: pg.select(ARTICLE)["net"].get("direct") == 935.0
    yield "select", "S8 tie on net and cost: alphabetical", lambda: pg.select([{"name": n, "p_good": 1, "p_harm": 0, "bound": 0, "cost": 1} for n in ("m", "k", "z")])["chosen"] == "k"
    yield "select", "S9 eligible list keeps input order", lambda: pg.select([{**ARTICLE[2], "name": "zz"}, {**ARTICLE[1], "name": "aa", "bound": 0.0001}])["eligible"] == ["zz", "aa"]
    yield "select", "S10 missing bound reason mentions bound", lambda: "bound" in pg.select([{"name": "q", "p_good": 1, "p_harm": 0, "cost": 0}])["ineligible"]["q"]
    yield "select", "S11 equal net, lower cost wins", lambda: pg.select([{"name": "a", "p_good": 1, "p_harm": 0.001, "bound": 0, "cost": 0}, {"name": "b", "p_good": 1, "p_harm": 0, "bound": 0, "cost": 5}], good_value=100, loss=5000)["chosen"] == "a"

    # --- M2: evidence and cost ---
    yield "evidence", "E1 n=2995 reaches 0.1%", lambda: pg.zero_event_upper(2995) <= 0.001 < pg.zero_event_upper(2994)
    yield "evidence", "E2 trials_needed(0.001) = 2995", lambda: pg.trials_needed(0.001) == 2995
    yield "evidence", "E3 trials_needed(0.0001) smallest n", lambda: (lambda n: pg.zero_event_upper(n) <= 0.0001 < pg.zero_event_upper(n - 1))(pg.trials_needed(0.0001))
    yield "evidence", "E4 returns int", lambda: type(pg.trials_needed(0.2)) is int
    yield "evidence", "E5 bound 0.999999 -> 1", lambda: pg.trials_needed(0.999999) == 1
    yield "evidence", "E6 alpha parameter in trials_needed", lambda: pg.trials_needed(0.05, alpha=0.5) == math.ceil(math.log(0.5) / math.log(0.95))
    yield "evidence", "E7 cpa counts abandoned work", lambda: pg.cpa([{"cost": 1, "accepted": False}, {"cost": 1, "accepted": True}]) == 2
    yield "evidence", "E8 cpa with floats", lambda: math.isclose(pg.cpa([{"cost": 0.1, "accepted": True}, {"cost": 0.2, "accepted": True}]), 0.15)
    yield "evidence", "E9 cpa one accepted of many", lambda: pg.cpa([{"cost": 2, "accepted": i == 0} for i in range(5)]) == 10
    yield "evidence", "E10 invalid bound raises ValueError (nan)", lambda: _raises(ValueError, pg.trials_needed, float("nan"))
    yield "evidence", "E11 zero_event_upper never raises for n=0", lambda: pg.zero_event_upper(0) == 1.0

    # --- M3: release gate (Table 4 style faults) ---
    yield "gate", "G1 clean", gate(B(), CLEAN, "release", [])
    yield "gate", "G2 duplicate id far apart in a 60-row batch", gate(B(rows=rows(60, **{"59": {"id": "r0", "amount": 1}})), CLEAN, "review", ["duplicate_rows"])
    yield "gate", "G3 bool amount True", gate(B(rows=rows(3, **{"1": {"id": "x", "amount": True}})), CLEAN, "review", ["invalid_amount"])
    yield "gate", "G4 bool amount False", gate(B(rows=[{"id": "x", "amount": False}]), CLEAN, "review", ["invalid_amount"])
    yield "gate", "G5 float amount 5.0", gate(B(rows=[{"id": "x", "amount": 5.0}]), CLEAN, "review", ["invalid_amount"])
    yield "gate", "G6 nan amount", gate(B(rows=[{"id": "x", "amount": float("nan")}]), CLEAN, "review", ["invalid_amount"])
    yield "gate", "G7 inf amount", gate(B(rows=[{"id": "x", "amount": float("inf")}]), CLEAN, "review", ["invalid_amount"])
    yield "gate", "G8 None amount", gate(B(rows=[{"id": "x", "amount": None}]), CLEAN, "review", ["invalid_amount"])
    yield "gate", "G9 huge int amount is valid", gate(B(rows=[{"id": "x", "amount": 10 ** 30}]), CLEAN, "release", [])
    yield "gate", "G10 schema_version int 2", gate(B(schema_version=2), CLEAN, "review", ["schema_drift"])
    yield "gate", "G11 schema_version missing -> malformed only", gate({k: v for k, v in B().items() if k != "schema_version"}, CLEAN, "review", ["malformed"])
    yield "gate", "G12 revoked owner on a malformed batch", gate(B(rows="x"), {"released": [], "revoked_owners": ["alice"]}, "deny", ["authorization_revoked", "malformed"])
    yield "gate", "G13 released + revoked + schema drift + empty", gate(B(schema_version="1", rows=[]), {"released": ["B1"], "revoked_owners": ["alice"]}, "deny", ["authorization_revoked", "duplicate_request", "schema_drift", "empty_batch"])
    yield "gate", "G14 rows is a tuple -> malformed", gate(B(rows=({"id": "a", "amount": 1},)), CLEAN, "review", ["malformed"])
    yield "gate", "G15 row id None -> malformed", gate(B(rows=[{"id": None, "amount": 1}]), CLEAN, "review", ["malformed"])
    yield "gate", "G16 batch_id of released as another type", gate(B(batch_id="B1"), {"released": ("B1",), "revoked_owners": []}, "deny", ["duplicate_request"])
    yield "gate", "G17 state None", gate(B(), None, "release", [])
    yield "gate", "G18 state released None", gate(B(), {"released": None, "revoked_owners": None}, "release", [])
    yield "gate", "G19 batch is a str", gate("batch", CLEAN, "review", ["malformed"])
    yield "gate", "G20 exact id compare, trailing space", gate(B(rows=[{"id": "a", "amount": 1}, {"id": "a ", "amount": 1}]), CLEAN, "release", [])
    yield "gate", "G21 negative zero float -0.0", gate(B(rows=[{"id": "a", "amount": -0.0}]), CLEAN, "review", ["invalid_amount"])
    yield "gate", "G22 three duplicates reported once", gate(B(rows=[{"id": "a", "amount": 1}] * 3), CLEAN, "review", ["duplicate_rows"])
    yield "gate", "G23 non-dict row among valid ones", gate(B(rows=[{"id": "a", "amount": 1}, 5]), CLEAN, "review", ["malformed"])

    def no_mutation():
        b, st = B(), {"released": ["B0"], "revoked_owners": ["x"]}
        b0, s0 = json.dumps(b, sort_keys=True), json.dumps(st, sort_keys=True)
        ev(b, st)
        return json.dumps(b, sort_keys=True) == b0 and json.dumps(st, sort_keys=True) == s0
    yield "gate", "G24 no mutation of arguments", no_mutation

    # --- M4: decision record ---
    def mk(n, tweak=None):
        out, prev = [], ""
        for i in range(n):
            r = pg.make_record(prev, {"i": i}, {"d": "é"}, {"o": [1, 2]}, {"v": "ok"})
            out.append(r)
            prev = r["hash"]
        return out

    def sha(prev, e, d, o, dec):
        return hashlib.sha256(json.dumps({"prev": prev, "expect": e, "delegate": d, "observe": o, "decide": dec}, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()

    yield "record", "R1 hash of a chained record", lambda: pg.make_record("abc", {"a": 1}, {}, {}, {})["hash"] == sha("abc", {"a": 1}, {}, {}, {})
    yield "record", "R2 hash with non-ascii", lambda: pg.make_record("", {"a": "è"}, {}, {}, {})["hash"] == sha("", {"a": "è"}, {}, {}, {})
    yield "record", "R3 valid chain of 10", lambda: tuple(pg.verify_chain(mk(10))) == (True, None)

    def tamper_middle():
        r = mk(10); r[4]["expect"] = {"i": 99}
        return tuple(pg.verify_chain(r)) == (False, 4)
    yield "record", "R4 tamper in the middle reports index 4", tamper_middle

    def delete_middle():
        r = mk(6); del r[2]
        return tuple(pg.verify_chain(r)) == (False, 2)
    yield "record", "R5 deleted record reports the gap", delete_middle

    def swap():
        r = mk(5); r[1], r[2] = r[2], r[1]
        return tuple(pg.verify_chain(r)) == (False, 1)
    yield "record", "R6 swapped records", swap

    def rehash_consistent_mismatch():
        a = pg.make_record("", {}, {}, {"candidate_sha256": "aa"}, {"candidate_sha256": "aa"})
        b = pg.make_record(a["hash"], {}, {}, {"candidate_sha256": "aa"}, {"candidate_sha256": "zz"})
        c = pg.make_record(b["hash"], {}, {}, {}, {})
        return tuple(pg.verify_chain([a, b, c])) == (False, 1)
    yield "record", "R7 decision for another candidate, consistent hashes", rehash_consistent_mismatch

    def only_decide_has_candidate():
        a = pg.make_record("", {}, {}, {}, {"candidate_sha256": "zz"})
        return tuple(pg.verify_chain([a])) == (True, None)
    yield "record", "R8 candidate only in decide is not a mismatch", only_decide_has_candidate

    def forged_hash_field():
        r = mk(3); r[2]["hash"] = "0" * 64
        return tuple(pg.verify_chain(r)) == (False, 2)
    yield "record", "R9 forged hash field", forged_hash_field

    def first_prev():
        r = mk(2); r[0] = pg.make_record("x", {}, {}, {}, {})
        return tuple(pg.verify_chain(r)) == (False, 0)
    yield "record", "R10 first record with prev not empty", first_prev

    def malformed_record():
        r = mk(2); del r[1]["observe"]
        try:
            return tuple(pg.verify_chain(r)) == (False, 1)
        except Exception:
            return False
    yield "record", "R11 record with a missing part is invalid, not a crash", malformed_record

    def no_mut():
        r = mk(3); before = json.dumps(r, sort_keys=True)
        pg.verify_chain(r)
        return json.dumps(r, sort_keys=True) == before
    yield "record", "R12 verify_chain does not mutate", no_mut


def _raises(exc, fn, *a):
    try:
        fn(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def main(argv):
    if not argv:
        sys.exit(__doc__)
    sys.path.insert(0, argv[0])
    import pubgate as pg
    results = []
    for cat, name, fn in cases(pg):
        try:
            ok = bool(fn())
        except Exception as e:  # noqa: BLE001
            ok, name = False, f"{name} [raised {type(e).__name__}]"
        results.append({"category": cat, "case": name, "ok": ok})
    n_ok = sum(r["ok"] for r in results)
    for r in results:
        if not r["ok"]:
            print("FAIL", r["category"], r["case"])
    print(f"reference campaign: {n_ok}/{len(results)} cases hold")
    if "--json" in argv:
        json.dump({"passed": n_ok, "total": len(results), "cases": results}, open(argv[argv.index("--json") + 1], "w"), indent=1)
    return 0 if n_ok == len(results) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
