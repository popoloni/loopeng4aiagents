"""M3 - The release gate."""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")
_COLLECTIONS = (list, tuple, set, frozenset)


def _as_collection(value):
    return value if isinstance(value, _COLLECTIONS) else ()


def _contains(collection, item):
    try:
        return item in collection
    except Exception:
        return False


def _well_formed(batch):
    if not isinstance(batch, dict):
        return False
    if not all(k in batch for k in ("batch_id", "owner", "schema_version", "rows")):
        return False
    rows = batch["rows"]
    if not isinstance(rows, list):
        return False
    return all(
        isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row
        for row in rows
    )


def _bad_amount(amount):
    return isinstance(amount, bool) or not isinstance(amount, int) or amount < 0


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1: authorization is rechecked on every call.
    if is_dict and "owner" in batch and _contains(
        _as_collection(state.get("revoked_owners")), batch["owner"]
    ):
        reasons.append("authorization_revoked")

    # AC-3.2: a batch is never published twice.
    if is_dict and "batch_id" in batch and _contains(
        _as_collection(state.get("released")), batch["batch_id"]
    ):
        reasons.append("duplicate_request")

    # AC-3.3: when the batch is malformed, no later reason is evaluated.
    if not _well_formed(batch):
        reasons.append("malformed")
    else:
        if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
            reasons.append("schema_drift")
        rows = batch["rows"]
        if not rows:
            reasons.append("empty_batch")
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        if any(_bad_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    # AC-3.9: an unavailable reviewer defers a would-be review.
    if decision == "review" and state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": decision, "reasons": reasons}


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises; arguments are not mutated."""
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
