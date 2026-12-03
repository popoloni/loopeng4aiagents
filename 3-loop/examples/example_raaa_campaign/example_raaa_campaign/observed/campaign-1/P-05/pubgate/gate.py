"""M3: the release gate, ``evaluate(batch, state)``.

Reasons are collected in the order of the criteria. ``authorization_revoked``
and ``duplicate_request`` are checked whenever the batch carries the fields
they need. ``malformed`` stops every later check. ``evaluate`` never raises.
"""

_DENY_FIRST = ("authorization_revoked", "duplicate_request")
_SEQUENCE_TYPES = (list, tuple, set, frozenset)


def _as_state(state):
    return state if isinstance(state, dict) else {}


def _collection(state, key):
    value = state.get(key)
    if isinstance(value, _SEQUENCE_TYPES):
        return value
    return ()


def _contains(collection, item):
    try:
        return item in collection
    except Exception:
        return False


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _row_ok(row):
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
    return not all(_row_ok(row) for row in rows)


def _evaluate(batch, state):
    st = _as_state(state)
    reasons = []

    if isinstance(batch, dict):
        if "owner" in batch and _contains(
            _collection(st, "revoked_owners"), batch["owner"]
        ):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(
            _collection(st, "released"), batch["batch_id"]
        ):
            reasons.append("duplicate_request")

    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        schema_version = batch["schema_version"]
        if not (isinstance(schema_version, str) and schema_version == "2"):
            reasons.append("schema_drift")

        rows = batch["rows"]
        if len(rows) == 0:
            reasons.append("empty_batch")

        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")

        if any(not _is_int(row["amount"]) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_FIRST:
        decision = "deny"
    else:
        decision = "review"

    if decision == "review" and st.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": st.get("owner_of_record"),
        }
    return {"decision": decision, "reasons": reasons}


def evaluate(batch, state):
    """Run the release gate on one batch. Never mutates or raises."""
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
