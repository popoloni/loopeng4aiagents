# Three loops for your own project (generic controller, v2)

A governed, unattended build controller that you point at **your own** specification and tests. A coding
agent (Claude Code, headless) builds the software milestone by milestone, and the controller holds it to
hidden tests. Between milestones, the controller curates a memory of what the agent learned.

This is the generic version of the controller validated in **[*The Three Loops, Tested*](https://popoloni.github.io/articles/read/three-loops-tested/)**, the follow-up to
**[*Beyond the Loop: The Three-Loop Architecture for AI Agents*](https://popoloni.github.io/articles/read/three-loop-architecture-for-ai-agents/)**.
The experiment behind it ran on one game, SPARK RUN, and is published with all its logs in the
[article's companion folder](https://github.com/popoloni/articles/tree/main/Medium/261128_three_loops_tested). Here the
same loops are driven by a configuration file instead of being wired to that game. See the
[step-by-step guide](GUIDE.md) to apply them to your work.

| Loop | Job | Where it lives |
| --- | --- | --- |
| **L1, execution** | A headless coding agent (`claude -p`) edits the project in its own workspace | [`executor.py`](threeloop/executor.py) |
| **L2, progress control** | After every attempt it runs the hidden tests on a throwaway copy of the workspace. It retries with feedback the agent can act on and keeps the best verified state. It switches once to a repair strategy, then escalates to a human after two attempts without progress | [`progress.py`](threeloop/progress.py), [`verify.py`](threeloop/verify.py) |
| **L3, learning** | After every accepted milestone, a *dream* reads that milestone's sessions and the current memory, then writes a new memory store. A spec-consistency check lists contradictions, and plain code deletes them before the next milestone reads the memory | [`memory.py`](threeloop/memory.py), [`runner.py`](threeloop/runner.py) |

The book covers the material underneath this controller:
- chapter 1 for loop contracts and governance templates;
- chapter 3 for the economics;
- chapter 4 for the Ralph loop that L1 and L2 generalize;
- chapter 6 for choosing a loop.

## Quick start

Requires Python 3.10+ (standard library only). A real run also needs the
[Claude Code CLI](https://code.claude.com/docs/en/headless), signed in.

```sh
cd 3-loop

# 1. Offline tests of the controller: no model calls, about 10 seconds
python3 -B -m unittest discover -s tests -v

# 2. Check the worked example: spec, hidden tests and failure messages (no model calls)
python3 -m threeloop check --config examples/wordfreq/threeloop.json

# 3. Build the example with Haiku: 3 milestones, dreaming and spec check included
python3 -m threeloop run --config examples/wordfreq/threeloop.json --run ~/threeloop-runs/wordfreq-1

# 4. Read the result
python3 -m threeloop status --run ~/threeloop-runs/wordfreq-1
```

There are two worked examples:

- **[`examples/wordfreq/`](examples/wordfreq/)** is a small Python package and command line for counting
  words: three milestones and 15 hidden tests. It is cheap and quick. Command 3 was run before publication,
  and the observed result is in [VALIDATION.md](VALIDATION.md).
- **[`examples/example_spark_run/`](examples/example_spark_run/README.md)** builds SPARK RUN, the game
  behind the article, from an empty folder to the complete game: the classic 2D maze, the 3D view and the
  endless mode OVERFLOW, playable by keyboard and on a phone. In its last milestone the agent playtests the game
  it built on a simulated desktop and phone. 21 milestones and 174 hidden Playwright tests, extending the
  article's spec; it needs Node.js and Playwright.

To start your own project:

```sh
python3 -m threeloop init ~/my-project-loop     # SPEC.md, threeloop.json, hidden_tests/, seed/
```

Then follow the [guide](GUIDE.md): write the spec, write the hidden tests with messages an agent can act on,
connect your test runner, check, rehearse for free with a scripted executor, run.

## What you provide

| File | Role |
| --- | --- |
| `SPEC.md` | the human-owned contract: milestones as `### M1 — Title`, criteria as `- **AC-1.1** …` (both formats configurable) |
| `hidden_tests/` | tests the agent never sees, one file per milestone. Any runner that writes JUnit XML works: Python `unittest` (bundled runner), pytest, Jest, Go, Maven, Gradle |
| `seed/` | the starting workspace: existing code, or almost nothing |
| `threeloop.json` | the charter: test command, agent model, tools and rules, budgets, attempt limits, memory settings |

## The six v2 changes, and where they are

| Loop | v2 change (from the experiment) | In this controller |
| --- | --- | --- |
| L2 | Failure messages name the field the test reads and its preconditions | `threeloop check` lints the test sources and the messages; the [guide](GUIDE.md#3-write-the-hidden-tests-and-write-their-messages-as-prompts) shows how to write them |
| L2 | The agent also sees what the test did | the last lines of each failure's details (`progress.feedback_detail_lines`), with the test folder's location masked |
| L3 | Dream after every accepted milestone, with no arbitrary size cap | `memory.max_store_chars` is a 50,000-character sanity limit; `target_store_chars` only guides the dream |
| L3 | Spec-consistency check before memory is used; flagged lines are deleted by plain code | `memory.spec_check` (about $0.01 per check with Haiku) |
| L3 | Adoption gate on tasks that really fail, calibrated on A/A noise | not automated. A dreamed store is adopted after the review and the spec check, as validated end to end; [guide, step 12](GUIDE.md#12-decide-whether-memory-pays-on-your-project) shows how to measure before trusting it |
| L3 | Memory carried across runs on the same spec | `run --memory <store>`, which goes through the same review and check |

## Safeguards

- **Hidden tests.** They run on a throwaway copy of the workspace, never inside it. Their location is masked in
  the feedback.
- **Run folder.** It must be outside the project folder, so the agent's workspace is never next to the tests.
- **Spec protection.** The spec is copied into the workspace. If an attempt edits it, the copy is put back and
  the event is logged.
- **Frozen inputs.** The spec, the tests and the charter are hashed when a run starts, and a run refuses to
  resume if any of them changed. The one exception is a human decision: `threeloop amend --reason "…"` accepts the
  change for a stopped run and writes the old and new hashes, the reason and who approved it into the governance
  log. Accepted milestones stay accepted and are re-tested at every later verification; new milestones are built
  when the run resumes.
- **Budget.** The controller stops before an agent call the run budget cannot cover.
- **Audit trail.** Every decision goes into hash-chained logs: `governance.jsonl` and one `trace.jsonl` per
  milestone. Tool calls that touch paths outside the workspace are flagged in the trace.

**What these safeguards are not.** None of this is a sandbox. The agent runs the commands you allow on your
machine. Claude Code's own permissions are the only barrier between the agent and files outside its
workspace. Run unattended builds in a container, a VM or a dedicated account. The hash chain detects
accidental edits; it does not authenticate anyone.

## Files

```
threeloop/            the controller (python3 -m threeloop init | check | run | amend | status)
  config.py           threeloop.json: defaults, validation, frozen hashes
  spec.py             milestones and criteria from the spec
  verify.py           runs the hidden tests on a throwaway copy; JUnit XML or JSON reports
  junit_unittest.py   standard-library unittest runner that writes JUnit XML
  executor.py         Claude Code executor (waits out usage limits) and a scripted executor for rehearsals
  prompts.py          every word the agents read
  progress.py         L2: attempts, feedback, best state, repair strategy, escalation, budgets
  memory.py           L3: dreams, store review, spec check, deterministic filtering
  runner.py           a run: milestones in order, dreaming in between, final verification
  feedback.py         lint for failure messages and for assertions without messages
examples/wordfreq/    worked example: spec, charter, hidden tests, seed
examples/example_spark_run/   the complete SPARK RUN game, M1 → M21: spec, 174 Playwright tests, charter, two observed runs
tests/                offline tests (scripted agent, fake claude for dreams and checks)
GUIDE.md              step-by-step guide for your own project
VALIDATION.md         observed run with Haiku, with commands, versions and costs
```

## Limits

This controller generalizes a design that was validated on one project, with one model and small samples:
- Loop 2 took first-try success from 81% to 97% over 174 milestones built by Haiku.
- Memory halved the cost of real work.
- v2 completed 3 of 3 long runs.

The two examples add a small Python project and two complete builds of SPARK RUN by Haiku alone: the article's
spec (165 of 165 tests, $2.30) and the example's extended spec with the agent's own playtest (174 of 174, $3.03).
Treat all of it as a direction to test on your own work, not as a benchmark. The article's
["What this does not prove"](https://popoloni.github.io/articles/read/three-loops-tested/) section lists the
limits in detail.
