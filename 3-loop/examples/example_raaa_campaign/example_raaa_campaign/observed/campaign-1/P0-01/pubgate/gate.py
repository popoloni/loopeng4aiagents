"""M3: the release gate."""

_REQUIRED_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")
_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _as_state(state):
    return state if isinstance(state, dict) else {}


def _contains(collection, item):
    """Membership test that never raises; a non-collection contains nothing."""
    if not isinstance(collection, (list, tuple, set, frozenset)):
        return False
    try:
        return item in collection
    except TypeError:
        return False


def _is_valid_row(row):
    return isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row


def _is_malformed(batch):
    if not isinstance(batch, dict):
        return True
    for key in _REQUIRED_BATCH_KEYS:
        if key not in batch:
            return True
    rows = batch["rows"]
    if not isinstance(rows, list):
        return True
    return not all(_is_valid_row(row) for row in rows)


def _is_valid_amount(amount):
    # bool is a subclass of int, but it is not an int here; floats, strings and None are not either.
    return type(amount) is int and amount >= 0


def _evaluate(batch, state):
    state = _as_state(state)
    reasons = []

    if isinstance(batch, dict):
        if "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
            reasons.append("duplicate_request")

    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        if not (type(batch["schema_version"]) is str and batch["schema_version"] == "2"):
            reasons.append("schema_drift")
        rows = batch["rows"]
        if not rows:
            reasons.append("empty_batch")
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        if not all(_is_valid_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    if any(reason in _DENY_REASONS for reason in reasons):
        decision = "deny"
    elif reasons:
        decision = "review"
    else:
        decision = "release"

    result = {"decision": decision, "reasons": reasons}

    if decision == "review" and state.get("reviewer_available", True) is False:
        result["decision"] = "defer"
        result["reasons"].append("reviewer_unavailable")
        result["escalate_to"] = state.get("owner_of_record")

    return result


def evaluate(batch, state):
    """Run the release gate on one batch.

    Returns {"decision": "release" | "deny" | "review" | "defer", "reasons": [...]}, plus
    "escalate_to" when the decision is "defer". Never raises and does not mutate its arguments.
    """
    try:
        return _evaluate(batch, state)
    except Exception:  # safety net: the gate must never raise
        return {"decision": "review", "reasons": ["malformed"]}
