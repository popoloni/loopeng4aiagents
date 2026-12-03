"""Release gate (M3): evaluate one batch against the publication state."""

_REQUIRED_KEYS = ("batch_id", "owner", "schema_version", "rows")


def _contains(collection, item):
    """Membership test that never raises; non-collections count as empty."""
    if not isinstance(collection, (list, tuple, set, frozenset)):
        return False
    try:
        return item in collection
    except TypeError:
        return False


def _well_formed(batch):
    """AC-3.3: structural check. Returns False when `malformed` applies."""
    if not isinstance(batch, dict):
        return False
    if any(key not in batch for key in _REQUIRED_KEYS):
        return False
    rows = batch["rows"]
    if not isinstance(rows, list):
        return False
    for row in rows:
        if not isinstance(row, dict):
            return False
        if not isinstance(row.get("id"), str) or "amount" not in row:
            return False
    return True


def _bad_amount(amount):
    """AC-3.7: a bool is not an int here; floats, strings and None are not ints."""
    if isinstance(amount, bool) or not isinstance(amount, int):
        return True
    return amount < 0


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}
    reasons = []

    # AC-3.1 and AC-3.2 are checked first, and they do not depend on batch shape.
    if isinstance(batch, dict):
        if "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
            reasons.append("duplicate_request")

    # AC-3.3: when malformed applies, no later reason is evaluated.
    if not _well_formed(batch):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        schema_version = batch["schema_version"]
        # AC-3.4
        if not (isinstance(schema_version, str) and schema_version == "2"):
            reasons.append("schema_drift")
        # AC-3.5
        if len(rows) == 0:
            reasons.append("empty_batch")
        # AC-3.6: exact comparison of ids, anywhere in the batch.
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        # AC-3.7
        if any(_bad_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    # Decision: deny on authorization or duplicate, review on any other reason, else release.
    if "authorization_revoked" in reasons or "duplicate_request" in reasons:
        decision = "deny"
    elif reasons:
        decision = "review"
    else:
        decision = "release"

    # AC-3.9: an unavailable reviewer defers a review decision, never a deny or a release.
    if decision == "review" and state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": decision, "reasons": reasons}


def evaluate(batch, state):
    """Return {"decision": ..., "reasons": [...]}. Never raises."""
    try:
        return _evaluate(batch, state)
    except Exception:
        # Defensive fallback: anything unexpected is held for review, never released.
        return {"decision": "review", "reasons": ["malformed"]}
