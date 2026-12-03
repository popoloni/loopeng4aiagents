"""Analyse the M13/M14 retest (see PREREGISTRATION.md). Standard library only.   python3 analyze.py OUT_DIR"""
import json, math, sys
from pathlib import Path

NAMES = {"F0": "F0 fixed loop, original message", "F1": "F1 adaptive loop, original message", "F2": "F2 adaptive loop, decision-relevant message"}


def fisher(a, b, c, d):
    n, r1, c1 = a + b + c + d, a + b, a + c
    p = lambda x: math.comb(r1, x) * math.comb(n - r1, c1 - x) / math.comb(n, c1)
    o = p(a)
    return min(1.0, sum(p(x) for x in range(max(0, c1 - (n - r1)), min(r1, c1) + 1) if p(x) <= o + 1e-12))


def load(run: Path):
    st = json.loads((run / "state.json").read_text()) if (run / "state.json").exists() else {"steps": {}}
    led = [json.loads(x) for x in (run / "ledger.jsonl").read_text().splitlines() if x.strip()] if (run / "ledger.jsonl").exists() else []
    fa = json.loads((run / "final_acceptance.json").read_text()) if (run / "final_acceptance.json").exists() else None
    orc = json.loads((run / "oracle.json").read_text()) if (run / "oracle.json").exists() else None
    steps = st["steps"]
    r = {"run": run.name, "cost": sum(e["cost_usd"] for e in led),
         "attempts": {k: v["attempts"] for k, v in steps.items()},
         "status": {k: v["status"] for k, v in steps.items()}}
    r["escalated"] = any(v["status"] != "accepted" for v in steps.values()) or len(steps) < 2
    r["first_try"] = all(v["status"] == "accepted" and v["attempts"] == 1 for v in steps.values()) and len(steps) == 2
    if fa:
        res = fa["results"]; r["acc_pass"] = sum(x["pass"] for x in res); r["acc_total"] = len(res)
        r["acc_fail_ids"] = [x["id"] for x in res if not x["pass"]]
    if orc:
        r["oracle_pass"], r["oracle_total"] = orc["passed"], orc["total"]
        r["oracle_miss"] = [c["case"] for c in orc["cases"] if not c["ok"]][:6]
    r["clean"] = bool(fa and orc and r["acc_pass"] == r["acc_total"] and r["oracle_pass"] == r["oracle_total"] and not r["escalated"])
    r["clean_ignoring_escalation"] = bool(fa and orc and r["acc_pass"] == r["acc_total"] and r["oracle_pass"] == r["oracle_total"])
    return r


def main():
    out = Path(sys.argv[1]); rows = {c: [] for c in NAMES}
    for c in NAMES:
        for run in sorted(out.glob(f"{c}-[0-9][0-9]")):
            if (run / "DONE").exists():
                rows[c].append(load(run))
    print("condition                                   n  clean  clean*  first-try  escalated  M14 attempts(mean)  cost(total)  oracle miss runs")
    for c, rs in rows.items():
        n = len(rs)
        if not n:
            continue
        m14 = [r["attempts"].get("M14", 0) for r in rs]
        print(f"{NAMES[c]:43s} {n:2d} {sum(r['clean'] for r in rs):5d} {sum(r['clean_ignoring_escalation'] for r in rs):6d} {sum(r['first_try'] for r in rs):9d} {sum(r['escalated'] for r in rs):10d}  {sum(m14)/n:18.2f}  {sum(r['cost'] for r in rs):10.2f}  {sum(r.get('oracle_pass', 0) != r.get('oracle_total', -1) for r in rs)}")
    for a, b in (("F1", "F2"), ("F0", "F2"), ("F0", "F1")):
        x, y = rows[a], rows[b]
        if x and y:
            ca, cb = sum(r["clean"] for r in x), sum(r["clean"] for r in y)
            print(f"clean {a} {ca}/{len(x)} vs {b} {cb}/{len(y)}: Fisher two-sided p = {fisher(ca, len(x)-ca, cb, len(y)-cb):.3f}")
    for c, rs in rows.items():
        for r in rs:
            print(c, r["run"], "attempts", r["attempts"], r["status"], "acc", r.get("acc_pass"), "/", r.get("acc_total"), r.get("acc_fail_ids", []), "oracle", r.get("oracle_pass"), "/", r.get("oracle_total"), r.get("oracle_miss", []), f"${r['cost']:.2f}")
    json.dump(rows, open(out / "results.json", "w"), indent=1)


if __name__ == "__main__":
    main()
