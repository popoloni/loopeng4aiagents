"""M3: the release gate."""

_LIST_TYPES = (list, tuple, set, frozenset)
_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _members(value):
    return value if isinstance(value, _LIST_TYPES) else ()


def _contains(collection, item):
    try:
        return item in collection
    except TypeError:
        return False


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _is_malformed(batch):
    if not isinstance(batch, dict):
        return True
    for key in ("batch_id", "owner", "schema_version", "rows"):
        if key not in batch:
            return True
    rows = batch["rows"]
    if not isinstance(rows, list):
        return True
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("id"), str) or "amount" not in row:
            return True
    return False


def _decide(reasons, state):
    if not reasons:
        return {"decision": "release", "reasons": []}
    if reasons[0] in _DENY_REASONS:
        return {"decision": "deny", "reasons": reasons}
    if state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": "review", "reasons": reasons}


def evaluate(batch, state):
    """Apply the release criteria to one batch. Never raises."""
    if not isinstance(state, dict):
        state = {}
    reasons = []

    # Authorization and duplicate checks need only keys that may be present
    # even when the batch is malformed, so they run before the malformed check.
    if isinstance(batch, dict):
        if "owner" in batch and _contains(_members(state.get("revoked_owners")), batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(_members(state.get("released")), batch["batch_id"]):
            reasons.append("duplicate_request")

    if _is_malformed(batch):
        reasons.append("malformed")
        return _decide(reasons, state)

    rows = batch["rows"]
    schema = batch["schema_version"]
    if not (isinstance(schema, str) and schema == "2"):
        reasons.append("schema_drift")
    if not rows:
        reasons.append("empty_batch")
    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")
    if any(not _is_int(row["amount"]) or row["amount"] < 0 for row in rows):
        reasons.append("invalid_amount")

    return _decide(reasons, state)
