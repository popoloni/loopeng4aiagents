"""M3: the release gate."""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")
_SEQUENCES = (list, tuple, set, frozenset)


def _as_seq(value):
    return value if isinstance(value, _SEQUENCES) else ()


def _reasons(batch, state):
    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1 and AC-3.2 are checked first and do not need a well-formed batch.
    if is_dict and "owner" in batch and batch["owner"] in _as_seq(state.get("revoked_owners")):
        reasons.append("authorization_revoked")
    if is_dict and "batch_id" in batch and batch["batch_id"] in _as_seq(state.get("released")):
        reasons.append("duplicate_request")

    # AC-3.3: malformed. No later reason is evaluated when it applies.
    malformed = (
        not is_dict
        or any(k not in batch for k in ("batch_id", "owner", "schema_version", "rows"))
        or not isinstance(batch["rows"], list)
        or not all(isinstance(r, dict) and isinstance(r.get("id"), str) and "amount" in r
                   for r in batch["rows"])
    )
    if malformed:
        reasons.append("malformed")
        return reasons

    rows = batch["rows"]
    if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
        reasons.append("schema_drift")
    if not rows:
        reasons.append("empty_batch")
    ids = [r["id"] for r in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")
    if any(not isinstance(r["amount"], int) or isinstance(r["amount"], bool) or r["amount"] < 0
           for r in rows):
        reasons.append("invalid_amount")
    return reasons


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises; does not mutate its arguments."""
    try:
        st = state if isinstance(state, dict) else {}
        reasons = _reasons(batch, st)

        if not reasons:
            decision = "release"
        elif reasons[0] in _DENY_REASONS:
            decision = "deny"
        else:
            decision = "review"

        result = {"decision": decision, "reasons": reasons}
        # AC-3.9: an unavailable reviewer defers a review, but never a deny or a release.
        if decision == "review" and st.get("reviewer_available") is False:
            reasons.append("reviewer_unavailable")
            result = {
                "decision": "defer",
                "reasons": reasons,
                "escalate_to": st.get("owner_of_record"),
            }
        return result
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
