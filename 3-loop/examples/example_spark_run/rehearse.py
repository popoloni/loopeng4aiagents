"""Scripted executor for a free rehearsal of the SPARK RUN example (no model calls).

It copies a finished SPARK RUN build into the workspace on every attempt, as an agent would, so you can check
the wiring (test runner, milestone mapping, run folder) before paying for a model. Point SPARK_GAME at a
finished build that meets this spec, such as observed/run-2/game/ in this folder:

  SPARK_GAME=examples/example_spark_run/observed/run-2/game python3 -m threeloop run --config examples/example_spark_run/threeloop.json \
    --run /tmp/spark-rehearsal --executor script:examples/example_spark_run/rehearse.py --no-memory
"""
import os
import shutil
from pathlib import Path


def act(workspace: Path, prompt: str, attempt: int) -> None:
    game = Path(os.environ["SPARK_GAME"])
    shutil.copy2(game / "index.html", workspace / "index.html")
    for folder in ("css", "js", "playtest"):  # playtest/: the M21 deliverables, when the build has them
        if (workspace / folder).exists():
            shutil.rmtree(workspace / folder)
        if (game / folder).exists():
            shutil.copytree(game / folder, workspace / folder)
