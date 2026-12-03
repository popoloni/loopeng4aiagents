"""M3: the release gate.

``evaluate`` runs the criteria over one batch and returns ``{"decision", "reasons"}``.
It never raises and never mutates its arguments.
"""

_CONTAINERS = (list, tuple, set, frozenset)
_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _member(item, container):
    """True when ``item`` is in ``container``; False for odd containers or unhashable items."""
    if not isinstance(container, _CONTAINERS):
        return False
    try:
        return item in container
    except Exception:
        return False


def _is_int(value):
    """True for int values, excluding bool."""
    return isinstance(value, int) and not isinstance(value, bool)


def _is_malformed(batch):
    """AC-3.3: True when the batch structure is unusable."""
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


def evaluate(batch, state):
    """Gate one batch against the given state.

    Returns ``{"decision": ..., "reasons": [...]}``. The decision is ``"release"``
    when no reason applies, ``"deny"`` when the first reason is ``authorization_revoked``
    or ``duplicate_request``, ``"review"`` otherwise, and ``"defer"`` when the
    reviewer is unavailable and the decision would have been ``"review"``.
    """
    if not isinstance(state, dict):
        state = {}

    reasons = []

    # AC-3.1 and AC-3.2 read the batch's owner and id, so they need a dict batch.
    if isinstance(batch, dict):
        if "owner" in batch and _member(batch["owner"], state.get("revoked_owners")):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _member(batch["batch_id"], state.get("released")):
            reasons.append("duplicate_request")

    # AC-3.3: a malformed batch gets no later reason.
    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        # AC-3.4
        if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
            reasons.append("schema_drift")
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

    # AC-3.8
    if not reasons:
        return {"decision": "release", "reasons": []}

    if reasons[0] in _DENY_REASONS:
        return {"decision": "deny", "reasons": reasons}

    # AC-3.9: a review becomes a defer when the reviewer is explicitly unavailable.
    if state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": "review", "reasons": reasons}
