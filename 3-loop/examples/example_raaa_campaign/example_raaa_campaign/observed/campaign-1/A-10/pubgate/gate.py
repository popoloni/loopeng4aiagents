"""M3 - The release gate."""

from __future__ import annotations

_SEQUENCES = (list, tuple, set, frozenset)
_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _as_list(value) -> list:
    return list(value) if isinstance(value, _SEQUENCES) else []


def _contains(items, value) -> bool:
    return any(item is value or bool(item == value) for item in items)


def _well_formed(batch) -> bool:
    if not isinstance(batch, dict):
        return False
    if not all(k in batch for k in ("batch_id", "owner", "schema_version", "rows")):
        return False
    rows = batch["rows"]
    if not isinstance(rows, list):
        return False
    for row in rows:
        if not isinstance(row, dict):
            return False
        if not isinstance(row.get("id"), str) or "amount" not in row:
            return False
    return True


def _bad_amount(amount) -> bool:
    if isinstance(amount, bool) or not isinstance(amount, int):
        return True
    return amount < 0


def _finish(reasons: list, state: dict) -> dict:
    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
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


def _evaluate(batch, state: dict) -> dict:
    released = _as_list(state.get("released"))
    revoked = _as_list(state.get("revoked_owners"))
    reasons: list = []

    if isinstance(batch, dict):
        if "owner" in batch and _contains(revoked, batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(released, batch["batch_id"]):
            reasons.append("duplicate_request")

    if not _well_formed(batch):
        reasons.append("malformed")
        return _finish(reasons, state)

    rows = batch["rows"]
    schema = batch["schema_version"]
    if not (isinstance(schema, str) and schema == "2"):
        reasons.append("schema_drift")
    if len(rows) == 0:
        reasons.append("empty_batch")
    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")
    if any(_bad_amount(row["amount"]) for row in rows):
        reasons.append("invalid_amount")
    return _finish(reasons, state)


def evaluate(batch, state) -> dict:
    """Run the release gate on one batch. Never raises; arguments are not mutated."""
    if not isinstance(state, dict):
        state = {}
    try:
        return _evaluate(batch, state)
    except Exception:
        # Defensive last resort: anything we cannot interpret is treated as malformed.
        return {"decision": "review", "reasons": ["malformed"]}
