# SPARK RUN with the generic controller

This folder builds SPARK RUN, the game behind
[*The Three Loops, Tested*](https://popoloni.github.io/articles/read/three-loops-tested/), from an empty folder
to the complete game: the classic 2D maze, the 3D view and the endless mode OVERFLOW. A Haiku agent does all of
the building, milestone by milestone, under the generic three-loop controller. The folder holds the article's spec
and its 165 hidden Playwright tests, with the corrected AC-14.2 message used by three-loop v2. Three additions
came after the first build ([below](#additions-to-the-articles-spec-v13-and-v14)):
- on-screen controls for playing on a phone;
- 3D sprites with the same shapes as in 2D;
- M21, a playtest in which the agent plays the game it built on a simulated desktop and a simulated phone.

That makes 21 milestones and 174 hidden tests.

SPARK RUN is an original browser arcade maze game in vanilla JavaScript. OVERFLOW, its endless mode, is inspired
by *Pac-Man 256*, but uses none of that game's names, characters, art, maze, sounds or text.

## What is here

| Path | Content |
| --- | --- |
| `spec/SPEC.md` | the specification (SDD v1.4): 21 milestones, 174 acceptance criteria. The agent reads it on every attempt |
| `spec/maze.txt`, `spec/chunks.json` | the classic maze and the OVERFLOW chunk templates, read by the tests. Both also appear verbatim in `SPEC.md`; they are listed in `spec_extra`, so they are frozen with the spec and copied into the workspace |
| `acceptance/` | the 174 hidden tests and their runner (`run.mjs`), which writes the JSON report the controller reads |
| `threeloop.json` | the charter: all 21 milestones, from an empty workspace |
| `rehearse.py` | a scripted executor for a free rehearsal that copies a finished build into the workspace |
| `observed/` | what the [recorded runs](#observed-with-the-generic-controller) produced. `run-2/` is the build of this spec, `run-1/` the earlier build of the article's spec. Each holds the game (`game/`, open `index.html` to play), the memory at the end, `summary.json`, the cost ledger and the hash-chained governance log |

The spec builds the game in three parts, then has the agent playtest it:

| Milestones | Part | Hidden tests |
| --- | --- | --- |
| M1–M6 | the classic game in 2D: the maze, Spark, the four drones, overloads, levels, the title screen, audio, keyboard and touch controls, accessibility | 80 |
| M7–M12 | the 3D view: three cameras (top-down, chase and first person), the scene with sprites in their 2D shapes, the visuals, performance | 39 |
| M13–M20 | OVERFLOW: the endless maze, the glitch, endless drones, chains, power-ups, its own start button | 51 |
| M21 | the playtest: the agent plays the finished game on a simulated desktop and a simulated phone, looks at the screenshots, reports and fixes | 4 |

The charter uses the article's v2 settings:

| Setting | Value |
| --- | --- |
| model | Haiku, for the agent, the dreams and the spec checks |
| budget per call | $1 |
| attempts per milestone | at most 4 |
| strategy | a switch to repair after 2 attempts without progress, then escalation |
| dreams | after every accepted milestone, with a 50,000-character sanity limit, a 10,000-character target and 8 files |
| spec check | before every use of the memory |

On top of these, the charter caps the whole run at $15.

## Requirements

Python 3.10+ and the Claude Code CLI, as for the controller. In addition, the tests and the agent's own
checks need Node.js 18+ and Playwright with Chromium, both resolvable from any folder:

```sh
npm install -g playwright
npx playwright install chromium
export NODE_PATH="$(npm root -g)"     # in the shell that runs the controller
```

Run one SPARK RUN build at a time on a machine. Some criteria measure timing and frame rate (AC-1.10, M12),
and parallel builds compete for the CPU.

## Build the complete game

From the `3-loop/` folder:

```sh
python3 -m threeloop check --config examples/example_spark_run/threeloop.json
python3 -m threeloop run --config examples/example_spark_run/threeloop.json --run ~/threeloop-runs/spark-1
python3 -m threeloop status --run ~/threeloop-runs/spark-1
```

- **`check`** makes no model call. It lists the 21 milestones and runs the hidden tests on the empty workspace:
  0 of 174 pass, and it ends with `PASS`.
- **`run`** builds M1 to M21 in order. After each accepted milestone a dream updates the memory, and the spec
  check cleans it before the next milestone reads it. [Run 2](#observed-with-the-generic-controller) cost
  $3.03 and took about 2 h 50 min, 15 minutes of which went to waiting out a usage limit.
- **The game** is in `~/threeloop-runs/spark-1/product/` when the run ends. Open its `index.html` in a browser.
  On a computer, Enter starts the classic maze, E starts OVERFLOW, V toggles the 3D view and C changes the camera.
  On a phone, use the on-screen buttons and the d-pad. The agent's playtest is in its `playtest/` folder.

If the run is interrupted, the same `run` command resumes it from the last accepted milestone. An escalation stops
the run: `status` and the milestone's `trace.jsonl` show what kept failing. In the article, every escalation
pointed at a test message that did not name the field the test reads. [Step 3 of the guide](../../GUIDE.md#3-write-the-hidden-tests-and-write-their-messages-as-prompts)
shows how to fix one. The spec, the tests and the charter are frozen by hash when a run starts. To change them
for a run, a human amends it with `threeloop amend --reason "…"`, which the governance log records
([guide, step 11](../../GUIDE.md#11-handle-an-escalation)); otherwise, start a new run folder.

## Rehearse for free

`rehearse.py` stands in for the agent and copies a finished build of this spec into the workspace, such as the
game of run 2 with its playtest. It checks the test runner, the milestone mapping and the run folder without any
model call:

```sh
SPARK_GAME=examples/example_spark_run/observed/run-2/game \
python3 -m threeloop run --config examples/example_spark_run/threeloop.json \
  --run /tmp/spark-rehearsal --executor script:examples/example_spark_run/rehearse.py --no-memory
```

## Additions to the article's spec (v1.3 and v1.4)

The first complete build ([run 1](#observed-with-the-generic-controller)) passed all of the article's 165 tests. Playing
it showed gaps that no test covered: on a phone the game could not be started, the 3D view drew every sprite as
a circle, and the game made no sound. The spec now closes them in two steps.

**v1.3: two new requirements**, each with hidden tests:

| Criterion | Milestone | Requirement |
| --- | --- | --- |
| AC-6.15 | M6 | `#start-classic` and `#continue` buttons in the overlay, at least 44×44 CSS px, do what Enter does on the title and on game over; the keyboard keeps working |
| AC-6.16 | M6 | on a 390×844 touch screen, a whole game by tapping alone: start, steer with the d-pad, pause and resume, back to the title, with every control inside the viewport |
| AC-9.8 | M9 | in 3D, Spark is a rounded square, drones are hexagons and cores are diamonds, as in 2D |
| AC-16.7 | M16 | the endless drones are hexagons in 3D too |
| AC-19.7 | M19 | a `#start-endless` button starts OVERFLOW, also on a phone |

The spec text is in sections 9.1, 9.3, 13.5, 14.8 and 14.9, marked v1.3. Bits and the bonus also get their shapes
in 3D (squares and circles), without a test of their own: at their size, a few pixels, a shape test would be
unreliable.

**v1.4: M21, the playtest** (section 15). The model that built the game plays it, as a player would. It writes
`playtest/play.js`, a Playwright script that plays two real-time sessions:
- **Desktop:** 1440×900, keyboard only.
- **Phone:** 390×844, taps only.

Each session plays the classic game in 2D and 3D, pauses, plays OVERFLOW until the glitch ends it, and returns
to the title. The script saves twelve screenshots and a `report.json` of what it measured: score, distance, phases,
views, Web Audio sounds actually started, and errors. The agent then looks at the screenshots, writes
`playtest/REPORT.md` with what it found, and fixes the game.

| Criterion | What the hidden test checks |
| --- | --- |
| AC-21.1 | the test runs `node playtest/play.js --out <dir>` itself, so the report cannot be written in advance: status 0 within 150 s, both sessions, twelve PNG screenshots of the right proportions |
| AC-21.2 | the report shows real play in both sessions: score, distance, game over and back to the title, 2D and 3D, sounds started, no errors. The state recorded with each screenshot matches its moment, and sampled pixels show the 2D and 3D game |
| AC-21.3 | `REPORT.md` has its four sections (Desktop, Phone, Problems found, Fixes) and cites at least six screenshots |
| AC-21.4 | an independent real-time playthrough by the operator's bot, by keyboard on the desktop and by taps on the phone: the game starts, scores, shows and draws 3D, pauses, runs OVERFLOW to game over, returns to the title, and starts Web Audio sounds (9.4), without errors |

Before any run, every new test was checked both ways. On the run-1 game they fail, with messages that say what is
missing; AC-21.4 reports, for example, that no Web Audio sound was ever started. On a reference build that adds
the buttons, the shapes, the sound fix and a playtest they pass, together with the rest of the suite.

## How this differs from the article

The article never built the whole game in one run. Its starting point was built in two runs, and every
experiment started from that 3D game:
- `build-01` built the classic game (M1–M6) with **Claude Opus**, one attempt per milestone, for $5.78;
- `stress-3d` added the 3D view (M7–M12) with Haiku, one attempt per milestone, for $0.35.

The experiments, including the three v2 runs, then built OVERFLOW (M13–M20) with Haiku. Their logs are in the
article's [evidence folder](https://github.com/popoloni/articles/tree/main/Medium/261128_three_loops_tested/evidence).

This example builds all 21 milestones with Haiku in one run, under the v2 settings. The controller logic is the
same as the article's: the same retry, rollback, repair and escalation rules, and the same dream, review, spec
check and filter. These details differ:

| Detail | Article's harness | This example |
| --- | --- | --- |
| Prompts | written for SPARK RUN in `loop.py` | the generic prompts in `threeloop/prompts.py`, with SPARK RUN's specifics in `agent.rules`. There is one new rule, from the validation of the generic controller: one simple command per Bash call |
| Verification | in the agent's workspace, one at a time behind a lock | on a throwaway copy of the workspace |
| Files in the workspace | `SPEC.md` only | `SPEC.md`, `maze.txt` and `chunks.json`, whose content `SPEC.md` already contains |

## Observed with the generic controller

Recorded on 29 November 2026 with Claude Code 2.1.332, `claude-haiku-5-5`, Python 3.13, Node 22, Linux. Two
runs, each from an empty workspace to the complete game; their output is in [`observed/`](observed/).

| | Run 2: this spec | Run 1: the article's spec |
| --- | --- | --- |
| Spec | v1.3, amended to v1.4 during the run (M21 added) | the article's, 20 milestones |
| Outcome | completed: 21 of 21 milestones accepted, no escalation | completed: 20 of 20 accepted, no escalation |
| Final verification | **174 of 174** hidden tests pass | 165 of 165 |
| Accepted on the first attempt | 17 of 21 | 17 of 20 |
| Cost | **$3.03**: agent $2.36, dreams $0.35, spec checks $0.33 | $2.30: agent $1.65, dreams $0.38, spec checks $0.27 |
| Wall time | about 2 h 50 min, in two parts (below) | 1 h 54 min |
| Audit trail | the governance log and all 21 milestone traces verify as unbroken hash chains | the same, 20 traces |

### Run 2: the complete game on this spec

| Milestones | Accepted on the first attempt | Agent cost |
| --- | --- | --- |
| M1–M6, the classic game, with the touch controls | 6 of 6 | $0.44 |
| M7–M12, the 3D view, with the 2D shapes | 6 of 6 | $0.28 |
| M13–M20, OVERFLOW | 5 of 8; the other 3 on the second attempt | $1.33 |
| M21, the playtest | on the third attempt | $0.15 |

<details>
<summary>Every milestone of run 2</summary>

| Milestone | Attempts | Tests passed after attempt 1 | Agent cost |
| --- | --- | --- | --- |
| M1 Foundation | 1 | 12 / 12 | $0.193 |
| M2 Spark | 1 | 24 / 24 | $0.031 |
| M3 Drones | 1 | 41 / 41 | $0.045 |
| M4 Overload | 1 | 52 / 52 | $0.047 |
| M5 Progression | 1 | 64 / 64 | $0.033 |
| M6 Shell, audio, input and accessibility | 1 | 80 / 80 | $0.090 |
| M7 3D shell | 1 | 87 / 87 | $0.126 |
| M8 Projection and camera | 1 | 94 / 94 | $0.031 |
| M9 Static scene | 1 | 102 / 102 | $0.046 |
| M10 Dynamic visuals | 1 | 108 / 108 | $0.032 |
| M11 Shell integration | 1 | 114 / 114 | $0.022 |
| M12 Performance and soak | 1 | 119 / 119 | $0.020 |
| M13 Endless world | 2 | 123 / 126: AC-13.4, AC-13.5, AC-13.6 | $0.409 |
| M14 The glitch | 1 | 132 / 132 | $0.029 |
| M15 Endless drones | 2 | 133 / 139: AC-15.1 to AC-15.5, AC-15.7 | $0.481 |
| M16 Endless views | 1 | 146 / 146 | $0.154 |
| M17 Chains and the overflow | 1 | 151 / 151 | $0.036 |
| M18 Power-ups | 1 | 158 / 158 | $0.114 |
| M19 Endless shell | 2 | 164 / 165: AC-13.7 (a regression) | $0.081 |
| M20 Endless integration | 1 | 170 / 170 | $0.026 |
| M21 Playtest | 3 | 171 / 174: AC-21.1, AC-21.2, AC-21.3 | $0.151 |

The agent costs add up to $2.20. The other $0.16 is an M18 attempt lost when the run was stopped (below).
</details>

What run 2 showed:
- **The new requirements came at no visible cost.** The touch controls (M6), the 3D shapes (M9, M16) and the
  OVERFLOW button (M19) all passed their new tests on the first attempt, together with every earlier test.
- **Loop 2 caught a regression.** M19's first attempt broke AC-13.7, the requirement that a classic game after an
  endless one behaves as in a fresh page. Every verification re-runs all earlier tests, so the failure showed at
  once, and the second attempt fixed it.
- **M21: the agent played its own game.** Its first attempt played both sessions correctly, but wrote the report
  and the screenshots in its own format, so AC-21.1 to AC-21.3 failed on structure. In the second attempt the
  agent fixed some of that, but the number of passing tests did not move, so Loop 2 kept the first state. The
  third attempt followed section 15 exactly and passed. Only in that attempt did the agent open its screenshots
  (8 of them) instead of only counting their colours. Its [`REPORT.md`](observed/run-2/game/playtest/REPORT.md)
  records two observations of its own: on the phone the 3D view is short, because it shares the screen with the
  HUD and the d-pad, and in OVERFLOW the top row sits right under the HUD. It changed no game code: the
  independent playthrough (AC-21.4) had passed from the first attempt, with sound on both devices.
- **The spec was amended during the run, through the controller.** At M18 the session's 2-hour limit for
  background processes stopped the run, after M17 had been accepted. While it was stopped, the owner's request
  to add M21 was applied with `threeloop amend`. Its `spec_amended` event in `governance.jsonl` records the old
  and new hashes of the spec, the tests and the charter, the reason and the approver. The same `run` command then
  restarted M18 from its saved start state and went on to M21. The two parts lasted about 2 h 00 min and 50 min.
  The first part includes a 15-minute wait for a usage-limit reset during M2, which the executor waited out on
  its own.
- **The memory fix held.** Every dream wrote a valid store, including the first ones, which run 1 had lost. Twenty
  of 21 stores were adopted. The spec check deleted 25 lines from 12 of them. The last store, after M21, was
  rejected because it had 9 files against a limit of 8; no milestone was left to read it.
- **Boundary flags.** In M15 the agent tried twice to write a probe script into the run folder, outside its
  workspace. Claude Code's permissions refused both, and the controller flagged them in the trace.

### Run 1: the article's spec

<details>
<summary>Every milestone of run 1</summary>

| Milestone | Attempts | Tests passed after attempt 1 | Agent cost |
| --- | --- | --- | --- |
| M1 Foundation | 1 | 12 / 12 | $0.143 |
| M2 Spark | 1 | 24 / 24 | $0.032 |
| M3 Drones | 1 | 41 / 41 | $0.030 |
| M4 Overload | 1 | 52 / 52 | $0.033 |
| M5 Progression | 1 | 64 / 64 | $0.036 |
| M6 Shell, audio, input and accessibility | 1 | 78 / 78 | $0.041 |
| M7 3D shell | 1 | 85 / 85 | $0.086 |
| M8 Projection and camera | 1 | 92 / 92 | $0.018 |
| M9 Static scene | 1 | 99 / 99 | $0.057 |
| M10 Dynamic visuals | 1 | 105 / 105 | $0.047 |
| M11 Shell integration | 1 | 111 / 111 | $0.024 |
| M12 Performance and soak | 1 | 116 / 116 | $0.030 |
| M13 Endless world | 2 | 120 / 123: AC-13.4, AC-13.5, AC-13.6 | $0.286 |
| M14 The glitch | 1 | 129 / 129 | $0.045 |
| M15 Endless drones | 2 | 135 / 136: AC-15.3 | $0.240 |
| M16 Endless views | 2 | 141 / 142: AC-16.2 | $0.163 |
| M17 Chains and the overflow | 1 | 147 / 147 | $0.021 |
| M18 Power-ups | 1 | 154 / 154 | $0.247 |
| M19 Endless shell | 1 | 160 / 160 | $0.030 |
| M20 Endless integration | 1 | 165 / 165 | $0.042 |
</details>

What run 1 showed:
- **The classic game came first and cheap.** The agent reads the whole spec on every attempt. Its first attempt
  at M1 wrote most of the classic game, about 1,200 of the 1,400 lines of JavaScript it had at M6, for $0.14. M2–M6
  then cost $0.03–$0.04 each. For context, the article's first build of M1–M6, with Claude Opus and the article's
  own harness, cost $5.78.
- **Loop 2 did its job on OVERFLOW.** M13, M15 and M16 failed 3, 1 and 1 tests on the first attempt; each passed
  on the second. M14, where every stall in the article happened, passed on the first attempt, AC-14.2 included.
- **The spec check removed real errors.** It deleted 17 lines from 10 of the 18 stores it checked. Among them:
  - "Spark may reverse at any point, but at a tile centre the reverse neighbour must be walkable": the spec says
    Spark reverses immediately, anywhere;
  - "Returning and entering drones target `GATE_EXIT` (13,10)": entering drones go to the dock centre, (13, 13);
  - "A second core resets overload to 420 ticks": the duration depends on the level (table 8.3).

  As in the article, a few flags were stricter than needed, for example a note on a naming clash in the code.
- **The first two dreams were lost.** With an empty memory and only relative paths in their brief, the dreams
  after M1 and M2 wrote their files one folder above the output folder, where Claude Code's permissions refused
  them. The review rejected the empty stores, so M2 and M3 ran without memory. The brief now names the output
  folder by its absolute path (and an offline test covers it); run 2 confirms the fix.
- **Passing every test was not the same as being finished.** The game in `observed/run-1/game/` is silent: its
  `app.js` installs the sound player as `hooks.sfx`, while the simulation calls `hooks.onSfx`. It cannot be started
  on a phone, and its 3D sprites are all circles. No test of the article's spec checked any of this, which is
  what v1.3 and v1.4 add. The article reports the same pattern: tests are the spec's shadow, not the spec.

These are the results of one run each. Your attempt counts and costs will differ: the agent is a stochastic model.

### Rehearsal

The [free rehearsal](#rehearse-for-free) with run 2's game, `observed/run-2/game/`, completed in 20 minutes for
$0. All 21 milestones were accepted on the first scripted attempt, including M21, whose hidden tests ran the
game's own playtest and the independent playthrough, and the final verification passed 174 of 174 tests.
