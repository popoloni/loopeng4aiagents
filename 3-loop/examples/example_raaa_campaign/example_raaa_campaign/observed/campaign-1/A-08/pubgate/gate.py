"""M3: the release gate."""

import copy

_DENY_REASONS = ("authorization_revoked", "duplicate_request")
_ROW_KEYS = ("batch_id", "owner", "schema_version", "rows")


def _contains(seq, value):
    """Membership test that never raises."""
    if not isinstance(seq, (list, tuple, set, frozenset)):
        return False
    try:
        return value in seq
    except TypeError:
        return False


def _is_valid_amount(amount):
    return isinstance(amount, int) and not isinstance(amount, bool) and amount >= 0


def _is_malformed(batch):
    if not isinstance(batch, dict):
        return True
    if any(key not in batch for key in _ROW_KEYS):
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
    """Apply the release criteria to one batch. Never raises."""
    try:
        return _evaluate(batch, state)
    except Exception:
        # Should be unreachable; if it ever happens, the batch is not released.
        return {"decision": "review", "reasons": ["malformed"]}


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1: authorization is rechecked on every call.
    if is_dict and "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
        reasons.append("authorization_revoked")

    # AC-3.2: a batch is never published twice.
    if is_dict and "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
        reasons.append("duplicate_request")

    # AC-3.3: when malformed, no later reason is evaluated.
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
        if not all(_is_valid_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    # AC-3.8 and the decision rule.
    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    # AC-3.9: an unavailable reviewer defers a review (never a deny or a release).
    if decision == "review" and state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": copy.deepcopy(state.get("owner_of_record")),
        }

    return {"decision": decision, "reasons": reasons}
