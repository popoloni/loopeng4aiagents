"""The release gate over one batch (M3).

``evaluate(batch, state)`` returns ``{"decision": ..., "reasons": [...]}`` and never raises.
Neither argument is mutated.
"""

_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")
_DENY_FIRST = ("authorization_revoked", "duplicate_request")


def _as_collection(value):
    """A list of the members of a list, tuple, set or frozenset; anything else is empty."""
    if isinstance(value, (list, tuple, set, frozenset)):
        return list(value)
    return []


def _contains(collection, value):
    """Membership by equality; any comparison failure counts as not a member."""
    try:
        return any(item == value for item in collection)
    except Exception:  # odd objects whose __eq__ misbehaves must not make evaluate raise
        return False


def _is_malformed(batch):
    """AC-3.3: batch is not a dict, lacks a required key, rows is not a list, or a row is bad."""
    if not isinstance(batch, dict):
        return True
    if any(key not in batch for key in _BATCH_KEYS):
        return True
    if not isinstance(batch["rows"], list):
        return True
    for row in batch["rows"]:
        if not isinstance(row, dict):
            return True
        if "id" not in row or not isinstance(row["id"], str):
            return True
        if "amount" not in row:
            return True
    return False


def _invalid_amount(amount):
    """AC-3.7: amount is not an int (a bool is not an int here), or is negative."""
    if not isinstance(amount, int) or isinstance(amount, bool):
        return True
    return amount < 0


def evaluate(batch, state):
    """Run the release gate on one batch.

    Reasons, in criteria order: ``authorization_revoked``, ``duplicate_request``,
    ``malformed``, ``schema_drift``, ``empty_batch``, ``duplicate_rows``, ``invalid_amount``.
    ``malformed`` stops the later checks. Decision: ``release`` with no reason, ``deny``
    when the first reason is ``authorization_revoked`` or ``duplicate_request``, otherwise
    ``review``. When the reviewer is unavailable (``reviewer_available`` is exactly False)
    a ``review`` becomes ``defer``, ``reviewer_unavailable`` is appended, and ``escalate_to``
    is set to ``state.get("owner_of_record")``.
    """
    if not isinstance(state, dict):
        state = {}
    revoked = _as_collection(state.get("revoked_owners"))
    released = _as_collection(state.get("released"))

    reasons = []

    # AC-3.1 and AC-3.2 come first in the criteria and need only owner and batch_id.
    if isinstance(batch, dict):
        if "owner" in batch and _contains(revoked, batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(released, batch["batch_id"]):
            reasons.append("duplicate_request")

    if _is_malformed(batch):
        reasons.append("malformed")  # no later reason is evaluated
    else:
        # AC-3.4
        schema_version = batch["schema_version"]
        if not isinstance(schema_version, str) or schema_version != "2":
            reasons.append("schema_drift")

        rows = batch["rows"]
        # AC-3.5
        if not rows:
            reasons.append("empty_batch")

        # AC-3.6: ids compared exactly, anywhere in the batch
        seen = set()
        for row in rows:
            if row["id"] in seen:
                reasons.append("duplicate_rows")
                break
            seen.add(row["id"])

        # AC-3.7
        if any(_invalid_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    if not reasons:
        decision = "release"  # AC-3.8
    elif reasons[0] in _DENY_FIRST:
        decision = "deny"
    else:
        decision = "review"

    result = {"decision": decision, "reasons": reasons}

    # AC-3.9: a missing key means the reviewer is available; only exactly False defers.
    if decision == "review" and state.get("reviewer_available", True) is False:
        reasons.append("reviewer_unavailable")
        result["decision"] = "defer"
        result["escalate_to"] = state.get("owner_of_record")

    return result
