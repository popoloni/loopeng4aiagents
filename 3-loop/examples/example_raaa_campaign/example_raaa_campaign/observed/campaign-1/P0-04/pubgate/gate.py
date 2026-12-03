"""M3 release gate: ``evaluate(batch, state) -> {"decision": ..., "reasons": [...]}``.

Reasons are evaluated in the order of the criteria (AC-3.1 .. AC-3.7) and listed in that
order. ``evaluate`` never raises and never mutates its arguments.
"""

_REVIEWER_KEY = "reviewer_available"


def _seq(value):
    """Return ``value`` if it is a list, tuple or set; otherwise an empty tuple."""
    if isinstance(value, (list, tuple, set, frozenset)):
        return value
    return ()


def _contains(collection, item):
    try:
        return item in collection
    except Exception:
        return False


def _is_row(row):
    return isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row


def _well_formed(batch):
    if not isinstance(batch, dict):
        return False
    for key in ("batch_id", "owner", "schema_version", "rows"):
        if key not in batch:
            return False
    rows = batch["rows"]
    if not isinstance(rows, list):
        return False
    return all(_is_row(row) for row in rows)


def _bad_amount(amount):
    if not isinstance(amount, int) or isinstance(amount, bool):
        return True
    return amount < 0


def _finish(reasons, state):
    """Turn the list of applicable reasons into the result dict (AC-3.8, AC-3.9)."""
    if not reasons:
        return {"decision": "release", "reasons": []}

    if reasons[0] in ("authorization_revoked", "duplicate_request"):
        decision = "deny"
    else:
        decision = "review"

    if decision == "review" and state.get(_REVIEWER_KEY, True) is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": decision, "reasons": reasons}


def _evaluate(batch, state):
    st = state if isinstance(state, dict) else {}
    revoked = _seq(st.get("revoked_owners"))
    released = _seq(st.get("released"))

    reasons = []

    # AC-3.1 and AC-3.2 are checked whenever the fields they need are present.
    if isinstance(batch, dict):
        if "owner" in batch and _contains(revoked, batch["owner"]):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and _contains(released, batch["batch_id"]):
            reasons.append("duplicate_request")

    # AC-3.3: a malformed batch stops here; no later reason is evaluated.
    if not _well_formed(batch):
        reasons.append("malformed")
        return _finish(reasons, st)

    # AC-3.4: schema_version must be the string "2".
    if not (isinstance(batch["schema_version"], str) and batch["schema_version"] == "2"):
        reasons.append("schema_drift")

    rows = batch["rows"]

    # AC-3.5
    if len(rows) == 0:
        reasons.append("empty_batch")

    # AC-3.6: exact comparison of ids anywhere in the batch.
    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        reasons.append("duplicate_rows")

    # AC-3.7: amounts must be non-negative ints (bool, float, str, None are not).
    if any(_bad_amount(row["amount"]) for row in rows):
        reasons.append("invalid_amount")

    return _finish(reasons, st)


def evaluate(batch, state):
    """Run the release gate on ``batch`` given ``state``. Never raises."""
    try:
        return _evaluate(batch, state)
    except Exception:
        return {"decision": "review", "reasons": ["malformed"]}
