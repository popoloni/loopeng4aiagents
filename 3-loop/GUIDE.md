# Step-by-step guide: the three loops on your own project

This guide takes a project from nothing to a governed, unattended build with the generic controller in this
folder. It assumes you have read the [README](README.md). Every command runs from the `3-loop/` folder.

The controller can only be as good as the three things you give it: a spec, a set of hidden tests, and a
charter. Most of this guide is about writing those three well, because that is where the experiment behind
*The Three Loops, Tested* found every real failure.

## 0. Check that your work fits

The three loops suit work that can be cut into **milestones**, each with criteria that a program can
check. That includes libraries, command-line tools, services with an HTTP API, data pipelines and games with
a test hook. It suits less well:

- work whose acceptance is a matter of taste, such as visual design or prose;
- work with no automated check at all;
- tasks that need credentials, production data or network access during the tests.

If you cannot write a test for a criterion, the agent cannot be held to it. Move that criterion to human
review.

## 1. Scaffold a project folder

```sh
python3 -m threeloop init ~/my-project-loop
```

This creates:

```
my-project-loop/
  SPEC.md              the human-owned specification (a template)
  threeloop.json       the charter: tests, agent, budgets, memory
  hidden_tests/        the tests the agent never sees (one example)
  seed/                the starting workspace (existing code, or almost nothing)
```

The project folder is yours: keep it under version control. The agent never works in it. Each run copies the
seed into its own run folder and works there, while the hidden tests stay behind.

## 2. Write the spec as a contract

The agent reads `SPEC.md` in full on every attempt, and the dream and the spec check treat it as the only
authority. Write it for a capable reader with no context.

- **Open with the constraints that always hold:** language and version, allowed dependencies, where the code
  lives, which files the agent may create.
- **Cut the work into milestones** with headings such as `### M1 — Tokenizer`. Each milestone should be
  something an agent can finish in one sitting (a few hundred lines at most). Later milestones may build on
  earlier ones, and earlier ones stay in the regression scope.
- **Write each criterion as one testable sentence**, starting with `- **AC-1.1**`. Name the exact function,
  field, command or file, the input, and the expected output. Give an example whenever a rule has edge cases:
  *"an apostrophe between two letters stays inside the word: `tokenize("rock'n'roll")` returns
  `["rock'n'roll"]`"*.
- **Settle ambiguity in the spec, not in the tests.** If a test checks something the spec does not say, the
  agent can only guess.

The heading and criterion formats are regular expressions in `milestones.heading` and
`milestones.criterion`, if your spec already uses another style.

## 3. Write the hidden tests, and write their messages as prompts

The agent never sees the tests. When they fail, it sees only the failure message and a few lines of detail.
In the SPARK RUN experiment, four of five escalations came from one message that said *speed* when the test
read a field called `glitchSpeed`. The agent measured the speed, found it correct, and wrote "I cannot
reproduce the failure". Fixing that one sentence resolved the failure 8 times out of 8.

A failure message must say **what was called or read, with which input, what came back, what was expected,
and which criterion it checks**:

| Unhelpful | Actionable |
| --- | --- |
| `3 != 4` | `count('a b a')['a'] returned 3, expected 2 (AC-2.1)` |
| `catch-up triples the speed: expected 18, got 6` | `endless.glitchSpeed one tick after Spark is placed 30 rows north of the glitch: expected 18, got 6 (AC-14.2)` |
| `AssertionError` | `` `python3 -m wordfreq missing.txt` exited with status 1, expected 2 (AC-3.5) `` |

The rules that make this work:

- **One test file per milestone**, named so that a regular expression finds the milestone: `test_m1_tokenize.py`,
  `test_m2_count.py`. `verify.milestone_from` holds the expression; it is matched against each test's file,
  class and name.
- **Every assertion carries its own message.** In Python unittest, set `longMessage = False` and pass `msg`.
  In pytest, use `assert x == y, "…"`. In Jest, use a custom matcher message or a descriptive test name.
- **Name preconditions.** If a test puts the system in a special state first, the message must say so. A
  hidden precondition caused the fifth escalation in the experiment.
- **Keep the tests deterministic and offline.** Fix random seeds, avoid wall-clock time, never call the
  network.
- **Do not let the tests write into the workspace.** The controller runs them on a throwaway copy anyway, but
  temporary files belong in a temporary folder.

The worked example in [`examples/wordfreq/hidden_tests/`](examples/wordfreq/hidden_tests/) follows all of
these rules.

## 4. Connect your test runner

The controller needs a report in **JUnit XML**, which almost every test runner can write, or in a small JSON
format. Set the command in `verify.command`. These placeholders are filled in at run time:

| Placeholder | Value |
| --- | --- |
| `{python}` | the Python running the controller |
| `{unittest_runner}` | the bundled standard-library runner for Python `unittest` tests |
| `{tests}` | absolute path of the hidden tests folder |
| `{workspace}` | the throwaway copy of the workspace (also the working directory) |
| `{report}` | where the report must be written |
| `{milestones}` | the milestones in scope, comma-separated |

The same values are also available as environment variables `THREELOOP_WORKSPACE` and `THREELOOP_MILESTONES`.
Examples for common stacks follow (adapt the paths). The `unittest` and pytest commands were checked against
the worked example; the Jest and Go ones are illustrations.

```jsonc
// Python, standard library unittest (the default; no installation)
"command": ["{python}", "{unittest_runner}", "--tests", "{tests}", "--out", "{report}"]

// Python, pytest
"command": ["python3", "-m", "pytest", "{tests}", "-q", "-p", "no:cacheprovider", "--rootdir", "{workspace}",
            "-o", "junit_family=xunit1", "--junitxml={report}"]

// JavaScript, Jest (with jest-junit installed in the workspace)
"command": ["npx", "jest", "--rootDir", "{workspace}", "--roots", "{tests}", "--reporters=jest-junit"],
"env": {"JEST_JUNIT_OUTPUT_FILE": "{report}"}

// Go (with go-junit-report on the PATH), through a shell
"command": ["sh", "-c", "go test -v ./... 2>&1 | go-junit-report > {report}"]
```

Tests outside the workspace must still import the code under test. In Python, the working directory, which is
the workspace copy, comes first on the path. Other stacks may need a `--rootDir`, a module path, or a small
wrapper script in the tests folder.

If your runner cannot write JUnit, write `{"results": [{"id", "milestone", "pass", "message", "details"}]}`
yourself and set `"report": "json"`. A skipped test counts as failing, because the agent must not be able to
pass by skipping.

## 5. Prepare the seed and the workspace rules

- **`seed`** is copied into each new run's workspace. Use your existing code, a skeleton, or an almost empty
  folder.
- **`workspace_ignore`** lists folders that rollbacks leave alone and snapshots skip, such as `.git`,
  `node_modules`, `.venv` and caches. Dependencies installed by the agent survive a rollback; its code does
  not.
- **The spec is copied into the workspace as `SPEC.md`**, along with the files in `spec_extra`. If an
  attempt edits them, the controller puts them back and logs it.

## 6. Write the charter

`threeloop.json` is the operator's contract. Unknown keys are rejected, so a typo cannot silently switch a
safeguard off. The fields that matter most:

| Field | What to decide |
| --- | --- |
| `context` | one line that names the product, used in every prompt ("wordfreq, a small Python package …") |
| `agent.model` | `haiku` is cheap and was enough for the experiment; use a larger model for harder milestones |
| `agent.tools`, `agent.allowed_bash` | the smallest set that lets the agent build and test locally, e.g. `Bash(npm:*)`, `Bash(node:*)` |
| `agent.rules` | project rules of engagement: deliverable files, how to run the code, what not to touch |
| `agent.per_call_budget_usd` | the most one attempt may cost |
| `budget.total_usd` | the most the whole run may cost; the controller stops before a call it cannot afford |
| `budget.max_attempts_per_milestone` | 4 worked well; with `progress.plateau_limit` = 2, two attempts without progress trigger the repair strategy, then escalation |
| `progress.feedback_detail_lines` | how many lines of each failure's details the agent sees (0 to show messages only) |
| `memory.enabled`, `memory.spec_check` | dreaming and the spec check; both on is the validated v2 configuration |
| `memory.instructions` | what the dream should keep; the default favours a map of the code and recurring pitfalls |
| `memory.forbidden` | extra regular expressions a memory store must not contain (internal hostnames, secrets) |

**Bash permissions.** Claude Code matches each Bash call against the patterns in `agent.allowed_bash`. A
prefix rule such as `Bash(python3:*)` does not cover compound commands: chains with `&&` or `;`, heredocs,
or nested quotes. Those calls are refused, and the agent wastes turns. In the validation runs, the dream
learned this on its own. You can save the turns by adding a rule to `agent.rules`: *"Run one simple command
per Bash call; write scripts with the Write tool, then run them."*

## 7. Check before you spend anything

```sh
python3 -m threeloop check --config ~/my-project-loop/threeloop.json
```

`check` makes no model calls. It:

1. parses the spec and lists milestones and criteria;
2. runs the hidden tests on the seed and shows how many map to each milestone;
3. reports tests that map to no milestone, and milestones with no tests;
4. lints the test sources for assertions without their own message (Python tests);
5. lints the failure messages it saw, flagging ones too short, naming nothing, or bare comparisons.

Fix everything it reports until it prints `PASS`. The message lint is a heuristic: also read the messages it
does not flag, with the eyes of someone who cannot see the test.

## 8. Rehearse for free with a scripted executor

A scripted executor stands in for the agent at no cost. It lets you check the mechanics, such as rollbacks,
milestone mapping, the final verification and the run folder layout, before paying for a model:

```python
# act.py: copy a reference solution into the workspace, as an agent would
import shutil
def act(workspace, prompt, attempt):
    shutil.copytree("/path/to/reference/src", workspace / "src", dirs_exist_ok=True)
```

```sh
python3 -m threeloop run --config ~/my-project-loop/threeloop.json --run /tmp/rehearsal \
  --executor script:act.py --no-memory
```

If the reference solution does not reach `completed`, the problem is in the tests or the configuration, not in
the agent.

## 9. Make the first real run small and isolated

```sh
python3 -m threeloop run --config ~/my-project-loop/threeloop.json --run ~/threeloop-runs/first \
  --milestones M1 --budget 1
```

- **Keep the run folder outside the project folder.** The controller refuses a run folder inside it.
- **Isolate an unattended run.** The agent runs the commands you allowed on your machine. Use a container, a
  VM or a dedicated user account. Claude Code also loads your user settings, hooks and `CLAUDE.md`; a clean
  account gives you the conditions of the experiment.
- **Resume after an interruption** by running the same command again. A milestone already accepted is not
  rebuilt. An interrupted one restarts from its start state.

## 10. Read what happened

```sh
python3 -m threeloop status --run ~/threeloop-runs/first
```

| In the run folder | Read it for |
| --- | --- |
| `summary.json` | status, cost, attempts per milestone, memory log, final verification |
| `governance.jsonl` | the run's decisions in a hash-chained log: start, dreams, memory adopted or rejected, escalations |
| `episodes/M<n>/trace.jsonl` | every L2 decision in one milestone: attempts, progress, rollbacks, strategy switch |
| `episodes/M<n>/attempt_NN/` | `prompt.md` (exactly what the agent read), `transcript.jsonl`, `verify.json`, `executor.json` |
| `memory/<store>/` and `<store>f.check.json` | each memory store, and what the spec check removed from it and why |
| `product/` | the best verified state of the workspace at the end |

**Read the prompts.** `attempt_02/prompt.md` shows the feedback the agent acted on. If a person could not fix
the failure from that prompt, the agent cannot either.

## 11. Handle an escalation

An escalation means two attempts made no progress, even after the repair strategy. Do not raise the budget
first. Look for the cause around the agent:

1. **Read the failing messages in the last prompt.** Do they name the field and the precondition? If not,
   rewrite them (step 3).
2. **Read the criterion in the spec.** Is it ambiguous, or contradicted by another one? Fix the spec.
3. **Read the transcript.** If the agent wrote "I cannot reproduce", it was probably measuring something other
   than what the test reads.
4. **Never weaken a test to get a pass.** If the test is wrong, fix it and record why.

Changing the spec, the tests or the charter changes their hashes, so the run refuses to resume. That is
deliberate: nobody, including you, can move the goalposts of a run without it showing. You then have two ways on.

**Amend the run.** Use this when you, the owner of the spec, decide the change, for example a rewritten failure
message, a corrected criterion or a new milestone:

```sh
python3 -m threeloop amend --config ~/my-project-loop/threeloop.json --run ~/threeloop-runs/first \
  --reason "AC-4.2's message now names the field it reads" --by "your name"
python3 -m threeloop run --config ~/my-project-loop/threeloop.json --run ~/threeloop-runs/first
```

`amend` refuses a run that is still in progress, and an amended spec that drops a milestone the run has already
accepted. It writes a `spec_amended` event into `governance.jsonl` with the old and new hashes, the reason and the
approver. Accepted milestones stay accepted, and every later verification re-runs their tests. An escalated
milestone is reopened, and milestones the spec adds are built when the run resumes.

**Or start a new run and carry the memory over**, when you want a clean record:

```sh
python3 -m threeloop run --config ~/my-project-loop/threeloop.json --run ~/threeloop-runs/second \
  --memory ~/threeloop-runs/first/memory/<last store used>
```

The carried store goes through the same review and spec check as a fresh dream.

## 12. Decide whether memory pays on your project

In the experiment, dreamed memory halved the agent cost of real work. Dreaming and checking cost about as much
as they saved over seven small milestones. Before you trust it on your project:

- **Measure the noise first.** Run the same milestones twice with `--no-memory`. In the experiment, one pair
  of identical runs could differ in cost by a factor of 0.26 to 3.8.
- **Then compare with memory**, on milestones that still need real work. Already-solved milestones measure
  reading habits, not learning.
- **Look at what the memory says.** The useful part is usually a map of where things live in the code. If the
  spec check keeps removing lines, read them: the dream may be learning something the spec should say more
  clearly.

The controller adopts a dreamed store automatically once it passes the review and the spec check; that is the
configuration validated end to end. A paired adoption gate, like the one in chapter 1's governance templates,
belongs on top of this for changes that matter. Base its threshold on the noise you measured.

## 13. Grow it

- **Larger projects.** More milestones, and a seed that is the real repository at a tagged commit.
- **Continuous integration.** Run `check` on every change to the spec or the tests, and run the controller
  nightly on a branch.
- **Other agents.** `ClaudeExecutor` in `threeloop/executor.py` is the only place that knows about Claude
  Code. An executor is any object with `run(prompt, workspace, out) -> dict`.
- **Prompts.** All the words the agents read are in `threeloop/prompts.py`. Change them in one place and
  record why.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| `check`: tests map to no milestone | the file names do not match `verify.milestone_from`; rename them or change the expression |
| `verifier_error: no test report written` | the verify command failed before writing the report; read `attempt_NN/verify_log.txt` |
| Every attempt fails with an import error | the tests cannot import the workspace code; check the working directory and import paths (step 4) |
| `boundary_flags` in a trace | the agent touched a path outside its workspace; read the transcript and tighten `agent.tools` |
| Memory always rejected | the dream wrote a path outside the workspace or a reference to the tests folder; see `governance.jsonl` |
| `Refusing to resume: tests changed` | you edited the tests, spec or charter during a run; start a new run (step 11) |
| `permission_denials` above 0 in `executor.json` | the agent tried a command outside `agent.allowed_bash`, often a compound one; see the Bash permissions note in step 6 |
| A usage limit is hit | the controller waits for the reset and retries the same call; nothing is lost |
