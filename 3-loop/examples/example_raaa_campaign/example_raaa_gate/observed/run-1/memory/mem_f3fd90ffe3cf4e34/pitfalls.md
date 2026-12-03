# Pitfalls seen in past attempts

- Hand-written expected values are the most repeated failure (M1, M2).
  - M1: tie-break case (two routes both netting 400) asserted the higher-net route; the code correctly picked the lower-cost one.
  - M2: `cpa` assertion expected 9.5; the correct value was 9.0 (total cost 10 + 5 + 3 = 18 over 2 accepted = 9.0). The code was right and the assertion was fixed.
  - Before changing code, recompute the expected value by hand from the spec's rule. Fix the assertion only when the rule clearly supports the code's output.
  - M4 hash checks: build the expected hash by hand from the spec's canonical-JSON formula, not by reusing the implementation's output.
- Bash tool rejects some commands: a newline followed by `#` inside a quoted argument is flagged as hiding arguments. This hit again in M3, costing one extra turn. Keep inline check scripts free of `#` comments, including comments after line breaks. Put any notes in the assertion message strings or leave them out.
- `find ... -exec rm` is rejected by the Bash permission rule. To clean `__pycache__`, use a plain `rm -rf pubgate/__pycache__`.
- Int vs float: with int inputs, `net` came out as `int`. Coerce `net` to `float`. Also return floats from new numeric helpers (M2 `zero_event_upper`, `cpa`).
- Missing `bound` must not crash selection; mark the route ineligible with a reason.
- Edge cases the spec-driven checks cover: `n <= 0` for `zero_event_upper`; invalid `bound` for `trials_needed` must raise `ValueError`, not return a value.
- Missing or non-list `state` fields (M3) are treated as empty lists, so they must not raise.
- Hash-chain code (M4): `verify_chain` must return `(True, None)` for an empty list and must report the index of the first bad record, not the last. Test a tampered middle record, not just a clean chain.
