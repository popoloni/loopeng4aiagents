"""M3 — the release gate: decide whether one batch may be published."""

_REVIEW_FIELDS = ("batch_id", "owner", "schema_version", "rows")


def _contains(collection, value):
    """Membership test that never raises (values may be unhashable)."""
    if not isinstance(collection, (list, tuple, set, frozenset)):
        return False
    for item in collection:
        try:
            if item == value:
                return True
        except Exception:
            continue
    return False


def _is_malformed(batch):
    """True when the batch does not have the required shape (AC-3.3)."""
    if not isinstance(batch, dict):
        return True
    if any(k not in batch for k in _REVIEW_FIELDS):
        return True
    rows = batch["rows"]
    if not isinstance(rows, list):
        return True
    for row in rows:
        if not isinstance(row, dict):
            return True
        if not isinstance(row.get("id"), str) or "id" not in row:
            return True
        if "amount" not in row:
            return True
    return False


def _is_valid_amount(amount):
    """int that is not a bool, and not negative (AC-3.7)."""
    return isinstance(amount, int) and not isinstance(amount, bool) and amount >= 0


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises.

    Returns {"decision": "release" | "deny" | "review" | "defer", "reasons": [...]}.
    Reasons are listed in criteria order. A "defer" result also carries "escalate_to".
    """
    if not isinstance(state, dict):
        state = {}

    reasons = []
    batch_dict = batch if isinstance(batch, dict) else {}

    # AC-3.1: authorization is rechecked on every call.
    if "owner" in batch_dict and _contains(state.get("revoked_owners"), batch_dict["owner"]):
        reasons.append("authorization_revoked")

    # AC-3.2: a batch is never published twice.
    if "batch_id" in batch_dict and _contains(state.get("released"), batch_dict["batch_id"]):
        reasons.append("duplicate_request")

    # AC-3.3: malformed. When it applies, no later reason is evaluated.
    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        # AC-3.4: schema drift.
        if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
            reasons.append("schema_drift")
        # AC-3.5: empty batch.
        if len(rows) == 0:
            reasons.append("empty_batch")
        # AC-3.6: duplicate row ids, compared exactly.
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        # AC-3.7: invalid amounts.
        if any(not _is_valid_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    if not reasons:
        return {"decision": "release", "reasons": []}

    if reasons[0] in ("authorization_revoked", "duplicate_request"):
        decision = "deny"
    else:
        decision = "review"

    result = {"decision": decision, "reasons": reasons}

    # AC-3.9: an unavailable reviewer defers a would-be review.
    if decision == "review" and state.get("reviewer_available", True) is False:
        result["decision"] = "defer"
        result["reasons"] = reasons + ["reviewer_unavailable"]
        result["escalate_to"] = state.get("owner_of_record")

    return result
