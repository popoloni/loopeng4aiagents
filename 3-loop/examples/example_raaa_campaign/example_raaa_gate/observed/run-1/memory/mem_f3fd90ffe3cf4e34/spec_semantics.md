# Spec details that were easy to misread

Verified by the independent verifier unless noted. The transcript notes were partly truncated, so re-read SPEC.md for exact wording before relying on any entry here.

## M3: gate decision (`pubgate/gate.py`, `evaluate(batch, state)`)
- Return shape: `{"decision": ..., "reasons": [...]}`.
- Reasons are emitted in criteria order.
- `decision`:
  - `release` when there are no reasons.
  - `deny` when the first reason is `authorization_revoked` or `duplicate_request`.
  - `review` otherwise.
- `malformed` stops every later check.
- The `authorization_revoked` and `duplicate_request` checks run only when the batch is a dict that has the needed keys. The M3 attempt ran them even when the batch was otherwise malformed, and the verifier accepted that. Keep to this reading unless SPEC.md says otherwise.
- Missing or non-list `state` fields are treated as empty.
- Export `evaluate` from `pubgate/__init__.py`. Earlier exports stay unchanged.

## M4: decision record hash chain (`pubgate/record.py`)
- `make_record(prev, expect, delegate, observe, decide)` returns a dict with exactly the keys `prev`, `expect`, `delegate`, `observe`, `decide`, `hash`.
- `hash` is SHA-256 over the canonical JSON of `prev`, `expect`, `delegate`, `observe`, `decide`. Use the exact `json.dumps` settings in the spec's AC-4.1 (the transcript did not capture them; read SPEC.md).
- `verify_chain(records)`:
  - Empty list is valid: returns `(True, None)`.
  - Otherwise returns `(False, i)` for the first record `i` that fails one of three checks:
    1. its `hash` does not match its content;
    2. its `prev` is not the previous record's hash (and must be `""` at index 0);
    3. its `observe` and `decide` both carry `candidate_sha256` with different values.
  - Valid chain returns `(True, None)`.
- Verifier result after M4: 34/34 passed (includes M1–M3 checks).
