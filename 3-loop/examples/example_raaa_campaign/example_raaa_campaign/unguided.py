"""Condition A: one unguided Haiku call builds the whole spec. No hidden tests, no retries, no memory, no controller.

    python3 unguided.py WORKSPACE_DIR            (created; SPEC.md and the seed are copied in)

Uses the controller's own Claude Code executor so that the model, tools and permissions are identical to condition B.
"""
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent))
from threeloop.config import load  # noqa: E402
from threeloop.executor import ClaudeExecutor  # noqa: E402

PROMPT = """You are building pubgate, a small Python library, from the specification in SPEC.md in your working directory.
Implement every milestone (M1 to M5) and every acceptance criterion. SPEC.md is the authoritative contract; never modify it.
No one will give you test results or a second attempt: check your own work with python3 -c '...' before you finish, and do
not leave scratch files in the workspace. Reply with a short summary when you are done.
"""


def main(argv):
    ws = Path(argv[0]).resolve()
    ws.mkdir(parents=True, exist_ok=False)
    cfg = load(HERE / "threeloop.json")
    shutil.copy2(HERE / "SPEC.md", ws / "SPEC.md")
    for f in (HERE / "seed").iterdir():
        shutil.copy2(f, ws / f.name)
    out = ws.parent / (ws.name + ".call")
    out.mkdir()
    agent = dict(cfg["agent"], per_call_budget_usd=1.0, per_call_timeout_s=1500)
    res = ClaudeExecutor(agent).run(PROMPT + "\n" + "\n".join(f"- {r}" for r in agent["rules"]), ws, out)
    (ws.parent / (ws.name + ".result.json")).write_text(json.dumps(res, indent=1))
    print(json.dumps({k: res[k] for k in ("ok", "cost_usd", "turns", "duration_s")}))


if __name__ == "__main__":
    main(sys.argv[1:])
