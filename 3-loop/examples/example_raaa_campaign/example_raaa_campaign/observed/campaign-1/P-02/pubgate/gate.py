"""M3: the release gate. `evaluate` checks one batch against a publication state."""

_DENY_FIRST = ("authorization_revoked", "duplicate_request")
_REQUIRED_KEYS = ("batch_id", "owner", "schema_version", "rows")
_COLLECTIONS = (list, tuple, set, frozenset)


def _as_collection(value):
    """Return the value if it is a collection we can test membership on, else an empty tuple."""
    if isinstance(value, _COLLECTIONS):
        return value
    return ()


def _contains(collection, item):
    try:
        return item in collection
    except Exception:
        return False


def _is_plain_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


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


def evaluate(batch, state):
    """Run the release gate on `batch` given `state`. Never raises and never mutates its arguments."""
    if not isinstance(state, dict):
        state = {}
    revoked = _as_collection(state.get("revoked_owners"))
    released = _as_collection(state.get("released"))

    reasons = []

    # AC-3.1 and AC-3.2: checked first, on whatever the batch says, when its fields are present.
    if isinstance(batch, dict):
        if "owner" in batch and _contains(revoked, batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(released, batch["batch_id"]):
            reasons.append("duplicate_request")

    # AC-3.3: when malformed applies, no later reason is evaluated.
    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        # AC-3.4
        schema_version = batch["schema_version"]
        if not (isinstance(schema_version, str) and schema_version == "2"):
            reasons.append("schema_drift")
        # AC-3.5
        if len(rows) == 0:
            reasons.append("empty_batch")
        # AC-3.6
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        # AC-3.7
        if any(not _is_plain_int(row["amount"]) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    # AC-3.8 and the deny/review split.
    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_FIRST:
        decision = "deny"
    else:
        decision = "review"

    # AC-3.9: an unavailable reviewer turns a review into a defer, escalated to the owner of record.
    if decision == "review" and state.get("reviewer_available", True) is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": decision, "reasons": reasons}
