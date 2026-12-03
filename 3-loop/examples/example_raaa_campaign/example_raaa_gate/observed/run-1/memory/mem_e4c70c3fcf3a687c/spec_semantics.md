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
