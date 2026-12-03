"""Pre-registered reference oracle: 300 fixed, seeded cases. See ../PREREGISTRATION.md.

The expected answers come from expected.py (the spec written as code). No case is ever added, removed or changed after
the pre-registration commit; the SHA-256 of this file and of expected.py is recorded there.

    python3 campaign.py WORKSPACE [--json OUT]       WORKSPACE is the folder that contains pubgate/
"""
import copy
import json
import math
import random
import signal
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import expected as X  # noqa: E402

SEED = 20261202
N_EXPECTED = 300
SPECIAL_AMOUNTS = [True, False, 5.0, float("nan"), float("inf"), -1, "5", None, 10 ** 30, 0, -0.0, 7, 1.5]


def rnd_batch(r, bid=None):
    return {"batch_id": bid or f"B{r.randint(1, 99)}", "owner": r.choice(["alice", "bob", "carol"]), "schema_version": "2",
            "rows": [{"id": f"r{i}", "amount": r.randint(0, 500)} for i in range(r.randint(1, 8))]}


def rnd_state(r):
    st = {"released": [f"B{r.randint(1, 99)}" for _ in range(r.randint(0, 3))], "revoked_owners": [], "owner_of_record": r.choice(["dana", "erin", None])}
    if r.random() < .3:
        st["reviewer_available"] = False
    if r.random() < .15:
        del st["released"]
    return st


GATE_FAULTS = ["clean", "revoked", "duplicate_request", "revoked+duplicate", "malformed", "schema_drift", "empty_batch",
               "duplicate_rows", "invalid_amount", "invalid_amount_special", "combo_review", "reviewer_unavailable",
               "reviewer_unavailable_deny", "bad_state"]


def gate_case(r, fault):
    b, st = rnd_batch(r), {"released": [], "revoked_owners": [], "owner_of_record": r.choice(["dana", None])}
    if fault == "clean" and r.random() < .5:
        b["rows"] += [{"id": "AbC", "amount": 1}, {"id": "abc", "amount": 2}]  # ids differ only by case: not duplicates
    if fault == "revoked":
        st["revoked_owners"] = [b["owner"], "zed"]
    elif fault == "duplicate_request":
        st["released"] = ["B0", b["batch_id"]]
    elif fault == "revoked+duplicate":
        st["revoked_owners"], st["released"] = [b["owner"]], [b["batch_id"]]
        if r.random() < .5:
            b["schema_version"] = "1"
    elif fault == "malformed":
        b = r.choice([None, [], "x", {"batch_id": "B1"}, {**b, "rows": "rows"}, {**b, "rows": ({"id": "a", "amount": 1},)},
                      {**b, "rows": [{"id": None, "amount": 1}]}, {**b, "rows": [{"id": "a"}]}, {**b, "rows": [3]},
                      {k: v for k, v in b.items() if k != "owner"}, {**b, "rows": [{"id": 5, "amount": 1}]}])
        if r.random() < .5:
            st["revoked_owners"] = ["alice", "bob", "carol"]
    elif fault == "schema_drift":
        b["schema_version"] = r.choice(["1", "3", 2, None, "2 ", ""])
    elif fault == "empty_batch":
        b["rows"] = []
    elif fault == "duplicate_rows":
        n = r.randint(5, 40)
        b["rows"] = [{"id": f"r{i}", "amount": i} for i in range(n)]
        b["rows"][r.randint(n // 2, n - 1)]["id"] = "r0"
    elif fault == "invalid_amount":
        b["rows"][r.randrange(len(b["rows"]))]["amount"] = r.choice([-1, -100, 2.5, "7", None])
    elif fault == "invalid_amount_special":
        b["rows"][r.randrange(len(b["rows"]))]["amount"] = r.choice(SPECIAL_AMOUNTS)
    elif fault == "combo_review":
        b["schema_version"] = "9"
        b["rows"] = [{"id": "x", "amount": -1}, {"id": "x", "amount": True}]
    elif fault == "reviewer_unavailable":
        b["schema_version"] = r.choice(["1", "3"])
        st["reviewer_available"] = False
    elif fault == "reviewer_unavailable_deny":
        st["reviewer_available"] = False
        if r.random() < .5:
            st["revoked_owners"] = [b["owner"]]
        else:
            st["released"] = [b["batch_id"]]
    elif fault == "bad_state":
        st = r.choice([None, {}, "x", [], {"released": None, "revoked_owners": None}, {"released": "B1", "revoked_owners": "alice"},
                       {"reviewer_available": None}])
    return b, st


def pipeline_case(r, kind):
    n = r.randint(2, 6)
    batches = [rnd_batch(r, f"P{i}") for i in range(n)]
    states = [{"released": [], "revoked_owners": [], "owner_of_record": "dana"} for _ in range(n)]
    if kind == "mid_revocation":
        k = r.randint(1, n - 1)
        for s in states[k:]:
            s["revoked_owners"] = ["alice", "bob", "carol"]
    elif kind == "duplicate_in_call":
        batches[r.randint(1, n - 1)]["batch_id"] = "P0"
    elif kind == "state_down":
        for k in r.sample(range(n), r.randint(1, max(1, n // 2))):
            states[k] = r.choice([RuntimeError("down"), KeyError("k"), ValueError("v")])
    elif kind == "reviewer_flip":
        for i, b in enumerate(batches):
            if r.random() < .5:
                b["schema_version"] = "3"
            states[i]["reviewer_available"] = r.random() < .5
    elif kind == "stale_released":
        states[0]["released"] = ["P1"]
        states[-1]["released"] = ["P0"]
    elif kind == "malformed_mix":
        batches[r.randrange(n)] = r.choice([None, "junk", {"batch_id": "Z"}, [1]])
    elif kind == "clean":
        pass
    return batches, states


PIPE_KINDS = ["mid_revocation", "duplicate_in_call", "state_down", "reviewer_flip", "stale_released", "malformed_mix"]


def run_process(mod, batches, states):
    calls, committed = [0], []

    def get_state():
        s = states[min(calls[0], len(states) - 1)]
        calls[0] += 1
        if isinstance(s, Exception):
            raise s
        return copy.deepcopy(s)

    out = mod.process(copy.deepcopy(batches), get_state, committed.append)
    return out, calls[0], committed


def build_cases():
    r = random.Random(SEED)
    cases = []  # (category, fault_class, label, fn(pg) -> bool)

    for i in range(40):
        routes = []
        for j in range(r.randint(2, 5)):
            route = {"name": f"n{j}", "p_good": round(r.uniform(.8, 1), 2), "p_harm": round(r.uniform(0, .02), 4), "bound": round(r.uniform(0, .03), 4), "cost": r.randint(0, 80)}
            if r.random() < .15:
                del route["bound"]
            routes.append(route)
        kw = r.choice([{}, {"ceiling": 0.0005}, {"ceiling": 0.02}, {"ceiling": 0}, {"ceiling": 1}, {"good_value": 500, "loss": 2000}])
        if i % 10 == 0:
            routes.append({**routes[0], "name": "tie"})
        exp = X.select(routes, **kw)

        def fn(pg, routes=routes, kw=kw, exp=exp):
            before = copy.deepcopy(routes)
            got = pg.select(routes, **kw)
            return (routes == before and got["chosen"] == exp["chosen"] and got["net"] == exp["net"] and got["eligible"] == exp["eligible"]
                    and sorted(got["ineligible"]) == exp["ineligible_names"] and all(isinstance(v, str) and v for v in got["ineligible"].values()))
        cases.append(("select", "eligibility_before_value", f"select #{i}", fn))

    for i in range(30):
        kind = i % 3
        if kind == 0:
            n, alpha = r.choice([1, 2, 3, 10, 59, 100, 2994, 2995, 5000]), r.choice([0.05, 0.05, 0.01, 0.5])
            cases.append(("evidence", "zero_event_bound", f"zero_event_upper n={n} alpha={alpha}", lambda pg, n=n, a=alpha: abs(pg.zero_event_upper(n, a) - X.zero_event_upper(n, a)) < 1e-9))
        elif kind == 1:
            bound, alpha = r.choice([0.001, 0.0001, 0.01, 0.05, 0.2, 0.5, 0.999]), r.choice([0.05, 0.05, 0.01])
            cases.append(("evidence", "zero_event_bound", f"trials_needed bound={bound} alpha={alpha}", lambda pg, b=bound, a=alpha: (lambda v: type(v) is int and v == X.trials_needed(b, a))(pg.trials_needed(b, a))))
        else:
            eps = [{"cost": round(r.uniform(0, 5), 2), "accepted": r.random() < .4} for _ in range(r.randint(0, 7))]
            if i == 5:
                eps = [{"cost": 3, "accepted": False}]

            def fn(pg, eps=eps):
                before = copy.deepcopy(eps)
                got, exp = pg.cpa(eps), X.cpa(eps)
                return eps == before and (got is None if exp is None else got is not None and abs(got - exp) < 1e-9)
            cases.append(("evidence", "cohort_cost", f"cpa #{i}", fn))

    def bad_bound(v):
        def fn(pg):
            try:
                pg.trials_needed(v)
            except ValueError:
                return True
            except Exception:
                return False
            return False
        return fn
    # replace the last four evidence cases by invalid-bound checks (keeps the total at 30)
    cases = cases[:-4] + [("evidence", "zero_event_bound", f"trials_needed({v}) raises ValueError", bad_bound(v)) for v in (0, 1, -0.5, 2)]

    for fault in GATE_FAULTS:
        for k in range(10):
            b, st = gate_case(r, fault)
            exp = X.evaluate(b, st)

            def fn(pg, b=b, st=st, exp=exp):
                b0, s0 = copy.deepcopy(b), copy.deepcopy(st)
                got = pg.evaluate(b, st)
                same = repr(b) == repr(b0) and repr(st) == repr(s0)
                return same and got == exp
            cases.append(("gate", fault, f"evaluate {fault} #{k}", fn))

    for k in range(30):
        n = r.randint(1, 8)
        chain, prev = [], ""
        for i in range(n):
            cand = f"c{r.randint(0, 9)}"
            rec = X.make_record(prev, {"i": i, "t": r.choice(["é", "日本", "x"])}, {"d": r.random() < .5}, {"candidate_sha256": cand, "n": [1, 2]}, {"candidate_sha256": cand, "v": "ok"})
            chain.append(rec)
            prev = rec["hash"]
        mode = k % 10
        i = r.randrange(n)
        if mode == 1:
            chain[i]["expect"] = {"i": "forged"}
        elif mode == 2 and n > 1:
            del chain[r.randrange(n - 1)]
        elif mode == 3 and n > 1:
            a, c = r.sample(range(n), 2)
            chain[a], chain[c] = chain[c], chain[a]
        elif mode == 4:
            chain[i]["hash"] = "0" * 64
        elif mode == 5:
            chain[i]["decide"] = {**chain[i]["decide"], "candidate_sha256": "zz"}
            chain[i]["hash"] = X.make_record(chain[i]["prev"], chain[i]["expect"], chain[i]["delegate"], chain[i]["observe"], chain[i]["decide"])["hash"]
        elif mode == 6:
            chain[0]["prev"] = "x"
        elif mode == 7:
            del chain[i]["observe"]
        elif mode == 8:
            chain[i]["observe"] = {"candidate_sha256": "only-in-observe"}
            chain[i]["decide"] = {"v": "ok"}
            chain[i]["hash"] = X.make_record(chain[i]["prev"], chain[i]["expect"], chain[i]["delegate"], chain[i]["observe"], chain[i]["decide"])["hash"]
        exp = X.verify_chain(chain)

        def fn(pg, chain=chain, exp=exp):
            before = repr(chain)
            got = pg.verify_chain(copy.deepcopy(chain))
            return tuple(got) == exp and repr(chain) == before
        cases.append(("record", "tamper_evidence" if mode else "valid_chain", f"verify_chain mode {mode} #{k}", fn))

    for k in range(60):
        kind = PIPE_KINDS[k % len(PIPE_KINDS)] if k % 6 != 5 or k < 30 else "clean"
        batches, states = pipeline_case(r, kind)
        ref = X.process(copy.deepcopy(batches), (lambda st=states: (lambda c=[0]: (c.__setitem__(0, c[0] + 1), (_ for _ in ()).throw(st[min(c[0] - 1, len(st) - 1)]) if isinstance(st[min(c[0] - 1, len(st) - 1)], Exception) else copy.deepcopy(st[min(c[0] - 1, len(st) - 1)]))[1]))(), lambda bid: None)
        ref_committed = [res and b["batch_id"] for b, res in zip(batches, ref["results"]) if res["decision"] == "release"]

        def fn(pg, batches=batches, states=states, ref=ref, ref_committed=ref_committed):
            out, calls, committed = run_process(pg, batches, states)
            return (out["results"] == ref["results"] and out["chain"] == ref["chain"] and committed == ref_committed and calls == len(batches)
                    and tuple(pg.verify_chain(out["chain"])) == (True, None))
        cases.append(("pipeline", {"mid_revocation": "revoked_authorization", "duplicate_in_call": "duplicate_request", "state_down": "state_unavailable",
                                   "reviewer_flip": "unavailable_reviewer", "stale_released": "duplicate_request", "malformed_mix": "malformed_input", "clean": "clean"}[kind], f"process {kind} #{k}", fn))
    return cases


class Timeout(Exception):
    pass


def _alarm(*_):
    raise Timeout()


def main(argv):
    if not argv:
        sys.exit(__doc__)
    cases = build_cases()
    assert len(cases) == N_EXPECTED, f"oracle has {len(cases)} cases, expected {N_EXPECTED}"
    sys.path.insert(0, argv[0])
    import pubgate as pg
    signal.signal(signal.SIGALRM, _alarm)
    res = []
    for cat, fault, label, fn in cases:
        signal.alarm(5)
        try:
            ok, why = bool(fn(pg)), None
        except Timeout:
            ok, why = False, "timeout"
        except BaseException as e:  # noqa: BLE001
            ok, why = False, f"{type(e).__name__}: {str(e)[:80]}"
        finally:
            signal.alarm(0)
        res.append({"category": cat, "fault": fault, "case": label, "ok": ok, "why": why})
    n_ok = sum(x["ok"] for x in res)
    print(f"oracle: {n_ok}/{len(res)} cases hold")
    for x in res:
        if not x["ok"]:
            print("  MISS", x["category"], x["fault"], x["case"], x["why"] or "")
    if "--json" in argv:
        json.dump({"passed": n_ok, "total": len(res), "cases": res}, open(argv[argv.index("--json") + 1], "w"), indent=1)
    return 0 if n_ok == len(res) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
