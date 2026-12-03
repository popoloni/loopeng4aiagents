"""M3: the release gate (see SPEC.md, AC-3.1 to AC-3.9)."""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _as_collection(value):
    """Return value when it is a usable collection, otherwise an empty tuple."""
    if isinstance(value, (list, tuple, set, frozenset)):
        return value
    return ()


def _contains(collection, item):
    """Membership test that never raises (e.g. an unhashable item in a set)."""
    try:
        return item in collection
    except TypeError:
        return False


def _is_int(value):
    """An int, but not a bool."""
    return isinstance(value, int) and not isinstance(value, bool)


def _is_row_well_formed(row):
    return isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row


def _is_malformed(batch):
    if not isinstance(batch, dict):
        return True
    for key in ("batch_id", "owner", "schema_version", "rows"):
        if key not in batch:
            return True
    rows = batch["rows"]
    if not isinstance(rows, list):
        return True
    return not all(_is_row_well_formed(row) for row in rows)


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises and never mutates its arguments."""
    if not isinstance(state, dict):
        state = {}
    revoked = _as_collection(state.get("revoked_owners"))
    released = _as_collection(state.get("released"))

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1 and AC-3.2 are checked first, from whatever keys the batch carries.
    if is_dict and "owner" in batch and _contains(revoked, batch["owner"]):
        reasons.append("authorization_revoked")
    if is_dict and "batch_id" in batch and _contains(released, batch["batch_id"]):
        reasons.append("duplicate_request")

    # AC-3.3: when the batch is malformed, no later reason is evaluated.
    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        schema_version = batch["schema_version"]
        rows = batch["rows"]
        ids = [row["id"] for row in rows]

        # AC-3.4
        if not (isinstance(schema_version, str) and schema_version == "2"):
            reasons.append("schema_drift")
        # AC-3.5
        if not rows:
            reasons.append("empty_batch")
        # AC-3.6
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        # AC-3.7
        if any((not _is_int(row["amount"])) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    # AC-3.8 and the deny/review rule.
    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    # AC-3.9: only an exact False means the reviewer is unavailable.
    if decision == "review" and state.get("reviewer_available", True) is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": decision, "reasons": reasons}
