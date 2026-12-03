"""Release gate for one batch (M3, see SPEC.md AC-3.1 to AC-3.9).

`evaluate` never raises: any argument may be missing keys or be of the wrong type.
Neither argument is mutated.
"""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")
_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")
_COLLECTIONS = (list, tuple, set, frozenset)


def _contains(collection, item):
    """Membership test that treats non-collections as empty and unhashable items as absent."""
    if not isinstance(collection, _COLLECTIONS):
        return False
    try:
        return item in collection
    except TypeError:
        return False


def _row_ok(row):
    return isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row


def _malformed(batch):
    if not isinstance(batch, dict):
        return True
    if any(key not in batch for key in _BATCH_KEYS):
        return True
    rows = batch["rows"]
    if not isinstance(rows, list):
        return True
    return not all(_row_ok(row) for row in rows)


def evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}

    reasons = []
    if isinstance(batch, dict):
        if "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
            reasons.append("duplicate_request")

    if _malformed(batch):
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
        if any(type(row["amount"]) is not int or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    if decision == "review" and state.get("reviewer_available", True) is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": decision, "reasons": reasons}
