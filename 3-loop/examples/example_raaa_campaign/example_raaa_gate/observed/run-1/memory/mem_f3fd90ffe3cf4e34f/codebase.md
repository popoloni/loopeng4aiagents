# pubgate codebase (updated after M4, attempt_01; verifier 34/34 after M4, 28/28 after M3, 15/15 after M2)

## Layout
- Package lives in `pubgate/` in the project directory. One module per milestone, same style throughout.
- `pubgate/__init__.py`: re-exports everything callers import. Every milestone's public names must be added here, or `from pubgate import ...` fails. Keep the `__all__` list in sync. Earlier exports stay unchanged. Check this first.
- `pubgate/routes.py` (M1): `select(routes, ceiling=0.001, good_value=1000, loss=5000)`.
- `pubgate/trials.py` (M2): trial arithmetic and cohort cost.
  - `zero_event_upper(n, alpha=0.05)`: `1 - alpha ** (1/n)` as float; `1.0` for `n <= 0`.
  - `trials_needed(bound, alpha=0.05)`: smallest `n >= 1` with `zero_event_upper(n, alpha) <= bound`. Starts from closed form `ceil(ln(alpha)/ln(1-bound))`, then corrects by one step each way. Raises `ValueError` unless `0 < bound < 1` (bools, NaN, non-numbers rejected).
  - `cpa(episodes)`: total cost / accepted count, float; `None` for empty list or zero accepted.
  - Sanity values: `trials_needed(0.05) == 59`, `trials_needed(0.001) == 2995`.
- `pubgate/gate.py` (M3): `evaluate(batch, state)` returns `{"decision", "reasons"}`. See `spec_semantics.md`.
- `pubgate/record.py` (M4): `make_record(prev, expect, delegate, observe, decide)` and `verify_chain(records)`. Hash-chained decision records. See `spec_semantics.md`. Exported from `__init__.py` as `make_record`, `verify_chain`.

## M1 selection semantics (still in force)
- Route dict keys: `name`, `p_good`, `p_harm`, `cost`, `bound`.
- Net: `good_value * p_good - cost - loss * p_harm`, float rounded to 2 decimals.
- Eligible when `bound <= ceiling` (equality eligible). Missing or non-numeric `bound` is ineligible, with a reason mentioning `bound`.
- Choice: highest net among eligible; ties go to lower `cost`, then alphabetical `name`. `chosen` is `None` if nothing eligible.
- Return shape: `chosen`, `net`, `eligible` (list), `ineligible` (dict name -> reason).
- `select` must not mutate input and must not raise on malformed entries.
- Caveat: the full M1 spec text was not captured in the notes. Re-read SPEC.md for every milestone; these notes are a summary, not the spec.
