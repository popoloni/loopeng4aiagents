"""Release gate (M3): evaluate one batch against the publication state.

The reasons are checked in the order of the criteria. Authorization and
duplicate checks read the batch only when its fields are present, because they
come before the malformed check. When the batch is malformed, no later reason is
evaluated. Neither argument is mutated, and evaluate never raises.
"""

_COLLECTIONS = (list, tuple, set, frozenset)


def _as_collection(value):
    """Return value if it is a list, tuple, set or frozenset, else an empty tuple."""
    return value if isinstance(value, _COLLECTIONS) else ()


def _contains(collection, item):
    try:
        return item in _as_collection(collection)
    except Exception:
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
        if not isinstance(row, dict):
            return True
        if not isinstance(row.get("id"), str) or "amount" not in row:
            return True
    return False


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}
    reasons = []

    if isinstance(batch, dict):
        if "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
            reasons.append("duplicate_request")

    if _is_malformed(batch):
        reasons.append("malformed")
        return _decide(reasons, state)

    if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
        reasons.append("schema_drift")

    rows = batch["rows"]
    if len(rows) == 0:
        reasons.append("empty_batch")

    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")

    for row in rows:
        amount = row["amount"]
        if not _is_int(amount) or amount < 0:
            reasons.append("invalid_amount")
            break

    return _decide(reasons, state)


def _decide(reasons, state):
    if not reasons:
        return {"decision": "release", "reasons": []}
    if reasons[0] in ("authorization_revoked", "duplicate_request"):
        return {"decision": "deny", "reasons": reasons}
    if state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": "review", "reasons": reasons}


def evaluate(batch, state):
    """Return {"decision": ..., "reasons": [...]} for one batch.

    Never raises: any unexpected failure yields a review on "malformed".
    """
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
