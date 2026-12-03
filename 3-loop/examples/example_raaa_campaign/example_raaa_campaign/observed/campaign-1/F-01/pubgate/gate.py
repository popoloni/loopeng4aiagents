"""M3: the release gate.

``evaluate`` decides whether a batch is released, denied, reviewed or deferred.
Reasons are collected in the order of the criteria (AC-3.1 .. AC-3.7). A
malformed batch stops the checks after it. Neither argument is mutated, and
``evaluate`` never raises.
"""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _is_int(value):
    """True for int values that are not bool."""
    return isinstance(value, int) and not isinstance(value, bool)


def _contains(collection, item):
    """Membership test that treats an unusable collection as empty."""
    if not isinstance(collection, (list, tuple, set, frozenset)):
        return False
    try:
        return item in collection
    except Exception:
        return False


def _is_malformed(batch):
    """AC-3.3: the batch shape is unusable. Caller has checked ``batch`` is a dict."""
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
    """Run the release gate on one batch.

    Returns ``{"decision": ..., "reasons": [...]}``, plus ``escalate_to`` when
    the decision is ``"defer"``.
    """
    try:
        return _evaluate(batch, state)
    except Exception:
        # Should not happen; keep the contract that evaluate never raises.
        return {"decision": "review", "reasons": ["malformed"]}


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1 and AC-3.2 only need owner and batch_id, so they run before the shape check.
    if is_dict and "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
        reasons.append("authorization_revoked")
    if is_dict and "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
        reasons.append("duplicate_request")

    # AC-3.3: when malformed applies, no later reason is evaluated.
    if not is_dict or _is_malformed(batch):
        reasons.append("malformed")
        return _finish(reasons, state)

    rows = batch["rows"]

    # AC-3.4: schema_version must be exactly the string "2".
    if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
        reasons.append("schema_drift")

    # AC-3.5: no rows at all.
    if len(rows) == 0:
        reasons.append("empty_batch")

    # AC-3.6: ids compared exactly across the whole batch.
    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")

    # AC-3.7: amount must be a non-bool int and not negative.
    for row in rows:
        amount = row["amount"]
        if not _is_int(amount) or amount < 0:
            reasons.append("invalid_amount")
            break

    return _finish(reasons, state)


def _finish(reasons, state):
    """Turn the reason list into a decision, applying AC-3.9 to a review."""
    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    # AC-3.9: an unavailable reviewer defers a review; deny and release are never deferred.
    if decision == "review" and state.get("reviewer_available", True) is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": decision, "reasons": reasons}
