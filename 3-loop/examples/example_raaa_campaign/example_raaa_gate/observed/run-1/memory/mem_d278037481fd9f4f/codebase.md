# pubgate codebase (updated after M2, attempt_01; verifier 15/15 passed after M2)

## Layout
- Package lives in `pubgate/` in the project directory.
- `pubgate/routes.py`: M1 selection logic. Entry point `pubgate.select(routes, ceiling=0.001, good_value=1000, loss=5000)`.
- `pubgate/__init__.py`: re-exports `select` (M1). M2 also imports `zero_event_upper`, `trials_needed`, `cpa` from `pubgate.trials` (re-export through `__init__.py` is needed for `from pubgate import ...`; confirm the M2 import line works).
- `pubgate/trials.py`: M2 module, trial arithmetic and cohort cost.
  - `zero_event_upper(n, alpha=0.05)`: returns `1 - alpha ** (1/n)` as float; returns `1.0` for `n <= 0`.
  - `trials_needed(bound, alpha=0.05)`: smallest `n >= 1` with `zero_event_upper(n, alpha) <= bound`. Starts at closed form `ceil(ln(alpha)/ln(1-bound))`, then corrects by one step each way against `zero_event_upper`. Raises `ValueError` unless `0 < bound < 1` (bools, NaN, non-numbers rejected).
  - `cpa(episodes)`: total cost over all episodes divided by accepted count, float; `None` for empty list or zero accepted.
  - Sanity values seen in the M2 check: `trials_needed(0.05) == 59`, `trials_needed(0.001) == 2995`.

## M1 selection semantics (still in force)
- Route dict keys: `name`, `p_good`, `p_harm`, `cost`, `bound`.
- Net: `good_value * p_good - cost - loss * p_harm`, returned as float rounded to 2 decimals.
- Eligible when `bound <= ceiling` (equality eligible). Missing or non-numeric `bound` is ineligible with a reason mentioning `bound`.
- Choice: highest net among eligible; ties go to lower `cost`, then alphabetical `name`. `chosen` is `None` if nothing eligible.
- Return shape: `chosen`, `net`, `eligible` (list), `ineligible` (dict name -> reason).
- `select` must not mutate input and must not raise on malformed entries.
- Caveat: M1 semantics come from the M1 implementation log; the full spec text was not captured. Re-check SPEC.md for each milestone.
