"""Release gate (M3): decide whether a batch may be published.

``evaluate(batch, state)`` returns ``{"decision": ..., "reasons": [...]}``.
Reasons are listed in the order of the criteria. ``decision`` is
``"release"`` with no reasons, ``"deny"`` when the first reason is
``authorization_revoked`` or ``duplicate_request``, and ``"review"`` otherwise.

Neither argument is mutated, and ``evaluate`` never raises.
"""

REQUIRED_KEYS = ("batch_id", "owner", "schema_version", "rows")


def _as_list(value):
    return value if isinstance(value, list) else []


def _is_row_well_formed(row):
    return isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row


def _is_valid_amount(amount):
    return type(amount) is int and amount >= 0


def evaluate(batch, state):
    """Apply the release criteria to ``batch`` given the publication ``state``."""
    if not isinstance(state, dict):
        state = {}
    released = _as_list(state.get("released"))
    revoked_owners = _as_list(state.get("revoked_owners"))

    reasons = []

    # The first two checks need only the batch's identity fields, so they can
    # run even when the batch is otherwise malformed.
    if isinstance(batch, dict):
        if "owner" in batch and batch["owner"] in revoked_owners:
            reasons.append("authorization_revoked")
        if "batch_id" in batch and batch["batch_id"] in released:
            reasons.append("duplicate_request")

    if not isinstance(batch, dict) or any(k not in batch for k in REQUIRED_KEYS):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        if not isinstance(rows, list) or not all(_is_row_well_formed(r) for r in rows):
            reasons.append("malformed")
        else:
            if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
                reasons.append("schema_drift")
            if len(rows) == 0:
                reasons.append("empty_batch")
            ids = [r["id"] for r in rows]
            if len(set(ids)) != len(ids):
                reasons.append("duplicate_rows")
            if not all(_is_valid_amount(r["amount"]) for r in rows):
                reasons.append("invalid_amount")

    if not reasons:
        decision = "release"
    elif reasons[0] in ("authorization_revoked", "duplicate_request"):
        decision = "deny"
    else:
        decision = "review"

    return {"decision": decision, "reasons": reasons}
