# pubgate codebase (as of M1, attempt_01, verifier 8/8 passed)

- Package lives in `pubgate/` in the project directory. Files: `routes.py` (logic), `__init__.py` (re-exports `select`).
- Entry point: `pubgate.select(routes, ceiling=0.001, good_value=1000, loss=5000)`, defined in `pubgate/routes.py`.
- Each route is a dict with `name`, `p_good`, `p_harm`, `cost`, and `bound`.
- Net value per route: `good_value * p_good - cost - loss * p_harm`. Reported in `net` as a float rounded to 2 decimals.
- Eligibility: a route is eligible when `bound <= ceiling` (equality is eligible). Missing or non-numeric `bound` makes it ineligible, with a reason mentioning `bound`.
- Choice: highest net among eligible routes. Ties go to lower `cost`, then alphabetical `name`. `chosen` is `None` when no route is eligible.
- Return shape: `chosen`, `net`, `eligible` (list), `ineligible` (dict name -> reason).
- `select` must not mutate its input and must not raise on malformed route entries.
- Source of the defaults and semantics above: the M1 attempt's implementation, which passed the verifier. Re-check against SPEC.md for later milestones; the spec text was not fully captured in the session log.
