"""One run: milestone after milestone, L2 episodes with L3 dreaming in between."""
from __future__ import annotations

import os
import shutil

from . import memory, spec, verify
from .progress import Run, lock_holder
from .util import digest, snapshot, write_json


def run(cfg, run_dir, executor, only: list[str] | None = None, memory_dir=None, use_memory: bool = True) -> dict:
    all_ms = spec.load(cfg)
    ids = [m.id for m in all_ms]
    unknown = sorted(set(only or []) - set(ids))
    if unknown:
        raise SystemExit(f"unknown milestones: {', '.join(unknown)} (the spec defines {', '.join(ids)})")
    selected = [m for m in all_ms if not only or m.id in only]
    r = Run(run_dir, cfg, executor)
    pid = lock_holder(r.dir)
    if pid and pid != os.getpid():
        raise SystemExit(f"another process ({pid}) is running {r.dir}")
    lock = r.dir / "run.lock"
    lock.write_text(str(os.getpid()))
    try:
        return _run(cfg, r, all_ms, ids, selected, memory_dir, use_memory)
    finally:
        lock.unlink(missing_ok=True)


def _run(cfg, r, all_ms, ids, selected, memory_dir, use_memory) -> dict:
    mem = r.state["memory"]
    learn = use_memory and cfg["memory"]["enabled"]
    if learn and memory_dir and "initial" not in mem:  # v2: memory carried over from an earlier run on the same spec
        dst = r.dir / "memory" / "mem_init"
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(memory_dir, dst)
        entry = memory.adopt(r, "mem_init", "carried over from an earlier run")
        if not entry["store_used"]:
            raise SystemExit(f"--memory store failed the automatic review: {entry}")
        mem.update(initial=entry, store=entry["store_used"])
        r.save()
    status, note, current = "completed", "all selected milestones accepted", selected[0]
    for ms in selected:
        current = ms
        scope = ids[:ids.index(ms.id) + 1]
        rep = r.episode(ms, scope, mem["store"] if learn else None)
        if rep["status"] != "accepted":
            status, note = "escalated", f"{ms.id}: {rep['reason']}"
            r.gov.append("escalated_to_human", milestone=ms.id, reason=rep["reason"], failing=rep["failing_at_end"][:20])
            break
        if learn and not any(x["milestone"] == ms.id for x in mem["log"]):
            sessions = [(ms.id, r.dir / "episodes" / ms.id / f"attempt_{h['attempt']:02}") for h in rep["history"]]
            d = memory.run_dream(r, sessions, mem["store"])
            entry = {"milestone": ms.id, "dream": d["id"], "status": d["status"], "cost": d["usage"].get("cost_usd")}
            if d["status"] == "completed":
                entry.update(memory.adopt(r, d["output_store"], f"after {ms.id}"))
                if entry["store_used"]:
                    mem["store"] = entry["store_used"]
                else:
                    r.gov.append("memory_rejected", milestone=ms.id, store=d["output_store"], forbidden=entry["forbidden"])
            mem["log"].append(entry)
            r.save()
    final_scope = ids[:ids.index(current.id) + 1]
    snapshot(r.ws, r.dir / "product", cfg.ignore)
    try:
        final = verify.run(cfg, r.dir / "product", final_scope, r.dir / "final_verify.json")["summary"]
    except verify.VerifierError as e:
        final = {"error": str(e)}
    summary = {"status": status, "note": note, "spent_usd": round(r.spent(), 4), "final_verification": final,
               "milestones": {k: {x: v[x] for x in ("status", "reason", "attempts", "cost_usd", "memory_store")}
                              for k, v in r.state["steps"].items()},
               "memory": mem["log"], "initial_memory": mem.get("initial")}
    write_json(r.dir / "summary.json", summary)
    r.gov.append("run_finished", status=status, note=note, summary_sha=digest(summary))
    return summary
