"""Release gate over one batch (SPEC M3)."""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _as_list(value):
    """Return ``value`` as a list when it is a collection, else an empty list."""
    if isinstance(value, (list, tuple, set, frozenset)):
        return list(value)
    return []


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _is_malformed(batch):
    """True when the batch shape is broken (AC-3.3)."""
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
        if not isinstance(row.get("id"), str) or "id" not in row:
            return True
        if "amount" not in row:
            return True
    return False


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}

    reasons = []

    # AC-3.1: authorization is rechecked on every call.
    owner = batch.get("owner") if isinstance(batch, dict) else None
    revoked = _as_list(state.get("revoked_owners"))
    if isinstance(batch, dict) and "owner" in batch and owner in revoked:
        reasons.append("authorization_revoked")

    # AC-3.2: a batch is never published twice.
    batch_id = batch.get("batch_id") if isinstance(batch, dict) else None
    released = _as_list(state.get("released"))
    if isinstance(batch, dict) and "batch_id" in batch and batch_id in released:
        reasons.append("duplicate_request")

    # AC-3.3: malformed; no later reason is evaluated when it applies.
    if _is_malformed(batch):
        reasons.append("malformed")
        return reasons

    # AC-3.4: schema drift.
    if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
        reasons.append("schema_drift")

    rows = batch["rows"]

    # AC-3.5: empty batch.
    if len(rows) == 0:
        reasons.append("empty_batch")

    # AC-3.6: duplicate row ids, compared exactly.
    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")

    # AC-3.7: invalid amounts (bool, float, str, None are not int; negatives are invalid).
    for row in rows:
        amount = row["amount"]
        if not _is_int(amount) or amount < 0:
            reasons.append("invalid_amount")
            break

    return reasons


def evaluate(batch, state):
    """Run the release gate on ``batch`` given ``state``.

    Returns ``{"decision": ..., "reasons": [...]}``. The decision is
    ``"release"`` with no reasons, ``"deny"`` when the first reason is
    ``authorization_revoked`` or ``duplicate_request``, ``"review"`` otherwise,
    and ``"defer"`` (with ``reviewer_unavailable`` and ``escalate_to``) when the
    reviewer is explicitly unavailable and the decision would be ``"review"``.
    Never raises and does not mutate its arguments.
    """
    try:
        reasons = _evaluate(batch, state)
    except Exception:
        reasons = ["malformed"]

    if not reasons:
        return {"decision": "release", "reasons": []}

    if reasons[0] in _DENY_REASONS:
        return {"decision": "deny", "reasons": reasons}

    if isinstance(state, dict) and state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": "review", "reasons": reasons}
