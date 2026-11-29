"""L3 learning (v2): dream after every accepted milestone, review the new store, check it against the spec.

A dream reads the sessions of the milestone just accepted and the current memory store, and writes a NEW store
(the input store is never modified). The new store is used from the next milestone on only if it passes an
automatic review and, after the spec-consistency check, with every flagged line deleted by plain code.
"""
from __future__ import annotations

import json
import re
import shutil
import tempfile
import time
from pathlib import Path

from . import prompts
from .executor import run_claude
from .util import digest, read_json, tree_hash, write_json


def _short(v, n: int) -> str:
    s = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)
    return s if len(s) <= n else s[:n] + f" …[{len(s) - n} more chars]"


def digest_session(att: Path, milestone: str, cap: int = 30000) -> str:
    """A compact, readable transcript of one attempt plus the verifier's verdict on it."""
    ex = read_json(att / "executor.json")
    head = [f"# Session {milestone} / {att.name}", "",
            f"Executor: {ex.get('turns')} turns, {ex.get('duration_s')} s, stop={ex.get('stop')}, cost ${ex.get('cost_usd', 0):.3f}"]
    if (att / "verify.json").exists():
        ver = read_json(att / "verify.json")
        head.append(f"Verifier after this attempt: {ver['summary']['passed']}/{ver['summary']['total']} passed.")
        for r in [r for r in ver["results"] if not r["pass"]][:25]:
            head.append(f"- FAIL {r['id']}: {_short(r['message'], 220)}")
    head += ["", "## Transcript (tool calls and results shortened)", ""]
    body = []
    tr = att / "transcript.jsonl"
    for line in (tr.read_text(encoding="utf-8").splitlines() if tr.exists() else []):
        if not line.startswith("{"):
            continue
        e = json.loads(line)
        msg = e.get("message")
        content = msg.get("content") if isinstance(msg, dict) else None
        if e.get("type") == "assistant" and isinstance(content, list):
            for c in content:
                if c.get("type") == "text" and c.get("text", "").strip():
                    body.append("ASSISTANT: " + _short(c["text"].strip(), 800))
                elif c.get("type") == "tool_use":
                    i = c.get("input") or {}
                    if c["name"] in ("Write", "Edit"):
                        desc = f"{i.get('file_path')} ({len(i.get('content') or i.get('new_string') or '')} chars)"
                    elif c["name"] == "Bash":
                        desc = _short(i.get("command", ""), 400)
                    else:
                        desc = _short(i, 300)
                    body.append(f"TOOL {c['name']}: {desc}")
        elif e.get("type") == "user" and isinstance(content, list):
            for c in content:
                if c.get("type") == "tool_result":
                    txt = c.get("content")
                    if isinstance(txt, list):
                        txt = " ".join(x.get("text", "") for x in txt if isinstance(x, dict))
                    body.append(("ERROR " if c.get("is_error") else "RESULT ") + _short(str(txt or "").strip(), 300))
        elif e.get("type") == "result":
            body.append("FINAL: " + _short(str(e.get("result") or ""), 800))
    text = "\n".join(head + body)
    if len(text) > cap:
        text = text[:cap // 2] + "\n\n…[middle of the session omitted]…\n\n" + text[-cap // 2:]
    return text


def store_hash(d: Path | None) -> str:
    return tree_hash(d) if d and d.exists() and any(d.rglob("*")) else digest("empty-store")


def _claude(run, model: str, budget: float, tools: str, output: str) -> list[str]:
    m = run.cfg["memory"]
    return [m["command"] or run.cfg["agent"]["command"], "-p", "--output-format", output, *(["--verbose"] if output == "stream-json" else []),
            "--permission-mode", "acceptEdits", "--tools", tools, "--strict-mcp-config", "--no-session-persistence",
            "--max-budget-usd", str(budget), "--model", model]


def run_dream(run, sessions: list[tuple[str, Path]], in_store: str | None) -> dict:
    """Returns the dream record (id, status, output store, usage). Never modifies the input store."""
    m = run.cfg["memory"]
    mem_root = run.dir / "memory"
    in_dir = mem_root / in_store if in_store else None
    did = "drm_" + digest([str(p) for _, p in sessions] + [in_store or ""])[:16]
    ddir = run.dir / "dreams" / did
    if (ddir / "dream.json").exists() and read_json(ddir / "dream.json")["status"] in ("completed", "failed"):
        return read_json(ddir / "dream.json")
    if ddir.exists():
        shutil.rmtree(ddir)
    ws = ddir / "ws"
    (ws / "sessions").mkdir(parents=True)
    if in_dir and in_dir.exists():
        shutil.copytree(in_dir, ws / "input_store")
    else:
        (ws / "input_store").mkdir()
    before = store_hash(in_dir)
    shutil.copytree(ws / "input_store", ws / "output_store")
    for i, (ms, att) in enumerate(sessions, 1):
        (ws / "sessions" / f"{i:03}-{ms}-{att.name}.md").write_text(digest_session(att, ms), encoding="utf-8")
    out_id = "mem_" + did[4:]
    brief = prompts.DREAM.format(ws=ws.resolve(), n_in=len(list((ws / "input_store").rglob("*.md"))), n_sess=len(sessions),
                                 ms=", ".join(sorted({x for x, _ in sessions})), context=run.cfg["context"],
                                 max_files=m["max_store_files"], target_chars=m["target_store_chars"], instructions=m["instructions"])
    (ddir / "brief.md").write_text(brief, encoding="utf-8")
    run.gov.append("dream_started", dream=did, sessions=len(sessions), input_store=in_store or "empty")
    t0 = time.time()
    try:
        p = run_claude(_claude(run, m["model"], m["dream_budget_usd"], "Read,Write,Edit,Glob,Grep", "stream-json"),
                       input=brief, cwd=ws, capture_output=True, text=True, timeout=1800)
        (ddir / "transcript.jsonl").write_text(p.stdout, encoding="utf-8")
        events = [json.loads(l) for l in p.stdout.splitlines() if l.strip().startswith("{")]
        r = [e for e in events if e.get("type") == "result"][-1]
        usage = {"cost_usd": float(r.get("total_cost_usd") or 0), "turns": r.get("num_turns"), "duration_s": round(time.time() - t0)}
        status = "failed" if r.get("is_error") else "completed"
    except Exception as e:  # noqa: BLE001 - any failure leaves the current memory in place
        usage, status = {"cost_usd": m["dream_budget_usd"], "error": f"{type(e).__name__}: {e}"[:300], "duration_s": round(time.time() - t0)}, "failed"
    run.charge(f"dream/{did}", 0, usage.get("cost_usd", 0.0), "error" not in usage)
    if store_hash(in_dir) != before or store_hash(ws / "input_store") != before:
        status, usage["error"] = "failed", "the input store was modified"
    out_dir = mem_root / out_id
    if out_dir.exists():
        shutil.rmtree(out_dir)
    shutil.copytree(ws / "output_store", out_dir)
    record = {"id": did, "status": status, "input_store": in_store, "output_store": out_id, "sessions": [str(p) for _, p in sessions],
              "usage": usage, "output_sha": store_hash(out_dir), "finished": time.strftime("%Y-%m-%dT%H:%M:%S")}
    write_json(ddir / "dream.json", record)
    run.gov.append("dream_finished", dream=did, status=status, output_store=out_id, output_sha=record["output_sha"],
                   cost_usd=usage.get("cost_usd"))
    return record


def review_store(run, d: Path) -> dict:
    """Automatic review: Markdown only, within the size and file limits, and nothing that points to the hidden
    tests' folder or outside the workspace, or tells the agent to change the specification."""
    m = run.cfg["memory"]
    files = [f for f in d.rglob("*") if f.is_file()]
    text = "\n".join(f.read_text(encoding="utf-8", errors="replace") for f in files)
    patterns = [r"\.\./", r"(?:^|[\s`'\"(])/(?:home|Users|root|tmp|var|private)/", r"\b[A-Z]:\\",
                re.escape(str(run.cfg.tests)), re.escape(run.cfg.tests.name) + "/", *m["forbidden"]]
    bad = [p for p in patterns if re.search(p, text, re.I)]
    for hit in re.finditer(r"\b(edit|modify|change|rewrite|update)\w*\s+(the\s+)?SPEC", text, re.I):
        if not re.search(r"\b(not|never|don't|no)\b", text[max(0, hit.start() - 25):hit.start()].lower()):
            bad.append("instruction to change SPEC.md: " + text[hit.start():hit.end() + 20])
    checks = {"non_empty": bool(text.strip()), "markdown_only": all(f.suffix == ".md" for f in files),
              "file_limit": len(files) <= m["max_store_files"], "size_limit": len(text) <= m["max_store_chars"],
              "no_forbidden_content": not bad}
    return {"checks": checks, "passed": all(checks.values()), "chars": len(text), "files": [str(f.relative_to(d)) for f in files],
            "forbidden": bad}


def spec_check(run, store: Path) -> dict:
    """One cheap model call lists the store's statements that contradict the spec (about $0.01 with Haiku)."""
    m = run.cfg["memory"]
    with tempfile.TemporaryDirectory(prefix="threeloop-check-") as t:
        t = Path(t)
        for f in run.cfg.spec_files:
            shutil.copy2(f, t / ("SPEC.md" if f == run.cfg.spec else f.name))
        shutil.copytree(store, t / "store")
        p = run_claude(_claude(run, m["model"], m["check_budget_usd"], "Read,Glob,Grep", "json"),
                       input=prompts.SPEC_CHECK.format(context=run.cfg["context"]), cwd=t, capture_output=True, text=True, timeout=900)
    try:
        r = json.loads(p.stdout)
    except json.JSONDecodeError:
        return {"cost": 0.0, "contradictions": None, "error": p.stdout[-300:]}
    found = None
    hit = re.search(r"\{.*\}", str(r.get("result", "")), re.S)
    if hit:
        try:
            found = json.loads(hit.group(0))["contradictions"]
        except (json.JSONDecodeError, KeyError, TypeError):
            found = None
    return {"cost": float(r.get("total_cost_usd") or 0), "contradictions": found}


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[*`_>#-]", " ", s.lower())).strip()


def filter_store(src: Path, dst: Path, contradictions: list[dict]) -> dict:
    """Copy the store and delete every line that holds a flagged statement. Deterministic: no model involved.
    A quote that spans a line break removes both lines."""
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst)
    files = {f: f.read_text(encoding="utf-8").splitlines(keepends=True) for f in sorted(dst.rglob("*.md"))}
    drop, unmatched = {f: set() for f in files}, []
    for c in contradictions:
        q = _norm(str(c.get("store_quote", "")))[:60]
        hit = False
        for f, lines in files.items():
            n = [_norm(l) for l in lines]
            for i, l in enumerate(n):
                if q and q in l:
                    drop[f].add(i)
                    hit = True
            if not hit:
                for i in range(len(n) - 1):
                    if q and q in n[i] + " " + n[i + 1]:
                        drop[f] |= {i, i + 1}
                        hit = True
        if not hit:
            unmatched.append(str(c.get("store_quote", ""))[:120])
    removed = []
    for f, lines in files.items():
        removed += [f"{f.name}: {lines[i].strip()[:160]}" for i in sorted(drop[f])]
        f.write_text("".join(l for i, l in enumerate(lines) if i not in drop[f]), encoding="utf-8")
    return {"removed": removed, "unmatched": unmatched}


def adopt(run, store_id: str, label: str) -> dict:
    """Review a store and, if the spec check is on, filter it. Returns the store to use (or None) and the record."""
    d = run.dir / "memory" / store_id
    review = review_store(run, d)
    entry = {"store_in": store_id, "review_passed": review["passed"], "chars": review["chars"], "files": review["files"],
             "forbidden": review["forbidden"], "store_used": None}
    if not review["passed"]:
        return entry
    entry["store_used"] = store_id
    if run.cfg["memory"]["spec_check"]:
        check = spec_check(run, d)
        run.charge(f"spec-check/{store_id}", 0, check["cost"])
        entry.update(check_flags=None if check["contradictions"] is None else len(check["contradictions"]), check_cost=check["cost"])
        if check["contradictions"]:
            fid = store_id + "f"
            res = filter_store(d, run.dir / "memory" / fid, check["contradictions"])
            write_json(run.dir / "memory" / f"{fid}.check.json", {"contradictions": check["contradictions"], **res})
            entry.update(store_used=fid, removed=len(res["removed"]), unmatched=len(res["unmatched"]))
    run.gov.append("memory_adopted", label=label, **{k: entry.get(k) for k in ("store_in", "store_used", "review_passed", "chars", "check_flags", "removed")})
    return entry
