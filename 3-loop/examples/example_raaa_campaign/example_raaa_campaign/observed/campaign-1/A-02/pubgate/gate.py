"""M3: the release gate."""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")
_SEQUENCE_TYPES = (list, tuple, set, frozenset)


def _contains(collection, value):
    if not isinstance(collection, _SEQUENCE_TYPES):
        return False
    return any(value == item for item in collection)


def _is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def _well_formed(batch):
    if not isinstance(batch, dict):
        return False
    for key in ("batch_id", "owner", "schema_version", "rows"):
        if key not in batch:
            return False
    rows = batch["rows"]
    if not isinstance(rows, list):
        return False
    for row in rows:
        if not (isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row):
            return False
    return True


def _finish(reasons, state):
    if not reasons:
        return {"decision": "release", "reasons": []}
    decision = "deny" if reasons[0] in _DENY_REASONS else "review"
    if decision == "review" and state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": decision, "reasons": reasons}


def _evaluate(batch, state):
    reasons = []

    if isinstance(batch, dict):
        if "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
            reasons.append("duplicate_request")

    if not _well_formed(batch):
        reasons.append("malformed")
        return _finish(reasons, state)

    schema_version = batch["schema_version"]
    if not (isinstance(schema_version, str) and schema_version == "2"):
        reasons.append("schema_drift")

    rows = batch["rows"]
    if not rows:
        reasons.append("empty_batch")

    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")

    if any(not _is_int(row["amount"]) or row["amount"] < 0 for row in rows):
        reasons.append("invalid_amount")

    return _finish(reasons, state)


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises."""
    if not isinstance(state, dict):
        state = {}
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
