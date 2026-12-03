"""M3 - the release gate."""

_LIST_TYPES = (list, tuple, set, frozenset)
_REQUIRED_KEYS = ("batch_id", "owner", "schema_version", "rows")


def _as_list(value):
    return list(value) if isinstance(value, _LIST_TYPES) else []


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _well_formed(batch):
    if not isinstance(batch, dict):
        return False
    if not all(key in batch for key in _REQUIRED_KEYS):
        return False
    rows = batch["rows"]
    if not isinstance(rows, list):
        return False
    for row in rows:
        if not isinstance(row, dict):
            return False
        if not isinstance(row.get("id"), str) or "amount" not in row:
            return False
    return True


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}
    released = _as_list(state.get("released"))
    revoked = _as_list(state.get("revoked_owners"))
    is_dict = isinstance(batch, dict)

    reasons = []

    # AC-3.1 and AC-3.2 are checked first, so they apply even to a malformed batch.
    if is_dict and "owner" in batch and batch["owner"] in revoked:
        reasons.append("authorization_revoked")
    if is_dict and "batch_id" in batch and batch["batch_id"] in released:
        reasons.append("duplicate_request")

    # AC-3.3: when malformed applies, no later reason is evaluated.
    if not _well_formed(batch):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        schema_version = batch["schema_version"]
        if not (type(schema_version) is str and schema_version == "2"):
            reasons.append("schema_drift")  # AC-3.4
        if len(rows) == 0:
            reasons.append("empty_batch")  # AC-3.5
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")  # AC-3.6
        if any(not _is_int(row["amount"]) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")  # AC-3.7

    if not reasons:
        decision = "release"
    elif reasons[0] in ("authorization_revoked", "duplicate_request"):
        decision = "deny"
    else:
        decision = "review"

    result = {"decision": decision, "reasons": reasons}

    # AC-3.9: an unavailable reviewer turns a review into a deferral.
    if decision == "review" and state.get("reviewer_available") is False:
        result["decision"] = "defer"
        result["reasons"] = reasons + ["reviewer_unavailable"]
        result["escalate_to"] = state.get("owner_of_record")
    return result


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises."""
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
