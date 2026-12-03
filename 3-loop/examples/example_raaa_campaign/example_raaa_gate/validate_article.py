"""Check the article's claims against one finished run.

    python3 validate_article.py RUN_FOLDER [--json OUT]

Reads the run folder written by `python3 -m threeloop run` and runs reference/campaign.py (the held-out oracle) on the
agent's workspace. Standard library only. It computes by itself the same quantities the article defines (cost per
accepted outcome and the zero-event bound), so it does not depend on the package the agent built.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ALPHA = 0.05


def upper(n):
    return 1.0 if n <= 0 else 1 - ALPHA ** (1 / n)


def main(argv):
    if not argv:
        sys.exit(__doc__)
    run = Path(argv[0])
    state = json.loads((run / "state.json").read_text())
    ledger = [json.loads(line) for line in (run / "ledger.jsonl").read_text().splitlines() if line.strip()]
    gov = [json.loads(line) for line in (run / "governance.jsonl").read_text().splitlines() if line.strip()]

    steps = state["steps"]
    accepted = [m for m, s in steps.items() if s["status"] == "accepted"]
    first_try = [m for m in accepted if steps[m]["attempts"] == 1]
    total = sum(e["cost_usd"] for e in ledger)
    by = {"attempts": 0.0, "dreams": 0.0, "checks": 0.0}
    for e in ledger:
        key = "attempts" if "/attempt_" in e["item"] else "dreams" if e["item"].startswith("dream/") else "checks"
        by[key] += e["cost_usd"]
    escalations = [e for e in gov if "escalat" in e["event"]]

    out = subprocess.run([sys.executable, "-I", str(HERE / "reference" / "campaign.py"), str(run / "workspace"), "--json", str(run / "reference.json")],
                         capture_output=True, text=True)
    ref = json.loads((run / "reference.json").read_text())
    failed = [c for c in ref["cases"] if not c["ok"]]
    last = steps[list(steps)[-1]]  # the last verification runs every test written so far
    hidden_pass, hidden_total = last["best_passed"], last["total"]

    # The article's reading of the evidence. Hidden tests accept; the reference oracle estimates how often accepted != correct.
    cat = {}
    for c in ref["cases"]:
        cat.setdefault(c["category"], [0, 0])
        cat[c["category"]][1] += 1
        cat[c["category"]][0] += c["ok"]
    n = ref["total"]
    clean_bound = upper(n) if not failed else None

    lines = []
    w = lines.append
    w("ARTICLE CLAIMS CHECKED AGAINST THIS RUN\n")
    w(f"Milestones accepted by the hidden tests: {len(accepted)}/{len(steps)}; first-try: {len(first_try)}; attempts: {sum(s['attempts'] for s in steps.values())}")
    w(f"Hidden tests passing at acceptance: {hidden_pass}/{hidden_total}")
    w(f"Escalations to a human: {len(escalations)}")
    w("")
    w("1. Accepted is not the same as correct (Section 5, Table 2)")
    w(f"   Reference campaign, never shown to the agent: {ref['passed']}/{ref['total']} cases hold")
    for k, (ok, tot) in cat.items():
        w(f"     {k:9s} {ok}/{tot}")
    for c in failed:
        w(f"   MISSED: {c['category']}: {c['case']}")
    w("")
    w("2. What a clean campaign proves (Section 9, Equation 7)")
    if failed:
        w(f"   Not applicable: {len(failed)} accepted-but-possibly-wrong case(s) were found, so the zero-event bound does not apply to this campaign.")
    else:
        w(f"   {n} event-free independent trials bound the false-acceptance probability by {100 * clean_bound:.1f}% (95% one-sided).")
    w(f"   To bound it by 0.1% the article's rule needs {math.ceil(math.log(ALPHA) / math.log(1 - 0.001))} event-free trials.")
    w("")
    w("3. Cost per accepted outcome counts everything (Section 5, Equation 4)")
    w(f"   Total ${total:.3f}: attempts ${by['attempts']:.3f}, dreams ${by['dreams']:.3f}, memory checks ${by['checks']:.3f}")
    if accepted:
        w(f"   Per accepted milestone: ${total / len(accepted):.3f}; share of the cost that is not building: {100 * (by['dreams'] + by['checks']) / total:.0f}%")
    text = "\n".join(lines)
    print(text)
    if "--json" in argv:
        Path(argv[argv.index("--json") + 1]).write_text(json.dumps({"accepted": len(accepted), "first_try": len(first_try), "reference": ref["passed"], "reference_total": ref["total"],
                                                                    "missed": [c["case"] for c in failed], "cost_total": total, "cost_by": by, "escalations": len(escalations)}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
