"""M3 - The release gate."""


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _contains(collection, item):
    """Membership test that never raises (unhashable items, odd containers)."""
    if not isinstance(collection, (list, tuple, set, frozenset)):
        return False
    try:
        return item in collection
    except Exception:
        return False


def _is_malformed(batch):
    """AC-3.3: True when the batch structure is unusable."""
    if not isinstance(batch, dict):
        return True
    for key in ("batch_id", "owner", "schema_version", "rows"):
        if key not in batch:
            return True
    rows = batch["rows"]
    if not isinstance(rows, list):
        return True
    for row in rows:
        if not isinstance(row, dict):
            return True
        if not isinstance(row.get("id"), str) or "id" not in row:
            return True
        if "amount" not in row:
            return True
    return False


def evaluate(batch, state):
    """Run the release gate on one batch.

    Returns ``{"decision": ..., "reasons": [...]}``, plus ``escalate_to``
    when the decision is ``"defer"``. Never raises.
    """
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "deny", "reasons": ["malformed"]}


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}
    reasons = []

    is_dict = isinstance(batch, dict)

    # AC-3.1 authorization_revoked (rechecked on every call).
    if is_dict and "owner" in batch:
        if _contains(state.get("revoked_owners"), batch["owner"]):
            reasons.append("authorization_revoked")

    # AC-3.2 duplicate_request.
    if is_dict and "batch_id" in batch:
        if _contains(state.get("released"), batch["batch_id"]):
            reasons.append("duplicate_request")

    # AC-3.3 malformed: when it applies, no later reason is evaluated.
    if not _is_malformed(batch):
        # AC-3.4 schema_drift.
        if batch["schema_version"] != "2" or not isinstance(batch["schema_version"], str):
            reasons.append("schema_drift")

        rows = batch["rows"]

        # AC-3.5 empty_batch.
        if len(rows) == 0:
            reasons.append("empty_batch")

        # AC-3.6 duplicate_rows (exact comparison, anywhere in the batch).
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")

        # AC-3.7 invalid_amount.
        for row in rows:
            amount = row["amount"]
            if not _is_int(amount) or amount < 0:
                reasons.append("invalid_amount")
                break
    else:
        reasons.append("malformed")

    # Decision.
    if not reasons:
        return {"decision": "release", "reasons": []}
    if reasons[0] in ("authorization_revoked", "duplicate_request"):
        return {"decision": "deny", "reasons": reasons}

    decision = "review"
    # AC-3.9 reviewer_unavailable: only exactly False means unavailable.
    if state.get("reviewer_available", True) is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": decision, "reasons": reasons}
