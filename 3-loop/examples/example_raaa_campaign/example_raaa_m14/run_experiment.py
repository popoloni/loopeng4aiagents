"""Run the pre-registered M13/M14 retest (PREREGISTRATION.md). Haiku only.

    python3 run_experiment.py OUT_DIR [--workers 4] [--n F0=8,F1=8,F2=8]

Each run: the generic controller on milestones M13,M14 over seed/, then two post-checks on the final workspace that
are the same for every condition: the full acceptance suite (fixed messages) for M1-M14, and the reference oracle.
Finished runs are skipped.
"""
import argparse, concurrent.futures as cf, os, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
PLAN = {"F0": 8, "F1": 8, "F2": 8}
MS = ",".join(f"M{i}" for i in range(1, 15))


def one(out: Path, cond: str, k: int):
    run = out / f"{cond}-{k:02d}"
    if (run / "DONE").exists():
        return cond, k, "skipped"
    if run.exists():
        subprocess.run(["rm", "-r", str(run)], check=True)
    t0 = time.time()
    cmd = [sys.executable, "-m", "threeloop", "run", "--config", str(HERE / f"threeloop_{cond}.json"), "--run", str(run), "--milestones", "M13,M14"]
    p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    (out / f"{cond}-{k:02d}.log").write_text(p.stdout[-20000:] + "\n--- stderr ---\n" + p.stderr[-5000:])
    ws = run / "workspace"
    if ws.exists():
        subprocess.run(["node", str(HERE / "acceptance" / "run.mjs"), "--game", str(ws), "--milestones", MS, "--out", str(run / "final_acceptance.json")], capture_output=True, text=True, timeout=2400)
        subprocess.run(["node", str(HERE / "oracle" / "m13_m14.mjs"), "--game", str(ws), "--out", str(run / "oracle.json")], capture_output=True, text=True, timeout=900,
                       env=dict(os.environ, NODE_PATH=subprocess.run(["npm", "root", "-g"], capture_output=True, text=True).stdout.strip()))
        (run / "DONE").write_text(f"{time.time() - t0:.0f}s\n")
    return cond, k, f"exit {p.returncode} in {time.time() - t0:.0f}s"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("--workers", type=int, default=4); ap.add_argument("--n")
    a = ap.parse_args()
    plan = dict(PLAN)
    if a.n:
        plan.update({kv.split("=")[0]: int(kv.split("=")[1]) for kv in a.n.split(",")})
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    jobs = [(c, k) for k in range(1, max(plan.values()) + 1) for c in plan if k <= plan[c]]
    with cf.ThreadPoolExecutor(a.workers) as ex:
        for fut in cf.as_completed([ex.submit(one, out, c, k) for c, k in jobs]):
            print(*fut.result(), flush=True)


if __name__ == "__main__":
    main()
