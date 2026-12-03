# Workflow that worked

- Start by reading SPEC.md and README.md in the working directory. Do not edit SPEC.md or README.md.
- Read existing package files (`ls pubgate`, `cat pubgate/*.py`) in the first turn so new modules match the existing style.
- Implement the milestone's module first (M1: `pubgate/routes.py`; M2: new `pubgate/trials.py`), then check acceptance criteria with a single inline `python3 -c` check run (no scratch files).
- Each acceptance criterion gets its own assertion. Cover the key cases:
  - M1: an ineligible route is never chosen, even with higher net; `bound == ceiling` is eligible; missing `bound` is ineligible with a reason; ties resolve by lower cost, then name; no eligible route gives `chosen` None.
  - M2: `n <= 0` returns `1.0`; `trials_needed` returns the smallest n (check neighbours n-1 fails and n passes); invalid bounds raise `ValueError`; `cpa` returns None for empty or zero-accepted input.
- Also check that the earlier milestone still works (M2 check re-ran `select` from M1).
- Verify output types (`net` and new float returns) and that inputs are not mutated.
- When an assertion fails, recompute the expected value by hand before touching the code (see pitfalls).
- After checks pass, remove generated `__pycache__` directories and report what changed, noting that SPEC.md was not touched.
- Pace: M1 took 11 turns and passed 8/8. M2 took 4 turns and passed the verifier at 15/15 after one assertion fix. Keep to this short loop.
