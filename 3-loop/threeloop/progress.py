"""L2 progress control: one governed episode per milestone, and the run that owns state, budget and logs."""
from __future__ import annotations

import json
import os
import shutil
import time
from collections import Counter
from pathlib import Path

from . import prompts, spec, verify
from .util import Audit, append_jsonl, digest, read_json, restore, snapshot, write_json


class Run:
    """A run folder: workspace/, episodes/, memory/, dreams/, governance.jsonl, ledger.jsonl, state.json."""

    def __init__(self, run_dir: Path, cfg, executor):
        self.dir, self.cfg, self.executor = Path(run_dir).resolve(), cfg, executor
        self.dir.mkdir(parents=True, exist_ok=True)
        self.gov = Audit(self.dir / "governance.jsonl")
        self.ledger = self.dir / "ledger.jsonl"
        self.state_path = self.dir / "state.json"
        self.ws = self.dir / "workspace"
        frozen = cfg.frozen()
        if self.state_path.exists():
            self.state = read_json(self.state_path)
            if self.state["frozen"] != frozen:
                changed = [k for k in frozen if frozen[k] != self.state["frozen"].get(k)]
                raise SystemExit(f"Refusing to resume: {', '.join(changed)} changed since the run started.")
        else:
            self.state = {"frozen": frozen, "steps": {}, "memory": {"store": None, "log": []}}
            self.ws.mkdir(parents=True, exist_ok=True)
            if cfg.seed:
                restore(cfg.seed, self.ws, cfg.ignore)
            self.gov.append("run_started", frozen=frozen, executor=executor.name, project=cfg["project"],
                            seed=str(cfg.seed) if cfg.seed else None)
            self.save()
        self._install_spec()

    # ---------------------------------------------------------------- bookkeeping
    def save(self) -> None:
        write_json(self.state_path, self.state)

    def spent(self) -> float:
        if not self.ledger.exists():
            return 0.0
        return sum(json.loads(l)["cost_usd"] for l in self.ledger.read_text(encoding="utf-8").splitlines() if l.strip())

    def charge(self, what: str, attempt: int, cost: float, known: bool = True) -> None:
        append_jsonl(self.ledger, {"item": what, "attempt": attempt, "cost_usd": cost, "cost_known": known,
                                   "time": time.strftime("%Y-%m-%dT%H:%M:%S")})

    def _install_spec(self) -> None:
        """The spec is copied into the workspace for the agent to read; the controller owns it."""
        for f in self.cfg.spec_files:
            shutil.copy2(f, self.ws / ("SPEC.md" if f == self.cfg.spec else f.name))

    def _spec_bytes(self) -> dict:
        names = ["SPEC.md"] + [f.name for f in self.cfg.spec_files[1:]]
        return {n: (self.ws / n).read_bytes() if (self.ws / n).exists() else None for n in names}

    def check_integrity(self) -> None:
        if self.cfg.frozen() != self.state["frozen"]:
            raise SystemExit("Integrity violation: the spec, the hidden tests or the configuration changed during the run.")

    def memory_text(self, store: str | None) -> tuple[str, str] | None:
        if not store:
            return None
        d = self.dir / "memory" / store
        text = "\n\n".join(f"## {f.relative_to(d)}\n{f.read_text(encoding='utf-8').strip()}" for f in sorted(d.rglob("*.md")))
        return (store, text) if text.strip() else None

    # ---------------------------------------------------------------- one L2 episode
    def episode(self, ms, scope: list[str], store: str | None) -> dict:
        key = ms.id
        if key in self.state["steps"]:
            return self.state["steps"][key]
        cfg, pc, budget = self.cfg, self.cfg["progress"], self.cfg["budget"]
        cap = cfg["agent"]["per_call_budget_usd"]
        memory = self.memory_text(store)
        ep = self.dir / "episodes" / key
        if ep.exists():  # interrupted earlier: roll back to the episode's start state and start over
            restore(ep / "start", self.ws, cfg.ignore)
            ep.rename(ep.with_name(f"{key}.aborted-{int(time.time())}"))
        ep.mkdir(parents=True)
        snapshot(self.ws, ep / "start", cfg.ignore)
        trace = Audit(ep / "trace.jsonl")
        trace.append("episode_started", milestone=key, scope=scope, memory_store=store,
                     memory_sha=digest(memory[1]) if memory else None)
        best, best_snap, best_failing, total = -1, ep / "start", [], 0
        prev_fp, repeated, plateau, strategy, switches = None, 0, 0, "build", 0
        feedback, history, focus = [], [], []
        status, reason, attempts = "escalated", "attempt_budget_exhausted", 0
        for n in range(1, budget["max_attempts_per_milestone"] + 1):
            if budget["total_usd"] - self.spent() < cap:
                reason = "run_budget_exhausted"
                trace.append("budget_stop", spent=round(self.spent(), 4))
                break
            attempts = n
            att = ep / f"attempt_{n:02}"
            att.mkdir()
            trace.append("attempt_reserved", attempt=n, strategy=strategy, reserved_usd=cap)
            prompt = prompts.build(cfg, ms, scope, strategy, feedback, total, focus, memory)
            (att / "prompt.md").write_text(prompt, encoding="utf-8")
            spec_before = self._spec_bytes()
            ex = self.executor.run(prompt, self.ws, att)
            self.charge(f"{key}/attempt_{n:02}", n, ex["cost_usd"], ex["cost_known"])
            write_json(att / "executor.json", ex)
            trace.append("executor_finished", attempt=n, **{k: ex.get(k) for k in
                         ("ok", "cost_usd", "cost_known", "turns", "duration_s", "model", "stop", "permission_denials")})
            if ex.get("boundary_flags"):
                trace.append("boundary_flags", attempt=n, flags=ex["boundary_flags"])
            if self._spec_bytes() != spec_before:
                self._install_spec()
                trace.append("spec_tampering_reverted", attempt=n)
            self.check_integrity()
            try:
                result = verify.run(cfg, self.ws, scope, att / "verify.json")
            except verify.VerifierError as e:  # a verifier failure is never counted as success
                trace.append("verifier_error", attempt=n, error=str(e)[:400])
                reason = "verifier_error"
                break
            rows = result["results"]
            total = len(rows)
            failing = [{**r, "regression": r["milestone"] not in (key, None)} for r in rows if not r["pass"]]
            passed = total - len(failing)
            fp = digest(sorted((f["id"], f["message"]) for f in failing))
            improved = passed > best
            if improved:
                best, best_failing = passed, failing
                best_snap = att / "snapshot"
                snapshot(self.ws, best_snap, cfg.ignore)
            plateau = 0 if improved else plateau + 1
            repeated = repeated + 1 if fp == prev_fp else 1
            prev_fp = fp
            row = {"attempt": n, "strategy": strategy, "passed": passed, "total": total, "improved": improved,
                   "new_failing": sum(not f["regression"] for f in failing), "failing": [f["id"] for f in failing],
                   "regressions": [f["id"] for f in failing if f["regression"]], "fingerprint": fp, "repeat_count": repeated,
                   "plateau": plateau, "turns": ex.get("turns"), "duration_s": ex.get("duration_s"), "cost_usd": ex["cost_usd"],
                   "evidence_sha": digest(result)}
            history.append(row)
            trace.append("progress_measured", **row)
            if not failing:
                status, reason = "accepted", "all_tests_passed"
                break
            if not improved:
                restore(best_snap, self.ws, cfg.ignore)  # keep the best verified state, not the latest
                self._install_spec()
                trace.append("restored_best_state", attempt=n, best_passed=best)
            feedback = best_failing
            if repeated >= pc["repeat_limit"] or plateau >= pc["plateau_limit"]:
                if switches < pc["strategy_switches"] and n < budget["max_attempts_per_milestone"]:
                    focus = [c for c, _ in Counter(f["cls"] for f in best_failing).most_common(3)]
                    trace.append("strategy_changed", previous=strategy, next="repair", focus=focus)
                    strategy, switches = "repair", switches + 1
                    continue
                reason = "stagnation"
                break
        report = {"milestone": key, "status": status, "reason": reason, "attempts": attempts, "best_passed": best,
                  "total": total, "cost_usd": round(sum(h["cost_usd"] for h in history), 4), "memory_store": store,
                  "history": history, "failing_at_end": [f["id"] for f in best_failing] if status != "accepted" else []}
        trace.append("episode_finished", status=status, reason=reason, attempts=attempts, report_sha=digest(report))
        write_json(ep / "episode.json", report)
        self.state["steps"][key] = report
        self.save()
        return report


# ---------------------------------------------------------------- a human amends the frozen inputs of a run
def lock_holder(run_dir: Path) -> int | None:
    """The pid of a live process running this run folder, or None."""
    lock = Path(run_dir) / "run.lock"
    try:
        pid = int(lock.read_text().strip())
    except (OSError, ValueError):
        return None
    try:
        os.kill(pid, 0)
    except OSError:
        return None
    return pid


def amend(cfg, run_dir, reason: str, by: str) -> dict:
    """Accept a human change to the spec, the hidden tests or the charter of a run that is not running.

    The frozen hashes normally make a run refuse to resume after such a change. An amendment is the governed
    exception: the old and new hashes, the reason and who approved it go into the hash-chained governance log.
    Accepted milestones stay accepted, and every later verification re-runs their tests. Milestones that were not
    accepted are reopened, and milestones the amended spec adds are built when the run resumes."""
    run_dir = Path(run_dir).resolve()
    state_path = run_dir / "state.json"
    if not state_path.exists():
        raise SystemExit(f"no run in {run_dir}")
    if not reason.strip():
        raise SystemExit("--reason is required: say why the frozen inputs of the run change")
    pid = lock_holder(run_dir)
    if pid:
        raise SystemExit(f"the run is in progress (process {pid}); amend it after it stops")
    gov = Audit(run_dir / "governance.jsonl")  # refuses a broken chain
    state = read_json(state_path)
    before, after = state["frozen"], cfg.frozen()
    changed = [k for k in after if after[k] != before.get(k)]
    if not changed:
        return {"changed": []}
    ids = [m.id for m in spec.load(cfg)]
    steps = state["steps"]
    dropped = [k for k, v in steps.items() if v["status"] == "accepted" and k not in ids]
    if dropped:
        raise SystemExit(f"the amended spec no longer defines milestones the run has accepted: {', '.join(dropped)}")
    accepted = [k for k in ids if steps.get(k, {}).get("status") == "accepted"]
    reopened = [k for k in list(steps) if steps[k]["status"] != "accepted"]
    for k in reopened:
        del steps[k]
    n = len(state.get("amendments", [])) + 1
    kept = []
    for name in ("summary.json", "final_verify.json"):
        f = run_dir / name
        if f.exists():
            f.rename(f.with_name(f"{f.stem}.before-amendment-{n}{f.suffix}"))
            kept.append(f.with_name(f"{f.stem}.before-amendment-{n}{f.suffix}").name)
    record = {"amendment": n, "by": by, "reason": reason.strip(), "changed": changed, "frozen_before": before,
              "frozen_after": after, "accepted": accepted, "reopened": reopened,
              "to_build": [k for k in ids if k not in accepted], "kept": kept}
    gov.append("spec_amended", **record)
    state["frozen"] = after
    state.setdefault("amendments", []).append({**record, "time": time.strftime("%Y-%m-%dT%H:%M:%S")})
    write_json(state_path, state)
    return record
