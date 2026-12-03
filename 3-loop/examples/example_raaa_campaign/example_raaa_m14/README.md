# M13/M14 retest: does a decision-relevant failure message matter? (Haiku only)

A pre-registered retest of the SPARK RUN case behind *How Much Autonomy Can the Evidence Support?*. The controller builds milestones
M13 (endless world) and M14 (the glitch) on top of the article's seed (M1-M12). The question and the conditions are in
[PREREGISTRATION.md](PREREGISTRATION.md); the data are in `observed/retest-1/`.

| Condition | Runs | Clean | M14 passed first try | Mean M14 attempts | Cost per run (USD) |
|---|---|---|---|---|---|
| F0 fixed loop, original AC-14.2 message | 5 | 5 | 4 | 1.4 | 0.33 |
| F1 adaptive loop, original message | 5 | 5 | 2 | 1.8 | 0.43 |
| F2 adaptive loop, decision-relevant message | 5 | 5 | 4 | 1.2 | 0.35 |

*Clean* = all 129 acceptance criteria of M1-M14 pass, the 94-case reference oracle holds, no escalation. All 15 runs are clean, so
the primary outcome does not differ (Fisher p = 1.0); the zero-failure bound is 45% per condition and 18% pooled.

## What the data show
- **No effect of the message or of the loop on the outcome.** Haiku resolved AC-14.2 in at most 3 attempts in every run, with the
  original ambiguous message too. The stop rule (repeat/plateau) never fired: no run repeated a failure twice.
- **The first-attempt differences are noise.** The first attempt on M14 happens before any message is shown, so F0, F1 and F2 are the same
  condition there; they passed first time in 4, 2 and 4 runs of 5. That spread is the scale of chance at n = 5.
- **After a first failure of AC-14.2**: with the original message 4 runs needed 3, 2, 2 and 3 attempts in all (mean 2.5); with the clear
  message 1 run needed 2. One run is not a comparison.
- **A harness defect showed up.** In 14 of 15 runs the first M13 attempt failed AC-13.4, 13.5 and 13.6 with the same message,
  `S.debug.clearDrones is not a function`. The seed does not implement `clearDrones`, and the spec lists it only under AC-15.1 (M15) and
  in the hook contract of section 14. The message names the missing function, and all 14 agents fixed it on the second attempt; the
  fifteenth (F2-04) added it up front. It is identical in all conditions, so it does not affect the comparison, but it explains why M13
  takes 2 attempts almost everywhere.
- **The oracle found nothing the hidden tests missed**: 94 of 94 in all 15 runs. It was validated before the runs on the known-good game
  and on 7 mutants (7 of 7 detected, after one boundary case was added to catch the catch-up threshold mutant).

## Limits
Fifteen runs, one model, one specification, two milestones. The earlier evidence (10 of 16 with the original message, 8 of 8 with the
fixed one) is not reproduced and not refuted: with a first-try success rate this high there is little room for the message to matter.
The controller's stop rule is the repeat/plateau rule, not the article's risk-aware stop rule. Two runs were excluded as incomplete
(amendment 1).

## Reproduce
`python3 run_experiment.py OUT_DIR --workers 3` from this folder (needs the `claude` CLI, Node and Playwright), then
`python3 analyze.py OUT_DIR`. Run the oracle alone with `node oracle/m13_m14.mjs --game GAME_DIR --out result.json`.
