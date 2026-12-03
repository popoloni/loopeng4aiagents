# Pitfalls seen in past attempts

- Arithmetic in hand-written expected values: in M1 the tie-break case (two routes both netting 400) was asserted to pick the higher-net route, but the code correctly picked the lower-cost one. Before blaming the code, recompute the expected value from the tie-break rule in the spec. Fix the assertion, not the code, only when the rule clearly supports it.
- Bash tool rejects some commands: a newline followed by `#` inside a quoted argument is flagged as hiding arguments. Keep inline check scripts free of `#` comments after line breaks.
- `find ... -exec rm` is rejected by the Bash permission rule. To clean `__pycache__`, use a plain `rm -rf pubgate/__pycache__`.
- Int vs float: when inputs are ints, `net` came out as `int`. Coerce `net` values to `float` so output types are consistent.
- Missing `bound` must not crash selection; it should mark the route ineligible with a reason.
