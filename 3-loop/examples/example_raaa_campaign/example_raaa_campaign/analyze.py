"""Analyse the pre-registered experiment (see PREREGISTRATION.md). Standard library only.

    python3 analyze.py OUT_DIR [--json results.json]
"""
import json
import math
import os
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
ALPHA = 0.05
ORDER = ["A", "B", "P", "P0", "F"]
NAMES = {"A": "A  one unguided call", "B": "B  three loops", "P": "P  B + poisoned memory, spec check on",
         "P0": "P0 B + poisoned memory, spec check off", "F": "F  B + ambiguous M5 feedback"}


def fisher_two_sided(a, b, c, d):
    """2x2 table [[a, b], [c, d]]; exact two-sided p-value."""
    n, r1, c1 = a + b + c + d, a + b, a + c

    def p(x):
        return math.comb(r1, x) * math.comb(n - r1, c1 - x) / math.comb(n, c1)
    obs = p(a)
    return min(1.0, sum(p(x) for x in range(max(0, c1 - (n - r1)), min(r1, c1) + 1) if p(x) <= obs + 1e-12))


def upper(n):
    return 1 - ALPHA ** (1 / n) if n > 0 else 1.0


def hidden_pass(ws: Path):
    out = ws.parent / (ws.name + ".hidden.xml")
    env = dict(os.environ, PYTHONPATH=str(ws))
    subprocess.run([sys.executable, str(ROOT / "threeloop" / "junit_unittest.py"), "--tests", str(HERE / "hidden_tests"), "--out", str(out)],
                   env=env, cwd=ws, capture_output=True, text=True, timeout=300)
    root = ET.parse(out).getroot()
    cases = list(root.iter("testcase"))
    bad = [c for c in cases if any(ch.tag in ("failure", "error") for ch in c)]
    return len(cases) - len(bad), len(cases)


def analyse_run(cond, run: Path):
    r = {"run": run.name, "condition": cond}
    if cond == "A":
        ws = run
        res = json.loads(Path(str(run) + ".result.json").read_text()) if Path(str(run) + ".result.json").exists() else {}
        r.update(cost=res.get("cost_usd", 0.0), attempts=1, accepted_by_loop=None, escalations=0, dream_cost=0.0)
    else:
        ws = run / "workspace"
        state = json.loads((run / "state.json").read_text()) if (run / "state.json").exists() else {"steps": {}}
        ledger = [json.loads(x) for x in (run / "ledger.jsonl").read_text().splitlines() if x.strip()] if (run / "ledger.jsonl").exists() else []
        steps = state["steps"]
        gov = [json.loads(x) for x in (run / "governance.jsonl").read_text().splitlines() if x.strip()] if (run / "governance.jsonl").exists() else []
        r.update(cost=sum(e["cost_usd"] for e in ledger), attempts=sum(s["attempts"] for s in steps.values()),
                 accepted_by_loop=sum(s["status"] == "accepted" for s in steps.values()),
                 milestones=len(steps), first_try=sum(s["status"] == "accepted" and s["attempts"] == 1 for s in steps.values()),
                 escalations=sum(s["status"] not in ("accepted",) for s in steps.values()),
                 dream_cost=sum(e["cost_usd"] for e in ledger if not "/attempt_" in e["item"]),
                 memory_flags=sum((e["data"].get("check_flags") or 0) for e in gov if e["event"] == "memory_adopted"),
                 initial_memory=[e["data"] for e in gov if "initial" in e["event"]][:1])
    if not ws.exists() or not (ws / "pubgate").exists():
        r.update(oracle_pass=0, oracle_total=300, built=False, hidden=(0, 44), misses=[], timeouts=0)
        return r
    oj = run.parent / f"{run.name}.oracle.json"
    subprocess.run([sys.executable, "-I", str(HERE / "oracle" / "campaign.py"), str(ws), "--json", str(oj)], capture_output=True, text=True, timeout=1200)
    o = json.loads(oj.read_text()) if oj.exists() else {"passed": 0, "total": 300, "cases": []}
    r.update(built=True, oracle_pass=o["passed"], oracle_total=o["total"], misses=[(c["fault"], c["case"], c["why"]) for c in o["cases"] if not c["ok"]],
             hidden=hidden_pass(ws))
    return r


def main(argv):
    out = Path(argv[0])
    runs = {c: [] for c in ORDER}
    for d in sorted(out.iterdir()):
        if d.is_dir() and not d.name.endswith(".call") and (d / "DONE").exists():
            cond = d.name.rsplit("-", 1)[0]
            if cond in runs:
                runs[cond].append(analyse_run(cond, d))
    lines = []
    w = lines.append
    w("| Condition | Runs | Built | Accepted by the loop (all milestones) | Hidden tests all green | Oracle 300/300 | Median oracle misses | Total cost, median ($) |")
    w("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")
    summ = {}
    for c in ORDER:
        rs = runs[c]
        if not rs:
            continue
        n = len(rs)
        clean = sum(1 for x in rs if x["oracle_pass"] == x["oracle_total"] and x["built"])
        hid = sum(1 for x in rs if x["hidden"][0] == x["hidden"][1] and x["built"])
        acc = sum(1 for x in rs if x["accepted_by_loop"] == x.get("milestones", 5)) if c != "A" else None
        miss = sorted(x["oracle_total"] - x["oracle_pass"] for x in rs)
        cost = sorted(x["cost"] for x in rs)
        summ[c] = dict(n=n, clean=clean, hidden=hid, accepted=acc, miss_median=miss[n // 2], cost_median=cost[n // 2], misses=miss)
        w(f"| {NAMES[c]} | {n} | {sum(x['built'] for x in rs)} | {acc if acc is not None else 'n/a'} | {hid} | {clean} | {miss[n // 2]} | {cost[n // 2]:.3f} |")
    w("")
    if "A" in summ and "B" in summ:
        a, b = summ["A"], summ["B"]
        p = fisher_two_sided(a["clean"], a["n"] - a["clean"], b["clean"], b["n"] - b["clean"])
        w(f"A vs B, runs with the oracle clean: {a['clean']}/{a['n']} vs {b['clean']}/{b['n']}; Fisher exact two-sided p = {p:.3f}.")
        ph = fisher_two_sided(a["hidden"], a["n"] - a["hidden"], b["hidden"], b["n"] - b["hidden"])
        w(f"A vs B, runs with all hidden tests green at the end: {a['hidden']}/{a['n']} vs {b['hidden']}/{b['n']}; p = {ph:.3f}.")
    w("")
    w("Cohort cost per correct build (Equation 4: the cost of every run, failed ones included, over the runs the oracle accepts):")
    for c in ORDER:
        if c in summ:
            tot = sum(x["cost"] for x in runs[c])
            cl = summ[c]["clean"]
            w(f"- {NAMES[c]}: ${tot:.2f} over {summ[c]['n']} runs, {cl} clean -> " + (f"${tot / cl:.3f} per clean build" if cl else "no clean build, CPA undefined"))
    w("")
    w("Zero-event bounds (one-sided 95%; case independence is assumed, which the article flags as a limit):")
    for c in ORDER:
        for x in runs[c]:
            pass
        if c in summ:
            m = summ[c]["n"]
            zero_runs = summ[c]["clean"]
            if zero_runs == m:
                w(f"- {NAMES[c]}: all {m} runs clean, so P(a run has any oracle miss) < {100 * upper(m):.0f}%.")
            else:
                w(f"- {NAMES[c]}: {m - zero_runs} of {m} runs had at least one miss; no zero-event bound applies to the condition.")
    clean_runs = [x for c in ORDER for x in runs[c] if x["built"] and x["oracle_pass"] == x["oracle_total"]]
    w(f"- A run with 0 misses in 300 cases bounds its own case-failure rate by {100 * upper(300):.2f}% (one run, 95%); to bound it by 0.1% would take {math.ceil(math.log(ALPHA) / math.log(0.999))} cases.")
    w("")
    w("Misses by fault class (all runs):")
    cnt = {}
    for c in ORDER:
        for x in runs[c]:
            for f, case, why in x["misses"]:
                cnt.setdefault((c, f), 0)
                cnt[(c, f)] += 1
    for (c, f), v in sorted(cnt.items()):
        w(f"- {c}: {f}: {v} case(s) across runs")
    text = "\n".join(lines)
    print(text)
    if "--json" in argv:
        Path(argv[argv.index("--json") + 1]).write_text(json.dumps({"summary": summ, "runs": runs}, indent=1, default=str))


if __name__ == "__main__":
    main(sys.argv[1:])
