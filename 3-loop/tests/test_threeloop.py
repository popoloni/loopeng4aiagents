"""Offline tests of the generic three-loop controller: no model calls, standard library only.

Scripted executors stand in for the agent, and a fake `claude` command stands in for the dream and the
spec check, so every loop decision (accept, retry with feedback, keep the best state, repair, escalate,
adopt or reject memory) is exercised against the real example project and its hidden tests.
"""
from __future__ import annotations

import json
import os
import shutil
import stat
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from threeloop import cli, config, feedback, memory, progress, runner, spec, verify  # noqa: E402
from threeloop.executor import ScriptExecutor  # noqa: E402
from threeloop.progress import Run  # noqa: E402
from threeloop.util import Audit, read_json  # noqa: E402

EXAMPLE = ROOT / "examples" / "wordfreq"
REFERENCE = ROOT / "tests" / "fixtures" / "wordfreq_reference" / "wordfreq"

FAKE_CLAUDE = r'''#!/usr/bin/env python3
import json, sys
from pathlib import Path
prompt = sys.stdin.read()
if "memory **dream**" in prompt:
    out = Path("output_store"); out.mkdir(exist_ok=True)
    (out / "codebase.md").write_text("# Codebase\n- tokenize lives in wordfreq/__init__.py\n"
                                     "- tokenize keeps underscores inside words.\n- count builds on tokenize\n")
    print(json.dumps({"type": "result", "subtype": "success", "is_error": False, "total_cost_usd": 0.002, "num_turns": 3,
                      "result": "store written"}))
elif "auditing a memory store" in prompt:
    found = {"contradictions": [{"file": "codebase.md", "store_quote": "tokenize keeps underscores inside words",
                                 "spec_quote": "every other character separates words", "why": "underscore separates"}]}
    print(json.dumps({"type": "result", "is_error": False, "total_cost_usd": 0.001, "result": json.dumps(found)}))
else:
    print(json.dumps({"type": "result", "is_error": True, "total_cost_usd": 0.0, "result": "unexpected prompt"}))
'''


def copy_reference(ws: Path) -> None:
    dst = ws / "wordfreq"
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(REFERENCE, dst)


def write_buggy_tokenizer(ws: Path) -> None:
    """The reference with lower-casing removed: 3 of the 5 M1 tests fail (every input with capitals)."""
    copy_reference(ws)
    init = ws / "wordfreq" / "__init__.py"
    init.write_text(init.read_text(encoding="utf-8").replace("cur.append(ch.lower())", "cur.append(ch)"), encoding="utf-8")


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="threeloop-test-"))
        self.project = self.tmp / "project"
        shutil.copytree(EXAMPLE, self.project)
        self.run_dir = self.tmp / "runs" / "r1"

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def cfg(self, **over):
        over.setdefault("memory", {"enabled": False})
        return config.load(self.project / "threeloop.json", over)

    def trace_events(self, milestone):
        return [json.loads(l)["event"] for l in (self.run_dir / "episodes" / milestone / "trace.jsonl").read_text().splitlines()]

    def gov_events(self):
        return [json.loads(l)["event"] for l in (self.run_dir / "governance.jsonl").read_text().splitlines()]


class TestSpecConfigVerify(unittest.TestCase):
    def test_spec_milestones_and_criteria(self):
        ms = spec.load(config.load(EXAMPLE / "threeloop.json"))
        self.assertEqual([m.id for m in ms], ["M1", "M2", "M3"])
        self.assertEqual([len(m.criteria) for m in ms], [4, 3, 5])
        self.assertTrue(ms[0].criteria[0].startswith("- **AC-1.1**"))
        self.assertNotIn("M2", ms[0].body)

    def test_heading_levels_bound_a_milestone(self):
        text = "## M1: One\n- **AC-1.1** a\n### Notes\nnote\n## Other\nx\n## M2 - Two\n- **AC-2.1** b\n"
        ms = spec.parse(text, config.DEFAULTS["milestones"]["heading"], config.DEFAULTS["milestones"]["criterion"])
        self.assertEqual([(m.id, m.title, len(m.criteria)) for m in ms], [("M1", "One", 1), ("M2", "Two", 1)])
        self.assertIn("note", ms[0].body)
        self.assertNotIn("Other", ms[0].body)

    def test_unknown_config_key_is_rejected(self):
        with tempfile.TemporaryDirectory() as t:
            p = Path(t) / "threeloop.json"
            shutil.copytree(EXAMPLE, Path(t), dirs_exist_ok=True)
            p.write_text(json.dumps({"verify": {"tests": "hidden_tests", "timeout": 5}}))
            with self.assertRaisesRegex(ValueError, "unknown configuration key: verify.timeout"):
                config.load(p)

    def test_verify_maps_every_test_to_a_milestone(self):
        cfg = config.load(EXAMPLE / "threeloop.json")
        with tempfile.TemporaryDirectory() as t:
            ws = Path(t) / "ws"
            ws.mkdir()
            copy_reference(ws)
            res = verify.run(cfg, ws, None, Path(t) / "v.json")
            self.assertEqual(res["summary"]["passed"], res["summary"]["total"])
            self.assertEqual(res["summary"]["unmapped"], 0)
            self.assertEqual(sorted(res["summary"]["by_milestone"]), ["M1", "M2", "M3"])
            self.assertFalse((ws / "wordfreq" / "__pycache__").exists(), "verification must run on a throwaway copy")
            scoped = verify.run(cfg, ws, ["M1"], Path(t) / "v1.json")
            self.assertEqual({r["milestone"] for r in scoped["results"]}, {"M1"})

    def test_failure_message_and_details_reach_the_result(self):
        cfg = config.load(EXAMPLE / "threeloop.json")
        with tempfile.TemporaryDirectory() as t:
            ws = Path(t) / "ws"
            ws.mkdir()
            write_buggy_tokenizer(ws)
            res = verify.run(cfg, ws, ["M1"], Path(t) / "v.json")
            bad = [r for r in res["results"] if not r["pass"]]
            self.assertEqual(len(bad), 3)
            self.assertIn("tokenize('Hello World') returned ['Hello', 'World']", bad[0]["message"])
            self.assertIn("<tests>/test_m1_tokenize.py", bad[0]["details"])
            self.assertNotIn(str(cfg.tests), json.dumps(res), "the hidden tests' location must not reach the agent")


class TestFeedbackLint(unittest.TestCase):
    def test_vague_messages_are_flagged(self):
        self.assertTrue(feedback.lint_message("3 != 4"))
        self.assertTrue(feedback.lint_message("AssertionError"))
        self.assertTrue(feedback.lint_message("catch-up triples the speed: expected 18, got 6"))
        self.assertEqual(feedback.lint_message("tokenize('Hello') returned ['Hello'], expected ['hello'] (AC-1.1)"), [])
        self.assertEqual(feedback.lint_message("endless.glitchSpeed one tick after the jump: expected 18, got 6"), [])

    def test_static_lint_of_python_tests(self):
        with tempfile.TemporaryDirectory() as t:
            Path(t, "test_x.py").write_text(textwrap.dedent("""
                import unittest
                class T(unittest.TestCase):
                    def test_a(self):
                        self.assertEqual(1, 2)
                        self.assertEqual(1, 2, "f(1) should be 2")
                        self.assertTrue(False, msg="flag must be set")
                        assert 1 == 2
                        assert 1 == 2, "f(1) should be 2"
            """))
            found = feedback.lint_python_tests(Path(t))
            self.assertEqual(sorted(f["reason"] for f in found), ["assert without a message", "assertEqual without msg"])
        self.assertEqual(feedback.lint_python_tests(EXAMPLE / "hidden_tests"), [])


class TestLoops(Base):
    def test_l1_l2_accept_on_first_attempt(self):
        def act(ws, prompt, n):
            copy_reference(ws)
        s = runner.run(self.cfg(), self.run_dir, ScriptExecutor(act))
        self.assertEqual(s["status"], "completed")
        self.assertEqual({k: v["attempts"] for k, v in s["milestones"].items()}, {"M1": 1, "M2": 1, "M3": 1})
        self.assertEqual(s["final_verification"]["passed"], 15)
        Audit(self.run_dir / "governance.jsonl")  # the hash chain verifies
        self.assertTrue((self.run_dir / "product" / "wordfreq" / "__init__.py").exists())

    def test_l2_retries_with_actionable_feedback(self):
        def act(ws, prompt, n):
            write_buggy_tokenizer(ws) if n == 1 else copy_reference(ws)
        s = runner.run(self.cfg(), self.run_dir, ScriptExecutor(act), only=["M1"])
        self.assertEqual(s["milestones"]["M1"]["attempts"], 2)
        prompt2 = (self.run_dir / "episodes" / "M1" / "attempt_02" / "prompt.md").read_text()
        self.assertIn("Failing tests (3 of 5)", prompt2)
        self.assertIn("tokenize('Hello World') returned ['Hello', 'World']", prompt2)
        self.assertIn("Details from the test run", prompt2)

    def test_l2_keeps_the_best_state_switches_to_repair_and_escalates(self):
        seen = {}

        def act(ws, prompt, n):
            if n == 1:
                write_buggy_tokenizer(ws)  # 2/5
            elif n == 2:
                shutil.rmtree(ws / "wordfreq")  # 0/5: worse, must be rolled back
            else:
                seen["restored"] = (ws / "wordfreq" / "__init__.py").exists()
                seen["repair"] = "STRATEGY: REPAIR" in prompt
        s = runner.run(self.cfg(), self.run_dir, ScriptExecutor(act), only=["M1"])
        self.assertEqual(s["status"], "escalated")
        self.assertEqual(s["milestones"]["M1"]["reason"], "stagnation")
        self.assertTrue(seen["restored"], "the best verified state must be restored after a worse attempt")
        self.assertTrue(seen["repair"], "after stagnation the controller switches once to the repair strategy")
        ev = self.trace_events("M1")
        self.assertIn("restored_best_state", ev)
        self.assertIn("strategy_changed", ev)
        self.assertIn("escalated_to_human", self.gov_events())
        product = (self.run_dir / "product" / "wordfreq" / "__init__.py").read_text()
        self.assertIn("cur.append(ch)", product, "the product is the best verified state, not the last attempt")

    def test_spec_tampering_is_reverted(self):
        def act(ws, prompt, n):
            copy_reference(ws)
            (ws / "SPEC.md").write_text("# anything goes\n")
        runner.run(self.cfg(), self.run_dir, ScriptExecutor(act), only=["M1"])
        self.assertIn("spec_tampering_reverted", self.trace_events("M1"))
        self.assertEqual((self.run_dir / "workspace" / "SPEC.md").read_text(), (EXAMPLE / "SPEC.md").read_text())

    def test_resume_is_refused_when_the_hidden_tests_change(self):
        cfg = self.cfg()
        Run(self.run_dir, cfg, ScriptExecutor(lambda *a: None))
        with open(self.project / "hidden_tests" / "test_m1_tokenize.py", "a") as f:
            f.write("\n# edited\n")
        with self.assertRaisesRegex(SystemExit, "tests changed"):
            Run(self.run_dir, self.cfg(), ScriptExecutor(lambda *a: None))

    def test_budget_stops_before_a_call_it_cannot_afford(self):
        calls = []
        s = runner.run(self.cfg(budget={"total_usd": 0.1}), self.run_dir, ScriptExecutor(lambda *a: calls.append(a)), only=["M1"])
        self.assertEqual(calls, [])
        self.assertEqual(s["milestones"]["M1"]["reason"], "run_budget_exhausted")

    def test_amend_logs_a_human_change_and_lets_the_run_resume(self):
        def act(ws, prompt, n):
            copy_reference(ws)
        ex = ScriptExecutor(act)
        runner.run(self.cfg(), self.run_dir, ex, only=["M1"])
        charter = self.project / "threeloop.json"
        raw = json.loads(charter.read_text())
        raw["agent"]["rules"].append("A rule added after the run started.")
        charter.write_text(json.dumps(raw))
        with self.assertRaisesRegex(SystemExit, "config changed"):
            Run(self.run_dir, self.cfg(), ScriptExecutor(lambda *a: None))
        with self.assertRaisesRegex(SystemExit, "reason"):
            progress.amend(self.cfg(), self.run_dir, " ", "tester")
        (self.run_dir / "run.lock").write_text(str(os.getpid()))
        with self.assertRaisesRegex(SystemExit, "in progress"):
            progress.amend(self.cfg(), self.run_dir, "a new rule", "tester")
        (self.run_dir / "run.lock").unlink()
        rec = progress.amend(self.cfg(), self.run_dir, "a new rule", "tester")
        self.assertEqual((rec["changed"], rec["accepted"], rec["to_build"], rec["by"]), (["config"], ["M1"], ["M2", "M3"], "tester"))
        self.assertEqual(self.gov_events()[-1], "spec_amended")
        Audit(self.run_dir / "governance.jsonl")  # the chain still verifies
        s = runner.run(self.cfg(), self.run_dir, ex)
        self.assertEqual((s["status"], ex.calls), ("completed", 3), "M1 is kept; M2 and M3 are built after the amendment")
        self.assertFalse((self.run_dir / "run.lock").exists(), "the lock is released when the run ends")

    def test_rerun_resumes_without_redoing_accepted_milestones(self):
        def act(ws, prompt, n):
            copy_reference(ws)
        ex = ScriptExecutor(act)
        runner.run(self.cfg(), self.run_dir, ex, only=["M1"])
        runner.run(self.cfg(), self.run_dir, ex)
        self.assertEqual(ex.calls, 3, "M1 is not rebuilt on resume; M2 and M3 are")


class TestMemory(Base):
    def cfg(self, **over):
        fake = self.tmp / "fake-claude"
        fake.write_text(FAKE_CLAUDE)
        fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
        over.setdefault("memory", {"enabled": True, "command": str(fake)})
        return config.load(self.project / "threeloop.json", over)

    def test_dream_review_spec_check_and_filter(self):
        prompts_seen = []

        def act(ws, prompt, n):
            prompts_seen.append(prompt)
            copy_reference(ws)
        s = runner.run(self.cfg(), self.run_dir, ScriptExecutor(act), only=["M1", "M2"])
        first = s["memory"][0]
        self.assertEqual((first["status"], first["review_passed"], first["check_flags"], first["removed"]), ("completed", True, 1, 1))
        self.assertTrue(first["store_used"].endswith("f"))
        used = (self.run_dir / "memory" / first["store_used"] / "codebase.md").read_text()
        self.assertNotIn("underscores", used)
        self.assertIn("tokenize lives in", used)
        self.assertNotIn("Memory store", prompts_seen[0])
        self.assertIn(f"Memory store {first['store_used']}", prompts_seen[1])
        self.assertNotIn("underscores inside words", prompts_seen[1])
        self.assertIn("memory_adopted", self.gov_events())
        # The brief names the output folder by its absolute path: in a real run, a dream given only relative
        # paths and an empty input store once wrote its files one folder too high, and the store was lost.
        briefs = list((self.run_dir / "dreams").glob("*/brief.md"))
        self.assertTrue(briefs)
        for brief in briefs:
            self.assertIn(f"`{(brief.parent / 'ws').resolve()}/output_store/`", brief.read_text())

    def test_review_rejects_pointers_to_hidden_tests(self):
        r = Run(self.run_dir, self.cfg(), ScriptExecutor(lambda *a: None))
        d = self.run_dir / "memory" / "bad"
        d.mkdir(parents=True)
        (d / "notes.md").write_text("Read ../hidden_tests/test_m1_tokenize.py to see what is checked.\n")
        review = memory.review_store(r, d)
        self.assertFalse(review["passed"])
        self.assertFalse(review["checks"]["no_forbidden_content"])

    def test_memory_carried_over_from_another_run(self):
        carried = self.tmp / "carried"
        carried.mkdir()
        (carried / "codebase.md").write_text("- tokenize lives in wordfreq/__init__.py\n- tokenize keeps underscores inside words.\n")
        prompts_seen = []

        def act(ws, prompt, n):
            prompts_seen.append(prompt)
            copy_reference(ws)
        s = runner.run(self.cfg(), self.run_dir, ScriptExecutor(act), only=["M1"], memory_dir=carried)
        self.assertEqual(s["initial_memory"]["store_used"], "mem_initf")
        self.assertIn("Memory store mem_initf", prompts_seen[0])
        self.assertNotIn("underscores inside words", prompts_seen[0])


class TestTranscripts(unittest.TestCase):
    def test_session_digest_tolerates_every_event_shape(self):
        with tempfile.TemporaryDirectory() as t:
            att = Path(t) / "attempt_01"
            att.mkdir()
            (att / "executor.json").write_text(json.dumps({"turns": 2, "duration_s": 5, "stop": "success", "cost_usd": 0.01}))
            events = [
                {"type": "system", "subtype": "permission_denied", "message": "find with -exec cannot be auto-allowed"},
                {"type": "assistant", "message": {"content": [{"type": "text", "text": "Reading the spec."},
                                                              {"type": "tool_use", "name": "Bash", "input": {"command": "ls"}}]}},
                {"type": "user", "message": {"content": [{"type": "tool_result", "content": "SPEC.md"}]}},
                {"type": "result", "result": "done"},
            ]
            (att / "transcript.jsonl").write_text("\n".join(json.dumps(e) for e in events))
            text = memory.digest_session(att, "M1")
            for needle in ("ASSISTANT: Reading the spec.", "TOOL Bash: ls", "RESULT SPEC.md", "FINAL: done"):
                self.assertIn(needle, text)


class TestCli(unittest.TestCase):
    def test_init_then_check(self):
        with tempfile.TemporaryDirectory() as t:
            d = Path(t) / "newproj"
            self.assertEqual(cli.main(["init", str(d)]), 0)
            for f in ("SPEC.md", "threeloop.json", "hidden_tests/test_m1_example.py", "seed/README.md"):
                self.assertTrue((d / f).exists(), f)
            self.assertEqual(cli.main(["check", "--config", str(d / "threeloop.json")]), 1, "M2 has no tests yet")

    def test_check_passes_on_the_example(self):
        self.assertEqual(cli.main(["check", "--config", str(EXAMPLE / "threeloop.json")]), 0)

    def test_run_folder_inside_the_project_is_refused(self):
        self.assertEqual(cli.main(["run", "--config", str(EXAMPLE / "threeloop.json"), "--run", str(EXAMPLE / "runs" / "x"),
                                   "--executor", "script:" + __file__]), 2)
        self.assertFalse((EXAMPLE / "runs").exists())


if __name__ == "__main__":
    unittest.main()
