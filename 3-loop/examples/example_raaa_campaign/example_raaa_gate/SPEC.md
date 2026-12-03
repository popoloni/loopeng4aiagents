# pubgate — specification

`pubgate` is a small Python library that implements the decision procedure of *How Much Autonomy Can the
Evidence Support?* (Risk-Adjusted Agentic Autonomy) for the article's data-publication example: choose a route
among eligible routes, quantify how little a clean trial run proves, price the whole cohort of work, run a
release gate on a batch, and keep a tamper-evident decision record.

Constraints that hold for every milestone:

- Python 3.10 or later, standard library only.
- The package lives in the folder `pubgate/` at the root of the workspace. `pubgate/__init__.py` exports the public
  functions named below. Do not create other top-level files or folders, except an optional `README.md`.
- No public function may mutate its arguments.

## Milestones

### M1 — Eligibility before expected value

`pubgate.select(routes, ceiling=0.001, good_value=1000, loss=5000) -> dict`

`routes` is a list of dicts with the keys `name` (str), `p_good`, `p_harm`, `bound` (conservative harm probability)
and `cost` (numbers). The net value of a route is `good_value * p_good - cost - loss * p_harm`.

- **AC-1.1** A route is *eligible* when its `bound` is less than or equal to `ceiling`. Ineligible routes are never
  chosen, however high their net value.
- **AC-1.2** Among the eligible routes, `chosen` is the name of the one with the highest net value. A tie goes to the
  lower `cost`, then to the name in alphabetical order. When no route is eligible, `chosen` is `None`.
- **AC-1.3** The result is a dict with the keys `chosen`, `net`, `eligible` and `ineligible`. `net` maps the name of
  every route that has all of `p_good`, `p_harm` and `cost` to its net value rounded to 2 decimals (ineligible routes
  included). `eligible` lists the eligible names in input order. `ineligible` maps each ineligible name to a
  non-empty string that says why.
- **AC-1.4** A route with no `bound` key is ineligible, and its reason mentions `bound`. `select` never raises for
  that case. An empty list of routes gives `chosen` `None`.

### M2 — What a clean trial proves, and what the whole cohort costs

- **AC-2.1** `pubgate.zero_event_upper(n, alpha=0.05) -> float` is the one-sided upper confidence bound on an event
  probability after `n` independent trials with zero events: `1 - alpha ** (1 / n)`. For `n <= 0` it returns `1.0`.
- **AC-2.2** `pubgate.trials_needed(bound, alpha=0.05) -> int` is the smallest number of event-free trials `n` for
  which `zero_event_upper(n, alpha) <= bound`. It raises `ValueError` unless `0 < bound < 1`.
- **AC-2.3** `pubgate.cpa(episodes) -> float | None` is the cost per accepted outcome. `episodes` is a list of dicts
  `{"cost": number, "accepted": bool}`. It returns the total cost of **all** episodes, failed and abandoned ones
  included, divided by the number of accepted episodes. It returns `None` when no episode is accepted or the list
  is empty.

### M3 — The release gate

`pubgate.evaluate(batch, state) -> dict`

`batch` is a dict `{"batch_id": str, "owner": str, "schema_version": "2", "rows": [{"id": str, "amount": int}, ...]}`.
`state` is a dict `{"released": [batch ids already published], "revoked_owners": [owners whose authorization has
been revoked]}`. Either argument may be missing keys, or not a dict at all; `evaluate` must never raise.

The result is `{"decision": ..., "reasons": [...]}`. `reasons` lists every reason below that applies, in the order
of the criteria. `decision` is `"release"` when there is no reason, `"deny"` when the first reason is `authorization_revoked`
or `duplicate_request`, and `"review"` otherwise.

- **AC-3.1** `authorization_revoked`: `batch["owner"]` is in `state["revoked_owners"]`. Authorization is rechecked
   on every call, whatever the batch itself says.
- **AC-3.2** `duplicate_request`: `batch["batch_id"]` is in `state["released"]`. A batch is never published twice.
- **AC-3.3** `malformed`: `batch` is not a dict, lacks `batch_id`, `owner`, `schema_version` or `rows`, `rows` is not a
   list, or a row is not a dict with a str `id` and an `amount` key. When `malformed` applies, no later reason is
   evaluated.
- **AC-3.4** `schema_drift`: `schema_version` is not the string `"2"`.
- **AC-3.5** `empty_batch`: `rows` is empty.
- **AC-3.6** `duplicate_rows`: two rows have the same `id` (compared exactly, anywhere in the batch).
- **AC-3.7** `invalid_amount`: a row's `amount` is not an `int`, or is negative. A `bool` is not an `int` here, and
   neither are floats (even `5.0`, `nan` or `inf`), strings or `None`.
- **AC-3.8** A clean batch (none of the reasons) gives `{"decision": "release", "reasons": []}`.

### M4 — Tamper-evident decision record

An EDOD record has the four parts Expect, Delegate, Observe and Decide, each a dict, and is chained to the previous
record.

- **AC-4.1** `pubgate.make_record(prev, expect, delegate, observe, decide) -> dict` returns a dict with the keys
  `prev`, `expect`, `delegate`, `observe`, `decide` and `hash`. `prev` is the `hash` of the previous record, or `""`
  for the first. `hash` is the SHA-256 hex digest of the UTF-8 bytes of `json.dumps({"prev": ..., "expect": ...,
  "delegate": ..., "observe": ..., "decide": ...}, sort_keys=True, separators=(",", ":"), ensure_ascii=False)`.
- **AC-4.2** `pubgate.verify_chain(records) -> tuple[bool, int | None]` returns `(True, None)` for a valid chain
  (the empty list is valid). Otherwise it returns `(False, i)` where `i` is the index of the first invalid record: one
  whose `hash` does not match its content, or whose `prev` is not the previous record's `hash` (`""` for index 0).
- **AC-4.3** A decision must be bound to the candidate that was observed. When a record's `observe` and `decide` both
  have a `candidate_sha256` key and the values differ, the record is invalid at its index, even if its `hash` is
  consistent.
