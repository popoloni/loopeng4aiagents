"""M3 - the release gate (see SPEC.md, AC-3.1 to AC-3.9).

Stdlib only. ``evaluate`` never raises and never mutates its arguments.
"""

_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")
_DENY_FIRST = ("authorization_revoked", "duplicate_request")


def _contains(collection, item):
    """Membership test that treats an unusable collection or item as absent."""
    if not isinstance(collection, (list, tuple, set, frozenset)):
        return False
    try:
        return item in collection
    except TypeError:
        return False


def _is_int(value):
    """True for a real int; bool, float, str and None are not ints here."""
    return isinstance(value, int) and not isinstance(value, bool)


def _is_malformed(batch):
    """AC-3.3: the batch structure is unusable, so no later reason is evaluated."""
    if not isinstance(batch, dict):
        return True
    for key in _BATCH_KEYS:
        if key not in batch:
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
    """Run the release gate on one batch. Returns {"decision", "reasons"[, "escalate_to"]}."""
    st = state if isinstance(state, dict) else {}
    reasons = []

    # AC-3.1 and AC-3.2 come before AC-3.3 in the criteria order, so they are
    # checked even when the batch is malformed (as long as the keys exist).
    if isinstance(batch, dict):
        if "owner" in batch and _contains(st.get("revoked_owners"), batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(st.get("released"), batch["batch_id"]):
            reasons.append("duplicate_request")

    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        # AC-3.4
        if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
            reasons.append("schema_drift")
        rows = batch["rows"]
        # AC-3.5
        if len(rows) == 0:
            reasons.append("empty_batch")
        # AC-3.6
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        # AC-3.7
        if any((not _is_int(row["amount"])) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    if not reasons:
        decision = "release"  # AC-3.8
    elif reasons[0] in _DENY_FIRST:
        decision = "deny"
    else:
        decision = "review"

    result = {"decision": decision, "reasons": reasons}

    # AC-3.9: only a "review" outcome is turned into a "defer" when the reviewer is away.
    if decision == "review" and st.get("reviewer_available", True) is False:
        result = {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": st.get("owner_of_record"),
        }
    return result
