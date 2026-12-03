# example_raaa_gate: validating *How Much Autonomy Can the Evidence Support?* with Haiku

A small build under the three loops, with Haiku in every role (executor, dreamer, memory check), plus an independent
oracle that checks the article's central claims on what Haiku built. No other model is involved.

**The project.** `pubgate` is a 4-milestone Python library of the article's decision procedure: eligibility before
expected value (M1), the zero-event bound and cost per accepted outcome (M2), a release gate with the article's
fault classes (M3), and a hash-chained EDOD decision record bound to the candidate (M4). 34 hidden tests decide acceptance.

**The validation.** `reference/campaign.py` is a second oracle, 57 cases, never shown to the agent and unused by the
controller. It probes obligations the spec states but the hidden tests sample thinly (a `bool` amount, a duplicate id
far from its twin, a decision hash-consistent but bound to another candidate, ...). `validate_article.py` compares the two.

```sh
cd 3-loop
python3 -m threeloop check --config examples/example_raaa_gate/threeloop.json
python3 -m threeloop run --config examples/example_raaa_gate/threeloop.json --run ~/threeloop-runs/raaa-1
python3 examples/example_raaa_gate/validate_article.py ~/threeloop-runs/raaa-1
```

## Observed run (one run, Haiku only, 2 December 2026)

| Claim in the article | What the run shows |
| --- | --- |
| Acceptance is a verdict of the oracle, not proof of correctness (Section 5) | 4 of 4 milestones accepted on the first attempt with 34 of 34 hidden tests green; the held-out campaign still found 1 case of 57 that did not hold (below). |
| A clean campaign proves less than it seems (Equation 7) | The campaign was not clean, so the zero-event bound does not apply. Had all 57 held, they would bound the false-acceptance rate only at 5.1%. Bounding it at 0.1% needs 2,995 event-free trials. |
| Cost per accepted outcome counts everything (Equation 4) | $0.082 in total: attempts $0.035, dreams $0.029, memory checks $0.018. Of every dollar spent, 58 cents were not building. At this size the learning loop costs more than it could save, the break-even point of Section 8. |
| Controls belong inside the risk model (Section 1) | No escalation was needed, so nothing here exercises the escalation path. |

**The one miss.** Case G16 passes `released` as a tuple instead of a list. Haiku's gate ignores a tuple. The spec says the
state holds a list, so this case reaches beyond the written contract; it is kept in the campaign unchanged, because
removing a case after seeing the result would defeat the point. The honest reading: the oracle was fair on 56 cases and
arguable on one, and neither oracle is complete, which is the article's point.

**Limits.** One run, one model, a small spec that Haiku built almost without effort (4 first-try acceptances), so
Loop 2 was not stressed and the learning loop had nothing to learn. This validates that the procedure is implementable and
checkable and that the reference-oracle method works; it does not measure reliability or reuse economics. A stronger
test needs a harder spec, several runs and a pre-registered oracle.

Files: `SPEC.md`, `threeloop.json`, `seed/`, `hidden_tests/`, `reference/campaign.py`, `validate_article.py`,
`observed/run-1/` (workspace, governance log, ledger, memory, reference results).
