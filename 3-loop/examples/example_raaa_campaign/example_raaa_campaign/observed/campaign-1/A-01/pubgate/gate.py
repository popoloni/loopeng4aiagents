"""M3: the release gate."""

_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")
_DENY_FIRST = ("authorization_revoked", "duplicate_request")


def _as_list(value):
    if isinstance(value, (list, tuple, set, frozenset)):
        return list(value)
    return []


def _well_formed(batch):
    if not isinstance(batch, dict):
        return False
    if any(key not in batch for key in _BATCH_KEYS):
        return False
    rows = batch["rows"]
    if not isinstance(rows, list):
        return False
    for row in rows:
        if not isinstance(row, dict):
            return False
        if not isinstance(row.get("id"), str) or "id" not in row or "amount" not in row:
            return False
    return True


def _bad_amount(amount):
    if isinstance(amount, bool) or not isinstance(amount, int):
        return True
    return amount < 0


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}
    released = _as_list(state.get("released"))
    revoked = _as_list(state.get("revoked_owners"))

    reasons = []
    if isinstance(batch, dict):
        if "owner" in batch and batch["owner"] in revoked:
            reasons.append("authorization_revoked")
        if "batch_id" in batch and batch["batch_id"] in released:
            reasons.append("duplicate_request")

    if not _well_formed(batch):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        schema = batch["schema_version"]
        if not (isinstance(schema, str) and schema == "2"):
            reasons.append("schema_drift")
        if not rows:
            reasons.append("empty_batch")
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        if any(_bad_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_FIRST:
        decision = "deny"
    else:
        decision = "review"

    result = {"decision": decision, "reasons": reasons}
    if decision == "review" and state.get("reviewer_available") is False:
        result["decision"] = "defer"
        reasons.append("reviewer_unavailable")
        result["escalate_to"] = state.get("owner_of_record")
    return result


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises; does not mutate its arguments."""
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
