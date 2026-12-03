"""M3: the release gate."""

_REQUIRED_KEYS = ("batch_id", "owner", "schema_version", "rows")
_CONTAINERS = (list, tuple, set, frozenset)


def _is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def _contains(container, item):
    """Membership test that treats a non-container (or an unhashable item) as absent."""
    if not isinstance(container, _CONTAINERS):
        return False
    try:
        return item in container
    except TypeError:
        return False


def _is_malformed(batch):
    if not isinstance(batch, dict):
        return True
    if any(key not in batch for key in _REQUIRED_KEYS):
        return True
    rows = batch["rows"]
    if not isinstance(rows, list):
        return True
    for row in rows:
        if not isinstance(row, dict):
            return True
        if not isinstance(row.get("id"), str) or "amount" not in row:
            return True
    return False


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1 and AC-3.2 are checked on whatever identifiers the batch carries.
    if is_dict and "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
        reasons.append("authorization_revoked")
    if is_dict and "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
        reasons.append("duplicate_request")

    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        schema_version = batch["schema_version"]
        if not (isinstance(schema_version, str) and schema_version == "2"):
            reasons.append("schema_drift")
        if len(rows) == 0:
            reasons.append("empty_batch")
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        if any((not _is_int(row["amount"])) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    if not reasons:
        decision = "release"
    elif reasons[0] in ("authorization_revoked", "duplicate_request"):
        decision = "deny"
    else:
        decision = "review"

    if decision == "review" and state.get("reviewer_available", True) is False:
        reasons.append("reviewer_unavailable")
        return {
            "decision": "defer",
            "reasons": reasons,
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": decision, "reasons": reasons}


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises."""
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
