"""M3 - the release gate.

evaluate(batch, state) checks one batch and returns {"decision", "reasons"}.
Reasons are listed in the order of the criteria in SPEC.md (AC-3.1 .. AC-3.7).
Decision: "release" with no reasons; "deny" when the first reason is
authorization_revoked or duplicate_request; otherwise "review". AC-3.9 turns
"review" into "defer" when the reviewer is unavailable.

evaluate never raises and never mutates its arguments.
"""

_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")
_DENY_FIRST = ("authorization_revoked", "duplicate_request")


def _as_collection(value):
    """Return value as a list if it is a list/tuple/set/frozenset, else an empty list."""
    if isinstance(value, (list, tuple, set, frozenset)):
        return list(value)
    return []


def _is_int(x):
    """An int that is not a bool."""
    return isinstance(x, int) and not isinstance(x, bool)


def _contains(collection, item):
    try:
        return item in collection
    except Exception:
        return False


def _row_malformed(row):
    return not (isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row)


def _malformed(batch):
    """True when the batch shape is broken (AC-3.3)."""
    if not isinstance(batch, dict):
        return True
    if any(k not in batch for k in _BATCH_KEYS):
        return True
    rows = batch["rows"]
    if not isinstance(rows, list):
        return True
    return any(_row_malformed(row) for row in rows)


def _decide(reasons):
    if not reasons:
        return "release"
    if reasons[0] in _DENY_FIRST:
        return "deny"
    return "review"


def evaluate(batch, state):
    """Run the release gate over one batch; see SPEC.md M3."""
    if not isinstance(state, dict):
        state = {}

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1 and AC-3.2 are checked first, on whatever identifiers the batch carries.
    if is_dict and "owner" in batch:
        if _contains(_as_collection(state.get("revoked_owners")), batch["owner"]):
            reasons.append("authorization_revoked")
    if is_dict and "batch_id" in batch:
        if _contains(_as_collection(state.get("released")), batch["batch_id"]):
            reasons.append("duplicate_request")

    # AC-3.3: when malformed applies, no later reason is evaluated.
    if _malformed(batch):
        reasons.append("malformed")
        return _result(reasons, state)

    # AC-3.4
    schema_version = batch["schema_version"]
    if not (isinstance(schema_version, str) and schema_version == "2"):
        reasons.append("schema_drift")

    rows = batch["rows"]

    # AC-3.5
    if len(rows) == 0:
        reasons.append("empty_batch")
    else:
        # AC-3.6: exact comparison of ids anywhere in the batch.
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")

    # AC-3.7
    if any(
        (not _is_int(row["amount"])) or row["amount"] < 0
        for row in rows
    ):
        reasons.append("invalid_amount")

    return _result(reasons, state)


def _result(reasons, state):
    decision = _decide(reasons)
    result = {"decision": decision, "reasons": reasons}

    # AC-3.9: an unavailable reviewer defers a "review" decision.
    if decision == "review" and state.get("reviewer_available") is False:
        result["decision"] = "defer"
        result["reasons"] = reasons + ["reviewer_unavailable"]
        result["escalate_to"] = state.get("owner_of_record")
    return result
