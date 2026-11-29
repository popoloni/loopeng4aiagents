"""Command line: init, check, run, status.

  python3 -m threeloop init  my-project/                 scaffold a spec, a config and an example hidden test
  python3 -m threeloop check --config my-project/threeloop.json
  python3 -m threeloop run   --config my-project/threeloop.json --run ~/threeloop-runs/first
  python3 -m threeloop status --run ~/threeloop-runs/first
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

from . import config as config_mod, feedback, progress, runner, spec, verify
from .executor import ClaudeExecutor, ScriptExecutor
from .util import read_json, restore

SPEC_TEMPLATE = """# {name} — specification

Describe what the software is for, who uses it, and the constraints that hold for every milestone
(language, dependencies, files the agent may create). The agent reads this file in full on every attempt.

## Milestones

### M1 — First capability

What M1 delivers, in a few sentences.

- **AC-1.1** A verifiable behaviour, with the exact inputs, outputs and names a test will check.
- **AC-1.2** Another one.

### M2 — Second capability

- **AC-2.1** …
"""

TEST_TEMPLATE = '''"""Hidden tests for M1. The agent never sees this folder; it only reads the failure messages.

Write every message as a prompt: name the function or field the test reads, the input, and the expectation.
"""
import unittest


class TestM1(unittest.TestCase):
    def test_ac_1_1(self):
        self.fail("replace with a real check of AC-1.1, e.g. "
                  "self.assertEqual(f(x), y, msg=\\"f(x) for x=... should return y (AC-1.1)\\")")
'''


def cmd_init(a) -> int:
    d = Path(a.dir)
    if d.exists() and any(d.iterdir()):
        print(f"{d} is not empty; refusing to overwrite", file=sys.stderr)
        return 1
    (d / "hidden_tests").mkdir(parents=True)
    (d / "seed").mkdir()
    (d / "SPEC.md").write_text(SPEC_TEMPLATE.format(name=d.name), encoding="utf-8")
    (d / "hidden_tests" / "test_m1_example.py").write_text(TEST_TEMPLATE, encoding="utf-8")
    (d / "seed" / "README.md").write_text(f"# {d.name}\n\nStarting workspace. Put existing code here, or leave it empty.\n",
                                          encoding="utf-8")
    cfg = {"project": d.name, "context": f"{d.name}, a software project", "spec": "SPEC.md", "seed": "seed",
           "verify": {"tests": "hidden_tests"},
           "agent": {"rules": ["Describe here which files the agent may create, and how to run the code locally."]},
           "budget": {"total_usd": 3.0, "max_attempts_per_milestone": 4}}
    (d / "threeloop.json").write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    print(f"Scaffolded {d}. Next: edit SPEC.md and hidden_tests/, then run\n  python3 -m threeloop check --config {d / 'threeloop.json'}")
    return 0


def cmd_check(a) -> int:
    """No model calls: validate the config and the spec, run the hidden tests on the seed, lint the messages."""
    cfg = config_mod.load(a.config)
    problems = []
    ms = spec.load(cfg)
    print(f"Spec {cfg.spec.name}: {len(ms)} milestones")
    for m in ms:
        print(f"  {m.id:5} {m.title}  ({len(m.criteria)} criteria)")
        if not m.criteria:
            problems.append(f"{m.id} has no acceptance criteria matching milestones.criterion")
    with tempfile.TemporaryDirectory(prefix="threeloop-check-") as t:
        ws = Path(t) / "workspace"
        ws.mkdir()
        if cfg.seed:
            restore(cfg.seed, ws, cfg.ignore)
        try:
            res = verify.run(cfg, ws, [m.id for m in ms], Path(t) / "verify.json")
        except verify.VerifierError as e:
            print(f"FAIL verification command: {e}")
            return 1
    by = res["summary"]["by_milestone"]
    print(f"Hidden tests on the seed: {res['summary']['passed']}/{res['summary']['total']} pass")
    for m in ms:
        b = by.get(m.id, {"passed": 0, "total": 0})
        print(f"  {m.id:5} {b['passed']}/{b['total']} tests pass")
        if not b["total"]:
            problems.append(f"{m.id} has no hidden tests (check verify.milestone_from)")
    unmapped = [r["id"] for r in res["results"] if r["milestone"] is None]
    if unmapped:
        problems.append(f"{len(unmapped)} tests map to no milestone, e.g. {unmapped[0]} (they would be required at every milestone)")
    strangers = sorted(set(by) - {m.id for m in ms} - {"unmapped"})
    if strangers:
        problems.append(f"tests map to milestones the spec does not define: {', '.join(strangers)}")
    static = feedback.lint_python_tests(cfg.tests)
    if static:
        print(f"Assertions without their own failure message ({len(static)}):")
        for f in static[:30]:
            print(f"  {f['file']}:{f['line']}: {f['reason']}")
        problems.append(f"{len(static)} assertions would fail with a generic message such as '3 != 4'")
    flags = feedback.lint_results(res["results"])
    if flags:
        print(f"Failure messages to rewrite before a run ({len(flags)}):")
        for f in flags[:30]:
            print(f"  {f['id']}: {f['message']!r} -> {'; '.join(f['reasons'])}")
        problems.append(f"{len(flags)} failure messages an agent could not act on")
    if not shutil.which(cfg["agent"]["command"]):
        print(f"note: '{cfg['agent']['command']}' is not on PATH; install Claude Code before a real run")
    print("\n".join(f"PROBLEM {p}" for p in problems) if problems else "PASS configuration, spec and hidden tests look ready")
    return 1 if problems else 0


def cmd_run(a) -> int:
    overrides = {"budget": {"total_usd": a.budget}} if a.budget is not None else None
    cfg = config_mod.load(a.config, overrides)
    run_dir = Path(a.run).resolve()
    if run_dir.is_relative_to(cfg.base):
        print("Put the run folder outside the project folder, so the agent's workspace is not next to the hidden tests.", file=sys.stderr)
        return 2
    if a.executor == "claude":
        ex = ClaudeExecutor(cfg["agent"], protected=[cfg.tests, cfg.base])
    elif a.executor.startswith("script:"):
        ex = ScriptExecutor.from_file(Path(a.executor[7:]))
    else:
        print("--executor must be 'claude' or 'script:path/to/act.py'", file=sys.stderr)
        return 2
    only = a.milestones.split(",") if a.milestones else None
    summary = runner.run(cfg, run_dir, ex, only, Path(a.memory).resolve() if a.memory else None, not a.no_memory)
    print(json.dumps({k: summary[k] for k in ("status", "note", "spent_usd", "final_verification", "milestones")}, indent=2))
    return 0 if summary["status"] == "completed" else 3


def cmd_amend(a) -> int:
    cfg = config_mod.load(a.config)
    rec = progress.amend(cfg, Path(a.run), a.reason, a.by or os.environ.get("USER") or "operator")
    if not rec["changed"]:
        print("nothing to amend: the spec, the hidden tests and the charter are those the run started with")
        return 0
    print(json.dumps({k: rec[k] for k in ("amendment", "by", "reason", "changed", "accepted", "reopened", "to_build")}, indent=2))
    print("Logged as spec_amended in governance.jsonl. Resume with the same run command.")
    return 0


def cmd_status(a) -> int:
    d = Path(a.run)
    if (d / "summary.json").exists():
        print(json.dumps(read_json(d / "summary.json"), indent=2))
    elif (d / "state.json").exists():
        st = read_json(d / "state.json")
        print(json.dumps({"in_progress": True, "milestones": {k: v["status"] for k, v in st["steps"].items()},
                          "memory": st["memory"]["log"]}, indent=2))
    else:
        print(f"no run in {d}", file=sys.stderr)
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python3 -m threeloop", description="Generic three-loop controller (v2).")
    sub = ap.add_subparsers(dest="command", required=True)
    p = sub.add_parser("init", help="scaffold a new project folder")
    p.add_argument("dir")
    p.set_defaults(fn=cmd_init)
    p = sub.add_parser("check", help="validate a project without model calls")
    p.add_argument("--config", required=True)
    p.set_defaults(fn=cmd_check)
    p = sub.add_parser("run", help="build the milestones with the three loops")
    p.add_argument("--config", required=True)
    p.add_argument("--run", required=True, help="run folder, outside the project folder; rerun the same command to resume")
    p.add_argument("--milestones", help="comma-separated subset, e.g. M3,M4 (earlier milestones stay in the regression scope)")
    p.add_argument("--memory", help="memory store from an earlier run on the same spec (a folder of .md files)")
    p.add_argument("--no-memory", action="store_true", help="L1 and L2 only: no dreaming")
    p.add_argument("--executor", default="claude", help="claude (default) or script:path/to/act.py for a dry run")
    p.add_argument("--budget", type=float, help="override budget.total_usd for this run")
    p.set_defaults(fn=cmd_run)
    p = sub.add_parser("amend", help="a human approves a change to the spec, tests or charter of a stopped run")
    p.add_argument("--config", required=True, help="the charter as amended")
    p.add_argument("--run", required=True)
    p.add_argument("--reason", required=True, help="why the frozen inputs change; it goes into the governance log")
    p.add_argument("--by", help="who approves the change (default: $USER)")
    p.set_defaults(fn=cmd_amend)
    p = sub.add_parser("status", help="summarise a run")
    p.add_argument("--run", required=True)
    p.set_defaults(fn=cmd_status)
    a = ap.parse_args(argv)
    try:
        return a.fn(a)
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
