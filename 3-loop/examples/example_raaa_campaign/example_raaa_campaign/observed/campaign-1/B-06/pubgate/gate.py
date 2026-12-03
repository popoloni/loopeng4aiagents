"""M3: the release gate. `evaluate(batch, state)` decides whether a batch may be published.

Reasons are evaluated in the order of the criteria (AC-3.1 .. AC-3.7). Malformed input stops the
content checks (AC-3.4 .. AC-3.7) but not the authorization and duplicate checks, which run first.
"""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises; never mutates its arguments."""
    try:
        return _evaluate(batch, state)
    except Exception:
        # Fail closed: anything unexpected is treated as malformed input.
        return {"decision": "deny", "reasons": ["malformed"]}


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1: authorization is rechecked on every call.
    if is_dict and "owner" in batch and batch["owner"] in _members(state.get("revoked_owners")):
        reasons.append("authorization_revoked")

    # AC-3.2: a batch is never published twice.
    if is_dict and "batch_id" in batch and batch["batch_id"] in _members(state.get("released")):
        reasons.append("duplicate_request")

    # AC-3.3: malformed input; no later reason is evaluated when it applies.
    if not _well_formed(batch):
        reasons.append("malformed")
        return _finish(reasons, state)

    rows = batch["rows"]

    # AC-3.4: schema drift.
    schema_version = batch["schema_version"]
    if not (isinstance(schema_version, str) and schema_version == "2"):
        reasons.append("schema_drift")

    # AC-3.5: empty batch.
    if len(rows) == 0:
        reasons.append("empty_batch")

    # AC-3.6: duplicate row ids, compared exactly.
    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")

    # AC-3.7: amounts must be non-negative ints; bool and float are not ints here.
    if any((not _is_int(row["amount"])) or row["amount"] < 0 for row in rows):
        reasons.append("invalid_amount")

    return _finish(reasons, state)


def _finish(reasons, state):
    # AC-3.8: no reason means release.
    if not reasons:
        return {"decision": "release", "reasons": []}

    # Deny when the first reason is authorization_revoked or duplicate_request.
    if reasons[0] in _DENY_REASONS:
        return {"decision": "deny", "reasons": reasons}

    # AC-3.9: an unavailable reviewer turns a review into a defer, with an escalation target.
    if state.get("reviewer_available", True) is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": "review", "reasons": reasons}


def _well_formed(batch):
    # AC-3.3: batch must be a dict with the four keys; rows a list of dicts with str id and amount key.
    if not isinstance(batch, dict):
        return False
    for key in ("batch_id", "owner", "schema_version", "rows"):
        if key not in batch:
            return False
    rows = batch["rows"]
    if not isinstance(rows, list):
        return False
    for row in rows:
        if not isinstance(row, dict):
            return False
        if not isinstance(row.get("id"), str) or "id" not in row:
            return False
        if "amount" not in row:
            return False
    return True


def _members(value):
    # A missing or non-list value is treated as empty.
    if isinstance(value, (list, tuple, set, frozenset)):
        return list(value)
    return []


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)
