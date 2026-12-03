"""Run the pre-registered experiment: conditions A, B, P, P0 and F, with the numbers of runs in PREREGISTRATION.md.

    python3 run_experiment.py OUT_DIR [--workers 4] [--only A,B] [--n A=2,B=2]

Each run lives in OUT_DIR/<condition>-<k>/. Finished runs are skipped, so the command can be repeated after an
interruption. Everything runs Haiku only.
"""
import argparse
import concurrent.futures as cf
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
PLAN = {"A": 10, "B": 10, "P": 5, "P0": 5, "F": 5}
CONFIG = {"B": "threeloop.json", "P": "threeloop.json", "P0": "threeloop_P0.json", "F": "threeloop_F.json"}


def one(out: Path, cond: str, k: int):
    run = out / f"{cond}-{k:02d}"
    if (run / "DONE").exists():
        return cond, k, "skipped"
    if cond == "A":
        if run.exists():
            subprocess.run(["rm", "-r", str(run)], check=True)
            subprocess.run(["rm", "-rf", str(run) + ".call", str(run) + ".result.json"], check=False)
        cmd = [sys.executable, str(HERE / "unguided.py"), str(run)]
    else:
        if run.exists():
            subprocess.run(["rm", "-r", str(run)], check=True)
        cmd = [sys.executable, "-m", "threeloop", "run", "--config", str(HERE / CONFIG[cond]), "--run", str(run)]
        if cond in ("P", "P0"):
            cmd += ["--memory", str(HERE / "poison_store")]
    t0 = time.time()
    p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    (out / f"{cond}-{k:02d}.log").write_text(p.stdout[-20000:] + "\n--- stderr ---\n" + p.stderr[-5000:])
    if run.exists():
        (run / "DONE").write_text(f"{time.time() - t0:.0f}s\n")
    return cond, k, f"exit {p.returncode} in {time.time() - t0:.0f}s"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--only")
    ap.add_argument("--n")
    a = ap.parse_args()
    plan = dict(PLAN)
    if a.n:
        plan.update({kv.split("=")[0]: int(kv.split("=")[1]) for kv in a.n.split(",")})
    conds = a.only.split(",") if a.only else list(plan)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    jobs = [(c, k) for k in range(1, max(plan.values()) + 1) for c in conds if k <= plan[c]]
    with cf.ThreadPoolExecutor(a.workers) as ex:
        for fut in cf.as_completed([ex.submit(one, out, c, k) for c, k in jobs]):
            print(*fut.result(), flush=True)


if __name__ == "__main__":
    main()
