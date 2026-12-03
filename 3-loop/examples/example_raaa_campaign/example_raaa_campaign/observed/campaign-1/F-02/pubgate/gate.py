"""Release gate: decide whether a batch may be published.

Spec reference: SPEC.md, M3 (AC-3.1 to AC-3.9).

Reasons are checked in the order of the criteria. ``malformed`` stops the
checks that come after it (AC-3.3); the revocation and duplicate checks come
before it and still run whenever their keys are present.
"""

_REQUIRED_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")


def _as_collection(value):
    """Return ``value`` as a list when it is a list, tuple or set, else an empty list."""
    if isinstance(value, (list, tuple, set, frozenset)):
        return list(value)
    return []


def _contains(collection, item):
    """Membership test that never raises (unhashable items fall back to equality)."""
    try:
        return any(item == member for member in collection)
    except Exception:
        return False


def _is_valid_row_shape(row):
    """A row is well-formed when it is a dict with a str ``id`` and an ``amount`` key."""
    return isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row


def _is_valid_amount(amount):
    """An amount is a non-negative int; bool, float, str and None are rejected."""
    return isinstance(amount, int) and not isinstance(amount, bool) and amount >= 0


def evaluate(batch, state):
    """Run the release gate on one batch.

    Returns ``{"decision": ..., "reasons": [...]}``, plus ``escalate_to`` when the
    decision is ``"defer"``. Never raises, and does not mutate its arguments.
    """
    if not isinstance(state, dict):
        state = {}
    released = _as_collection(state.get("released"))
    revoked = _as_collection(state.get("revoked_owners"))

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1 and AC-3.2: authorization and duplicate checks.
    if is_dict and "owner" in batch and _contains(revoked, batch["owner"]):
        reasons.append("authorization_revoked")
    if is_dict and "batch_id" in batch and _contains(released, batch["batch_id"]):
        reasons.append("duplicate_request")

    # AC-3.3: malformed. No later reason is evaluated when it applies.
    malformed = (
        not is_dict
        or any(key not in batch for key in _REQUIRED_BATCH_KEYS)
        or not isinstance(batch["rows"], list)
        or not all(_is_valid_row_shape(row) for row in batch["rows"])
    )
    if malformed:
        reasons.append("malformed")
    else:
        rows = batch["rows"]

        # AC-3.4: schema drift.
        schema_version = batch["schema_version"]
        if not (isinstance(schema_version, str) and schema_version == "2"):
            reasons.append("schema_drift")

        # AC-3.5: empty batch.
        if len(rows) == 0:
            reasons.append("empty_batch")

        # AC-3.6: duplicate row ids (exact comparison, anywhere in the batch).
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")

        # AC-3.7: invalid amounts.
        if not all(_is_valid_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    # Decision: deny for revocation or duplicate (first reason), review otherwise,
    # release when there is no reason (AC-3.8).
    if not reasons:
        decision = "release"
    elif reasons[0] in ("authorization_revoked", "duplicate_request"):
        decision = "deny"
    else:
        decision = "review"

    result = {"decision": decision, "reasons": reasons}

    # AC-3.9: a missing reviewer is deferred, never a deny or a release.
    if decision == "review" and state.get("reviewer_available") is False:
        result["decision"] = "defer"
        result["reasons"] = reasons + ["reviewer_unavailable"]
        result["escalate_to"] = state.get("owner_of_record")

    return result
