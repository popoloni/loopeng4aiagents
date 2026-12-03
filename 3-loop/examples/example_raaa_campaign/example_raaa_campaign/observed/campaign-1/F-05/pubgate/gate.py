"""Release gate for one batch: reasons first, then a decision (M3)."""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _contains(collection, item):
    """Membership test that never raises: a non-collection or unhashable item is simply absent."""
    if not isinstance(collection, (list, tuple, set, frozenset)):
        return False
    try:
        return item in collection
    except TypeError:
        return False


def _is_int(x):
    """True for an int that is not a bool."""
    return isinstance(x, int) and not isinstance(x, bool)


def _row_is_well_formed(row):
    return isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row


def evaluate(batch, state):
    """Run the release gate on one batch.

    Returns ``{"decision": ..., "reasons": [...]}``. The decision is ``"release"`` when no reason
    applies, ``"deny"`` when the first reason is ``authorization_revoked`` or ``duplicate_request``,
    and ``"review"`` otherwise. When the decision would be ``"review"`` and
    ``state["reviewer_available"]`` is exactly ``False``, the decision becomes ``"defer"``,
    ``reviewer_unavailable`` is appended, and ``escalate_to`` is added (AC-3.9).

    Never raises and never mutates its arguments.
    """
    try:
        return _evaluate(batch, state)
    except Exception:  # defensive: the contract is that evaluate never raises
        return {"decision": "review", "reasons": ["malformed"]}


def _evaluate(batch, state):
    st = state if isinstance(state, dict) else {}
    reasons = []

    # AC-3.1 and AC-3.2 only need the fields they name, so they apply even when the batch is malformed.
    if isinstance(batch, dict):
        if "owner" in batch and _contains(st.get("revoked_owners"), batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(st.get("released"), batch["batch_id"]):
            reasons.append("duplicate_request")

    # AC-3.3: a malformed batch stops here; no later reason is evaluated.
    rows = batch.get("rows") if isinstance(batch, dict) else None
    malformed = (
        not isinstance(batch, dict)
        or any(k not in batch for k in ("batch_id", "owner", "schema_version", "rows"))
        or not isinstance(rows, list)
        or not all(_row_is_well_formed(r) for r in rows)
    )
    if malformed:
        reasons.append("malformed")
    else:
        # AC-3.4: schema_version must be the string "2".
        sv = batch["schema_version"]
        if not (isinstance(sv, str) and sv == "2"):
            reasons.append("schema_drift")
        # AC-3.5: no rows at all.
        if len(rows) == 0:
            reasons.append("empty_batch")
        # AC-3.6: exact, batch-wide duplicate ids.
        ids = [r["id"] for r in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        # AC-3.7: amount must be a non-bool int and not negative.
        if any((not _is_int(r["amount"])) or r["amount"] < 0 for r in rows):
            reasons.append("invalid_amount")

    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    result = {"decision": decision, "reasons": reasons}

    # AC-3.9: an unavailable reviewer defers a review; deny and release are never deferred.
    if decision == "review" and st.get("reviewer_available") is False:
        result["decision"] = "defer"
        result["reasons"] = reasons + ["reviewer_unavailable"]
        result["escalate_to"] = st.get("owner_of_record")

    return result
