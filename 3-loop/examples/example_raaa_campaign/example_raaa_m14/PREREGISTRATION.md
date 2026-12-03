# Pre-registration: M13/M14 retest (written 2 December 2026, before any run)

Frozen before the first run: `spec/`, `seed/`, `acceptance/`, `acceptance_orig/`, `oracle/`, the three `threeloop_F*.json`
charters, `run_experiment.py`, `analyze.py` (SHA-256 in `FROZEN_SHA256SUMS.txt`, committed together with this file).

## Question
In *How Much Autonomy Can the Evidence Support?* the decision depends on whether the verification signal and the stop rule
are good enough. The earlier campaign (`example_raaa_campaign`) found a null result and a spec ambiguity. SPARK RUN M14
is the case the series already knows: with the original AC-14.2 message ("catch-up triples the speed while
glitchY - player.y > 20: expected 18, got 6", no field name, no precondition) 10 of 16 earlier episodes resolved it, with
the decision-relevant message 8 of 8. This retest repeats that with Haiku only, on M13 and M14 over the article's seed.

## Conditions (Haiku executor, no memory, milestones M13,M14, budget 6 USD per run, at most 4 attempts per milestone)
- F0 fixed loop: no stop rule and no repair strategy (`repeat_limit` 99, `plateau_limit` 99, `strategy_switches` 0); original AC-14.2 message.
- F1 adaptive loop: stop on repeated failure or plateau, one repair-strategy switch (the v2 settings); original message.
- F2 adaptive loop; decision-relevant message (`acceptance/m14.mjs`, which names `endless.glitchSpeed` and the precondition).
Everything else is identical. The stop rule here is the controller's repeat/plateau rule with escalation; it is **not** the article's
risk-aware stop rule (the controller has no notion of risk class), and the report says so.
Runs: 8 per condition, 24 in all, 4 in parallel.

## Outcomes (the same measurement for every condition)
After the run, the final workspace is checked with (a) the full acceptance suite for M1-M14 with the fixed messages and (b) the
reference oracle (94 cases written from SPEC section 14 only, validated on the known-good game and on 7 mutants, 7 of 7 detected).
- Primary, per run: **clean** = all M1-M14 acceptance criteria pass, the oracle holds 94/94, and the controller did not escalate.
- Secondary: first-try (both milestones accepted on attempt 1), attempts on M14, escalations, cost per run and per clean run,
  which AC-14.2 reading failed (the oracle's miss list).

## Hypotheses and tests
- H-msg: F2 has more clean runs than F1 (message effect). Fisher exact, two-sided, alpha 0.05, reported as exploratory.
- H-stop: F1 and F0 reach the same clean rate, but F1 spends less (stop rule effect). Cost compared descriptively.
- With 8 runs per condition only large effects are detectable; a null result is reported as a null result with the zero-event bound
  p_upper = 1 - 0.05^(1/n) for any condition with no failures (n = 8 gives 31%).
- Strict results are reported first. Any disagreement between the oracle and the hidden tests is adjudicated after the fact and
  labelled as such; amendments are appended below with their reason.

## Amendments
1. **Stopped at 5 runs per condition instead of 8 (2 December 2026, 22:50).** After 13 completed runs, all clean in all three conditions,
   the operator asked what the remaining runs could change; the honest answer was nothing of kind (same design, same tests), only a
   narrower bound. The run was stopped. Fifteen runs are analysed (F0 5, F1 5, F2 5). Two runs were not complete when the runner was
   stopped and are **excluded and listed**: F0-06 (M13 accepted on attempt 2, killed during M14) and F1-06 (just started). F1-05 had
   finished both milestones; the runner was stopped before its post-checks and they were run by hand with the same commands.
   The stopping decision was made on the pattern (no differences in the primary outcome), not on one condition's result; the runs that
   finish last are the slow ones, so the exclusions could bias attempt counts downwards slightly. The analysis uses the pre-registered
   script unchanged.
2. The bound for a condition with no failures at n = 5 is 45%, not the 31% (n = 8) written above; pooled over 15 runs it is 18%.
