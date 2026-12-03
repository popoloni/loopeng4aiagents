"""M3: the release gate. evaluate never raises."""

from __future__ import annotations

from ._util import as_list, contains

_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _is_malformed(batch) -> bool:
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
        if "id" not in row or not isinstance(row["id"], str):
            return True
        if "amount" not in row:
            return True
    return False


def _bad_amount(amount) -> bool:
    if not (isinstance(amount, int) and not isinstance(amount, bool)):
        return True
    return amount < 0


def _finish(reasons: list, state: dict) -> dict:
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


def _evaluate(batch, state) -> dict:
    st = state if isinstance(state, dict) else {}
    revoked = as_list(st.get("revoked_owners"))
    released = as_list(st.get("released"))
    reasons: list = []

    # Authorization and duplicate checks run first, whenever the batch has the fields they need.
    if isinstance(batch, dict):
        if "owner" in batch and contains(revoked, batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and contains(released, batch["batch_id"]):
            reasons.append("duplicate_request")

    if _is_malformed(batch):
        reasons.append("malformed")
        return _finish(reasons, st)

    rows = batch["rows"]
    schema = batch["schema_version"]
    if not (isinstance(schema, str) and schema == "2"):
        reasons.append("schema_drift")
    if not rows:
        reasons.append("empty_batch")
    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")
    if any(_bad_amount(row["amount"]) for row in rows):
        reasons.append("invalid_amount")
    return _finish(reasons, st)


def evaluate(batch, state) -> dict:
    """Run the release gate on one batch. Returns {"decision": ..., "reasons": [...]}."""
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
