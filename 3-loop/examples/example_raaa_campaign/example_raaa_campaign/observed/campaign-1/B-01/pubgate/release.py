"""Release gate: decide whether a batch may be published (SPEC M3).

Reasons are evaluated in the order of the acceptance criteria. Malformed input stops the
evaluation of every later reason. ``evaluate`` never raises and never mutates its arguments.
"""

_REQUIRED_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")
_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _contains(container, value):
    """True when ``value`` is a member of ``container``.

    A missing or non-container value counts as empty, so the answer is False.
    """
    if isinstance(container, (list, tuple)):
        try:
            return any(value == item for item in container)
        except Exception:
            return False
    if isinstance(container, (set, frozenset)):
        try:
            return value in container
        except TypeError:
            return False
    return False


def _is_malformed(batch):
    """AC-3.3: batch is not a dict, lacks a required key, rows is not a list, or a row is bad."""
    if not isinstance(batch, dict):
        return True
    if any(key not in batch for key in _REQUIRED_BATCH_KEYS):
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


def _bad_amount(amount):
    """AC-3.7: amount must be an int (bool excluded) and not negative."""
    if isinstance(amount, bool) or not isinstance(amount, int):
        return True
    return amount < 0


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}

    reasons = []

    # AC-3.1 and AC-3.2 read only the fields that are present, so they apply even to malformed batches.
    if isinstance(batch, dict):
        if "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
            reasons.append("duplicate_request")

    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        ids = [row["id"] for row in rows]

        if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
            reasons.append("schema_drift")
        if not rows:
            reasons.append("empty_batch")
        if len(set(ids)) < len(ids):
            reasons.append("duplicate_rows")
        if any(_bad_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    # AC-3.9: an unavailable reviewer defers a review decision; deny and release are never deferred.
    if decision == "review" and state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": decision, "reasons": reasons}


def evaluate(batch, state):
    """Run the release gate on one batch against the given state.

    Returns ``{"decision": ..., "reasons": [...]}`` where decision is ``"release"``, ``"deny"``,
    ``"review"`` or ``"defer"``. A deferred result also carries ``escalate_to``. Never raises.
    """
    try:
        return _evaluate(batch, state)
    except Exception:
        # Only reached on an internal fault; treat the batch as unusable rather than publish it.
        return {"decision": "review", "reasons": ["malformed"]}


__all__ = ["evaluate"]
