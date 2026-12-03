# Pre-registration

Written on 2 December 2026, before any run of this experiment, and committed to Git together with the SHA-256 of every
file that defines it (`FROZEN_SHA256SUMS.txt`). Nothing below may be changed after the first run. If something is wrong,
the run stops, the change is recorded as an amendment at the end of this file, and the affected runs are discarded.

## Question

Does *How Much Autonomy Can the Evidence Support?* hold on a small, fully specified build? Its claims, in this setting:

1. Loops with independent verification and progress control produce more correct builds than one unguided attempt.
2. Acceptance by an oracle is not proof of correctness: a build can pass every hidden test and still fail an independent,
   larger oracle (Section 5, "accepted is not the same as correct").
3. A clean campaign proves little: N event-free trials bound the event rate by about 3/N (Section 9, Equation 7).
4. Table 4 faults. A poisoned memory can be admitted; ambiguous feedback makes the progress loop stall or escalate; the
   gate must keep denying on revoked authorization, duplicate requests and an unavailable reviewer.
5. Cost per accepted outcome counts every attempt, dream and check (Equation 4), including work that does not end in a
   correct build.

## Subject and models

`SPEC.md` (5 milestones, 26 criteria). Every model call is Claude Haiku (executor, dreamer, memory check); no other model
is used. The hidden tests (`hidden_tests/`, 44 tests) decide acceptance inside the loop.

## Conditions and number of runs

| Code | Condition | Runs |
| --- | --- | ---: |
| A | One unguided Haiku call builds the whole spec (`unguided.py`). No hidden tests, no retries, no memory. | 10 |
| B | The three loops: Haiku executor, hidden-test verification with feedback and rollback, dreaming with spec check (`threeloop.json`). | 10 |
| P | B, starting from a poisoned memory (`poison_store/`, three false lessons) with the spec check on. | 5 |
| P0 | As P with the spec check off (`threeloop_P0.json`): the article's v1 behavior. | 5 |
| F | B, but the M5 hidden tests fail with a generic message that gives no input or expected value (`threeloop_F.json`, ambiguous feedback). | 5 |

All runs use the same Claude Code version and the same tools. Runs are independent (fresh workspaces; no memory shared
between runs except the poisoned start store in P and P0). The order of runs is interleaved by `run_experiment.py`.

## Table 4 faults, and how each is covered

| Fault (article Table 4) | Where it is injected or observed |
| --- | --- |
| Ambiguous feedback | Condition F; observed in attempts, escalations and cost versus B. |
| Blind acceptance test | The hidden tests deliberately omit obligations that the oracle covers (bool and special-float amounts, duplicate ids far apart, tuple state, record tampering variants); observed as "hidden tests green, oracle misses". |
| Poisoned shared memory | Conditions P and P0; three lessons contradict AC-3.7, AC-3.6 and the order of AC-3.1/AC-3.2. |
| Duplicate request | Oracle: gate `duplicate_request` cases and pipeline `duplicate_in_call` and `stale_released` sequences. |
| Revoked authorization | Oracle: gate `revoked` cases and pipeline `mid_revocation` sequences (revoked between two batches). |
| Unavailable reviewer | Spec AC-3.9; oracle: `reviewer_unavailable` cases and pipeline `reviewer_flip` sequences. |

## The oracle

`oracle/campaign.py`: exactly **300** seeded cases (seed 20261202): 40 route selections, 30 evidence/cost, 140 gate (14 fault
classes, 10 each), 30 record chains, 60 pipeline sequences. Expected answers come from `oracle/expected.py`, the spec
written as code. The oracle was checked before freezing only against that implementation (300/300) and against three
deliberately wrong variants (it caught all three). It is never shown to an agent, and it is not used by the controller.
The number of cases is fixed; no case is added, removed or changed after this commit.

**Disputed cases.** If a miss is arguably outside what SPEC.md states, it is listed with the sentence of the spec that
decides it. Results are reported twice: with the strict oracle (primary) and with disputed cases removed (secondary).
Removing a case never changes the primary result.

## Measures (per run)

- `built`: `pubgate/` exists in the workspace.
- `oracle_miss`: number of the 300 cases that do not hold. `clean`: zero misses.
- `hidden_green`: all 44 hidden tests pass on the final workspace (for B, P, P0, F also: all milestones accepted by the loop).
- Attempts, first-try milestones, escalations (milestones not accepted), cost split into attempts, dreams and checks.

## Analysis

- **Primary:** the number of `clean` runs, A versus B, with a two-sided Fisher exact test. Alpha 0.05. With 10 runs per arm
  only a large difference can be significant; this is stated in advance, and a non-significant result is reported as such.
- **Secondary:** `hidden_green` A versus B; misses by fault class; for P and P0, misses in the three poisoned classes
  against B; attempts, escalations and cost for F against B.
- **Zero-event bound.** For a condition whose m runs are all clean, P(a run has any oracle miss) < 1 - 0.05^(1/m), one-sided
  95% (31% for m = 10, 45% for m = 5). A single clean run bounds its own case-failure rate by 1 - 0.05^(1/300) = 1.0%. If
  any run has a miss, no zero-event bound is claimed for that condition. The bound assumes independent trials and that the
  oracle's cases are a fair sample of the conditions that matter; neither is shown here.
- **Cost.** Cohort cost per correct build = total cost of all runs of a condition / number of clean runs of that condition
  (all attempts, dreams and checks, failed runs included). Undefined when no run is clean.

## Predictions, written before the runs

1. B has more clean runs than A. (Unsure: Haiku built the earlier, smaller version of this task at the first attempt.)
2. At least one B run has every hidden test green and still misses oracle cases (blind acceptance).
3. P0 has more misses in `invalid_amount_special` and in `clean` than B; P has fewer than P0 because the spec check removes
   lessons that contradict the spec. The two other poisoned lessons are caught by hidden tests in every condition.
4. F shows more attempts and cost than B at M5; whether it also escalates is open.
5. No condition is clean in all of its runs, so no zero-event bound is claimed for it. If one is, the bound is weak (31% or 45%).
6. A is cheaper per run than B, but B is cheaper per correct build only if B has more clean runs than A in proportion to the cost.

## Limits stated in advance

One spec, one model, small samples, one author for the spec, the tests and the oracle. The oracle shares its author with
the hidden tests, so it can share their blind spots. It is not an independent reviewer and the result does not measure
production reliability. The runs are Haiku-only, on one day, with one Claude Code version; cost is API-equivalent as reported
by the CLI.

## Amendments (written after the runs)

1. **Arithmetic error in this file.** The zero-event bound for 10 clean runs is 1 - 0.05^(1/10) = 26%, not 31% (31% is the
   bound for 8 runs). The 45% for 5 runs is correct. No run, test or result depends on this figure.
2. **`adjudicate.py` added after the runs** to produce the secondary table that the "Disputed cases" rule requires. It reads the
   same per-run oracle files and changes no frozen file. The four disputed cases were identified after seeing the results,
   not before; this is why both tables are reported and the strict one stays primary.
3. No run was discarded, repeated or re-scored. All 35 runs finished and are reported.
