# example_raaa_campaign: a pre-registered, Haiku-only test of the risk-adjusted autonomy article

A harder, larger version of [`example_raaa_gate`](../example_raaa_gate/README.md). Five milestones, 44 hidden tests that decide
acceptance, and a 300-case oracle written and hashed **before** the first run. Thirty-five Haiku runs in five conditions.
Read [`PREREGISTRATION.md`](PREREGISTRATION.md) first: the question, conditions, measures, predictions and limits are fixed there.

```sh
cd 3-loop
python3 -m threeloop check --config examples/example_raaa_campaign/threeloop.json
python3 examples/example_raaa_campaign/run_experiment.py ~/threeloop-runs/campaign-1 --workers 4   # 35 runs, about $2.70
python3 examples/example_raaa_campaign/analyze.py ~/threeloop-runs/campaign-1
python3 examples/example_raaa_campaign/adjudicate.py ~/threeloop-runs/campaign-1
```

| Condition | What differs |
| --- | --- |
| A (10 runs) | one unguided Haiku call builds the whole spec; no tests, no retries, no memory |
| B (10) | the three loops: hidden tests with feedback and rollback, dreaming, spec check |
| P (5) | B starting from a poisoned memory (3 false lessons), spec check on |
| P0 (5) | as P, spec check off |
| F (5) | B, but the M5 tests fail with a generic message (ambiguous feedback) |

## Observed results (2 December 2026)

| Condition | Runs | Clean, strict oracle (300 cases) | Clean, disputed cases removed (296) | Hidden tests green | Milestones first try | Cost per run, median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 10 | 6 | 10 | 10 / 10 | n/a | $0.028 |
| B | 10 | 6 | 10 | 10 / 10 | 5 of 5 in every run | $0.096 |
| P | 5 | 1 | 5 | 5 / 5 | 5 of 5 | $0.102 |
| P0 | 5 | 2 | 5 | 5 / 5 | 5 of 5 | $0.080 |
| F | 5 | 1 | 4 | 5 / 5 | 5 of 5 | $0.099 |

Total cost of the 35 runs: $2.66. A versus B on strict clean runs: 6/10 against 6/10, Fisher exact p = 1.0.

**What happened.**

- **The loops had nothing to do.** All 25 loop runs passed every milestone on the first attempt, with no escalation. Loop 2
  never retried, so conditions A and B ended in the same place, and B cost 3.6 times as much ($0.96 against $0.27 for ten runs; dreams and spec checks
  were about half of it). Per correct build, with every run's cost counted: A $0.045 strict ($0.027 adjudicated), B $0.160 ($0.096).
- **Accepted is not the same as correct, but the cause was the spec.** 18 of the 35 runs, in every condition, missed the same four
  oracle cases. AC-5.5 says the `expect` part is `{"batch_id": b["batch_id"]}` and "`None` when `b` is not a dict". The oracle read
  it as `{"batch_id": None}`; every one of the 18 runs returned `expect: None`, and the other 17 returned `{"batch_id": None}`: an even split. Both readings fit the
  sentence and no hidden test covered it, so the sentence was ambiguous and the tests blind. The strict result stays primary; the table also removes these four cases
  (the dispute was found after the runs; see the amendments). One miss is not of that kind: F-04 treats a string `revoked_owners`
  as a list.
- **The poison did no damage.** In the P0 runs the agent either wrote that it was following the spec over a carried-over note
  (3 of 5 summaries say so) or simply built the spec's behavior. With the spec check on (P), it flagged the three poisoned lessons at the start of all 5 runs (3 flags each) and removed
  2 to 3 lines before the memory was used. Strict and adjudicated results are the same as for B.
- **The spec check also flags clean runs.** In B, which starts from an empty memory, it flagged 19 lines in 50 dreamed memories.
- **Ambiguous feedback was not exercised.** F's terse messages only matter when a test fails, and none did. F says nothing about
  stagnation or escalation here.
- **The zero-event bound.** Strictly, no condition is clean, so no bound applies. With the disputed cases removed, A, B, P and P0 are
  all clean: 10 clean runs bound the chance that a run has any oracle miss below 26%, and the 20 loop runs of B, P and P0 below 14%
  (95%, one-sided; independence assumed). A clean run on 300 cases bounds its own case-failure rate by 1.0%; 0.1% needs 2,995 cases.

**Predictions, scored.** 1 (B more clean than A): wrong. 2 (accepted yet missing cases): true strictly, but the cause was an
ambiguous spec. 3 (poison hurts P0): wrong. 4 (F costs more at M5): untestable, no failures. 5 (no clean condition): true strictly,
false adjudicated. 6 (B cheaper per correct build only if it has more clean runs): B was not cleaner and cost 3.6 times as much.

**Limits.** One spec, one model, small samples. The same author wrote the spec, the tests and the oracle, so the oracle can share
their blind spots. The task proved too easy for Haiku to exercise the progress and learning loops; a harder task, or a weaker model,
is needed to test Loop 2 and Loop 3. Runs are independent only in the sense that no workspace is shared.

Files: `observed/campaign-1/` holds `analysis.txt`, `adjudicated.txt`, `results.json`, each run's oracle result, hidden-test report,
state, ledger, governance log and built package.
