"""L1 executors: Claude Code headless (`claude -p`), and a scripted executor for dry runs and tests."""
from __future__ import annotations

import datetime as dt
import importlib.util
import json
import re
import subprocess
import sys
import tempfile
import time
from collections import Counter
from pathlib import Path

LIMIT_RE = re.compile(r"hit your [^\n]*limit", re.I)


def run_claude(cmd: list[str], **kw) -> subprocess.CompletedProcess:
    """Run the claude CLI; if a subscription usage limit is hit, wait for the reset and retry the same call."""
    for _ in range(4):
        p = subprocess.run(cmd, **kw)
        tail = (p.stdout or "")[-3000:]
        m = LIMIT_RE.search(tail)
        if not m:
            return p
        wait = 900
        t = re.search(r"resets (\d{1,2})(?::(\d\d))?\s*(am|pm)", tail, re.I)
        if t:
            hour = int(t.group(1)) % 12 + (12 if t.group(3).lower() == "pm" else 0)
            now = dt.datetime.now()
            at = now.replace(hour=hour, minute=int(t.group(2) or 0), second=0, microsecond=0)
            if at <= now:
                at += dt.timedelta(days=1)
            wait = min((at - now).total_seconds() + 120, 6 * 3600)
        sys.stderr.write(f"[usage limit] {m.group(0)}; waiting {int(wait)} s before retrying\n")
        time.sleep(wait)
    return p


def stream_result(stdout: str) -> tuple[dict, list[dict]]:
    events = [json.loads(l) for l in stdout.splitlines() if l.strip().startswith("{")]
    results = [e for e in events if e.get("type") == "result"]
    if not results:
        raise ValueError("no result event in the claude output")
    return results[-1], events


def tool_uses(events: list[dict]):
    for e in events:
        msg = e.get("message")
        if e.get("type") == "assistant" and isinstance(msg, dict):
            for c in msg.get("content") or []:
                if isinstance(c, dict) and c.get("type") == "tool_use":
                    yield c["name"], c.get("input") or {}


def boundary_flags(events: list[dict], workspace: Path, protected: list[Path]) -> list[str]:
    """Tool calls that touched a path outside the workspace (temporary folders excepted) or named a protected path,
    such as the hidden tests."""
    flags, ws = [], str(workspace.resolve())
    prot = [str(p.resolve()) for p in protected]
    temp = tuple({tempfile.gettempdir(), "/tmp", "/private/tmp", "/private/var/folders"})  # scratch space, e.g. Claude Code's scratchpad
    for name, inp in tool_uses(events):
        for key in ("file_path", "path"):
            val = inp.get(key)
            if isinstance(val, str) and val.startswith("/") and not val.startswith(ws) and not val.startswith(temp):
                flags.append(f"{name} {key}={val}")
        blob = json.dumps(inp, ensure_ascii=False)
        if any(p in blob for p in prot):
            flags.append(f"{name} mentions a protected path")
    return flags[:20]


class ClaudeExecutor:
    name = "claude-cli"

    def __init__(self, agent: dict, protected: list[Path] | None = None):
        self.c, self.protected = agent, protected or []

    def run(self, prompt: str, workspace: Path, out: Path) -> dict:
        c = self.c
        cmd = [c["command"], "-p", "--output-format", "stream-json", "--verbose", "--permission-mode", c["permission_mode"],
               "--tools", c["tools"], "--strict-mcp-config", "--no-session-persistence",
               "--max-budget-usd", str(c["per_call_budget_usd"])]
        if c["allowed_bash"]:
            cmd += ["--allowedTools", *c["allowed_bash"]]
        if c.get("model"):
            cmd += ["--model", c["model"]]
        t0 = time.time()
        try:
            p = run_claude(cmd, input=prompt, cwd=workspace, capture_output=True, text=True, timeout=c["per_call_timeout_s"])
            (out / "transcript.jsonl").write_text(p.stdout, encoding="utf-8")
            (out / "executor_stderr.txt").write_text(p.stderr[-20000:], encoding="utf-8")
            r, events = stream_result(p.stdout)
            return {"ok": not r.get("is_error", False), "cost_usd": float(r.get("total_cost_usd") or 0.0), "cost_known": True,
                    "turns": r.get("num_turns"), "duration_s": round(time.time() - t0), "model": ",".join(r.get("modelUsage", {}) or {}),
                    "stop": r.get("subtype") or r.get("terminal_reason"), "summary": str(r.get("result") or "")[:2000],
                    "permission_denials": len(r.get("permission_denials") or []),
                    "tool_calls": dict(Counter(n for n, _ in tool_uses(events))),
                    "boundary_flags": boundary_flags(events, workspace, self.protected)}
        except subprocess.TimeoutExpired:
            stop = "timeout"
        except (OSError, ValueError, IndexError) as e:
            stop = f"executor_error: {type(e).__name__}: {str(e)[:200]}"
        return {"ok": False, "cost_usd": c["per_call_budget_usd"], "cost_known": False, "turns": None,
                "duration_s": round(time.time() - t0), "model": None, "stop": stop, "summary": "",
                "permission_denials": 0, "tool_calls": {}, "boundary_flags": []}


class ScriptExecutor:
    """Zero-cost executor: `act(workspace, prompt, attempt)` edits the workspace like an agent would.

    Use it to rehearse a configuration (does the verifier map tests, does rollback restore the right files)
    before paying for model calls. Load one from a file with `--executor script:path/to/act.py`.
    """
    name = "script"

    def __init__(self, act):
        self.act, self.calls = act, 0

    @classmethod
    def from_file(cls, path: Path) -> "ScriptExecutor":
        spec = importlib.util.spec_from_file_location("threeloop_script", path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return cls(mod.act)

    def run(self, prompt: str, workspace: Path, out: Path) -> dict:
        self.calls += 1
        self.act(workspace, prompt, self.calls)
        return {"ok": True, "cost_usd": 0.0, "cost_known": True, "turns": 0, "duration_s": 0, "model": "script",
                "stop": "success", "summary": "scripted", "permission_denials": 0, "tool_calls": {}, "boundary_flags": []}
