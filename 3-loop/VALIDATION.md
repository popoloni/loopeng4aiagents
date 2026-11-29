# Validation: observed runs with Haiku

On 29 November 2026 the worked example, [`examples/wordfreq/`](examples/wordfreq/), was built four times by
real Claude Haiku agents through the generic controller.
- **Project:** three milestones and 15 hidden tests.
- **Tools:** Claude Code 2.1.332 with model `claude-haiku-5-5`, Python 3.13, Linux.
- **Offline tests:** before and after the runs, `python3 -B -m unittest discover -s tests` passed 21 of 21 (22 since the `amend` command was added).

These are observations from one small project, recorded so that you know what a run looks like and what it
costs. They are not a benchmark. A larger run, the complete SPARK RUN game built by Haiku from an empty folder,
is recorded in the [SPARK RUN example](examples/example_spark_run/README.md#observed-with-the-generic-controller). The evidence for the design is the SPARK RUN experiment in
[*The Three Loops, Tested*](https://popoloni.github.io/articles/read/three-loops-tested/).

## Runs

| Run | Command (from `3-loop/`) | What it exercises |
| --- | --- | --- |
| A | `python3 -m threeloop run --config examples/wordfreq/threeloop.json --run ~/threeloop-runs/haiku-1` | the default configuration: all three loops, dreaming and spec check |
| B | the same, on a copy of the example with `agent.per_call_budget_usd` = 0.004 | agent sessions cut short by their budget |
| C | `… --run ~/threeloop-runs/haiku-3-carry --memory ~/threeloop-runs/haiku-1/memory/mem_6b4f3db4a1d6bf0f` | memory carried over from run A |
| D | a copy with `agent.per_call_budget_usd` = 0.002, run with `--no-memory` | Loop 2 alone, under a budget tight enough to make attempts fail |

## Results

| Run | Outcome | Attempts M1 / M2 / M3 | Final tests | Agent | Dreams | Spec checks | Total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | completed | 1 / 1 / 1 | 15 / 15 | $0.024 | $0.021 | $0.010 | **$0.055** |
| B | completed | 1 / 1 / 1 | 15 / 15 | $0.013 | $0.017 | $0.007 | **$0.037** |
| C | completed | 1 / 1 / 1 | 15 / 15 | $0.023 | $0.025 | $0.011 | **$0.059** |
| D | completed | 3 / 3 / 1 | 15 / 15 | $0.017 | — | — | **$0.017** |

Costs are the API-equivalent figures that Claude Code reports for each call; they are summed in each run's
`ledger.jsonl`. Every governance log and milestone trace of the four runs verifies as an unbroken hash chain.

## What each run showed

**A. The three loops, end to end.**
- **Milestones.** Haiku built each milestone on the first attempt.
- **Dreams.** After each accepted milestone a dream wrote a new memory store. The stores grew from 2.1 to
  6.1 KB in three files: `codebase.md`, `pitfalls.md` and `workflow.md`.
- **Spec check.** It found no contradictions, so the stores were used unchanged.
- **The final memory.** It held a map of the package (which function lives in which module), the
  easy-to-misread rules of the spec, and a lesson the controller had not been told: the agent's
  compound shell commands (`&&`, heredocs, nested quotes) were refused by the Bash permission rules, so the
  agent should write scripts with the Write tool and run one simple command per call. The
  [guide](GUIDE.md#6-write-the-charter) now passes this on.
- **A bug found and fixed.** The first launch of run A stopped after M1 on a bug in the session digest: a
  `system` event whose `message` is a string, not an object. It was fixed and covered by a test
  (`TestTranscripts`). Running the same command again resumed the run: M1 was not rebuilt, and the dream for
  M1 ran.
- **Boundary flags.** In M2 and M3 the trace flagged files written to Claude Code's own scratchpad in `/tmp`,
  outside the workspace. Temporary folders are excepted from that flag since then; mentions of the hidden
  tests' location are still flagged anywhere.

**B. Acceptance comes from the verifier, not from the agent.** The sessions for M2 and M3 stopped with
`error_max_budget_usd`, the agent's own failure signal. The code was already complete, the hidden tests
passed, and both milestones were accepted. The reverse holds as well: an agent's "done" never accepts a
milestone.

**C. Memory carried over.**
- **Adoption.** The store from run A went through the same review and spec check as a fresh dream, with no
  contradictions found, and was adopted before M1.
- **Prompts.** Each prompt carried it, and the dreams kept extending it, to 7.2–7.5 KB.
- **No saving here.** Costs did not fall compared with run A. These milestones take Haiku one attempt and
  about a cent, so there is nothing for a map of the code to save. In the experiment, memory paid off on
  milestones that needed real work.

**D. Loop 2 at work.** With $0.002 per call, every session was cut short by its budget.

| Milestone | Attempt 1 | Attempt 2 | Loop 2 decision | Attempt 3 (repair) |
| --- | --- | --- | --- | --- |
| M1 | 0 / 5 | 0 / 5, no progress | restore best state, switch to repair | **5 / 5, accepted** |
| M2 | 5 / 9 | 5 / 9, no progress | restore best state, switch to repair | **9 / 9, accepted** |
| M3 | 15 / 15, accepted | | | |

A single attempt per milestone would have accepted only M3. With Loop 2, all three milestones were accepted
for $0.017.

## What these runs do not cover

- **Escalation with a real model.** No run escalated. Escalation, the repair strategy under stagnation,
  rollbacks after a worse attempt, spec-tampering reversion and the budget stop are covered by the offline
  tests with a scripted agent (`tests/test_threeloop.py`).
- **A spec check that removes lines.** It never flagged a contradiction with a real model here. It did in the
  [SPARK RUN example](examples/example_spark_run/README.md#observed-with-the-generic-controller), where it deleted
  17 lines from 10 of 18 stores in one complete build and 25 lines from 12 of 21 in the other. Its filtering is also covered offline with a fake model.
- **Other test runners.** The default `unittest` runner was used in the runs. The pytest command in the
  [guide](GUIDE.md#4-connect-your-test-runner) was checked offline against the example: 0 of 15 tests passed
  on an empty workspace, 15 of 15 on the reference solution, and every test mapped to its milestone. The Jest
  and Go commands are illustrations, not tested here.
- **An adoption gate.** None is automated (see the [README](README.md#the-six-v2-changes-and-where-they-are)).

## Reproduce

Run A is the third command of the [quick start](README.md#quick-start). Runs B and D change one number in a
copy of the example's `threeloop.json`. Keep the copy outside `3-loop/` and the run folder outside the copy.
Your costs and attempt counts will differ: the agent is a stochastic model.
