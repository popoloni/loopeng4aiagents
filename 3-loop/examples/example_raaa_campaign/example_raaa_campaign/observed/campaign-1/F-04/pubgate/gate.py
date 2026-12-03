"""M3 - the release gate: evaluate(batch, state) (SPEC.md, M3)."""

_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _contains(container, item):
    """Membership test that never raises (unhashable item, non-iterable container)."""
    try:
        return item in container
    except Exception:
        return False


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _is_malformed(batch):
    if not isinstance(batch, dict):
        return True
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


def _evaluate(batch, state):
    if not isinstance(state, dict):
        state = {}

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1: authorization is rechecked on every call.
    if is_dict and "owner" in batch:
        if _contains(state.get("revoked_owners", []), batch["owner"]):
            reasons.append("authorization_revoked")

    # AC-3.2: a batch is never published twice.
    if is_dict and "batch_id" in batch:
        if _contains(state.get("released", []), batch["batch_id"]):
            reasons.append("duplicate_request")

    # AC-3.3: when malformed applies, no later reason is evaluated.
    if _is_malformed(batch):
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

        # AC-3.6: ids are str (checked above), compared exactly.
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")

        # AC-3.7: bool, float, str, None are not valid amounts; negatives are not valid.
        if any(not _is_int(row["amount"]) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    # AC-3.8 / deny / review
    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    # AC-3.9: only a would-be review can be deferred, and only when the reviewer is
    # explicitly unavailable (exactly False; a missing key means available).
    if decision == "review" and state.get("reviewer_available", True) is False:
        reasons.append("reviewer_unavailable")
        return {
            "decision": "defer",
            "reasons": reasons,
            "escalate_to": state.get("owner_of_record"),
        }

    return {"decision": decision, "reasons": reasons}


def evaluate(batch, state):
    """Run the release gate on one batch. Never raises; does not mutate its arguments."""
    try:
        return _evaluate(batch, state)
    except Exception:
        # Safety net only: every path above is designed not to raise.
        return {"decision": "deny", "reasons": ["malformed"]}
