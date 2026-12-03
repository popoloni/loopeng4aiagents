"""M3 - the release gate: decide whether one batch may be published."""

_SCHEMA_VERSION = "2"
_REQUIRED_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")
_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _members(collection):
    """Items of a list-like state value; anything else counts as empty."""
    if isinstance(collection, (list, tuple, set, frozenset)):
        return list(collection)
    return []


def _contains(collection, value):
    return any(item == value for item in _members(collection))


def _is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def _valid_row(row):
    return isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row


def _finish(reasons, state):
    if not reasons:
        return {"decision": "release", "reasons": []}

    if reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    if decision == "review" and state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": decision, "reasons": reasons}


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}
    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1 and AC-3.2 are checked whenever their fields are readable.
    if is_dict and "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
        reasons.append("authorization_revoked")
    if is_dict and "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
        reasons.append("duplicate_request")

    # AC-3.3: when malformed applies, no later reason is evaluated.
    if (
        not is_dict
        or any(key not in batch for key in _REQUIRED_BATCH_KEYS)
        or not isinstance(batch["rows"], list)
        or not all(_valid_row(row) for row in batch["rows"])
    ):
        reasons.append("malformed")
        return _finish(reasons, state)

    schema_version = batch["schema_version"]
    if not (isinstance(schema_version, str) and schema_version == _SCHEMA_VERSION):
        reasons.append("schema_drift")

    rows = batch["rows"]
    if not rows:
        reasons.append("empty_batch")
    else:
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        if any(not _is_int(row["amount"]) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    return _finish(reasons, state)


def evaluate(batch, state):
    """Run the release gate on one ``batch`` given the ``state``.

    Returns ``{"decision": ..., "reasons": [...]}``. The decision is
    ``"release"`` when no reason applies, ``"deny"`` when the first reason is
    ``authorization_revoked`` or ``duplicate_request``, ``"review"`` otherwise,
    and ``"defer"`` for a review when ``state["reviewer_available"]`` is
    exactly ``False`` (then with ``reviewer_unavailable`` and ``escalate_to``).

    Never raises and never mutates its arguments.
    """
    try:
        return _evaluate(batch, state)
    except Exception:
        # Fail closed: an input the gate cannot read is never released.
        return {"decision": "review", "reasons": ["malformed"]}
