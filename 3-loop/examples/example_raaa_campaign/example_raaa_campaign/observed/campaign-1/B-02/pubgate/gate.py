"""M3 — the release gate."""

_ROW_KEYS = ("id", "amount")
_BATCH_KEYS = ("batch_id", "owner", "schema_version", "rows")
_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _member(item, collection):
    """Membership test that never raises; anything that is not a plain collection is empty."""
    if not isinstance(collection, (list, tuple, set, frozenset)):
        return False
    try:
        return item in collection
    except Exception:
        return False


def _is_malformed_row(row):
    return not (isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row)


def _is_invalid_amount(amount):
    if isinstance(amount, bool) or not isinstance(amount, int):
        return True
    return amount < 0


def evaluate(batch, state):
    """Run the release gate on one batch.

    Returns ``{"decision": ..., "reasons": [...]}``. ``decision`` is ``"release"`` when no
    reason applies, ``"deny"`` when the first reason is ``authorization_revoked`` or
    ``duplicate_request``, and ``"review"`` otherwise. When the reviewer is known to be
    unavailable (``state["reviewer_available"] is False``) a would-be ``"review"`` becomes
    ``"defer"``, with ``reviewer_unavailable`` appended and an ``escalate_to`` key added.
    The arguments are never mutated and this function never raises.
    """
    if not isinstance(state, dict):
        state = {}

    reasons = []
    is_dict = isinstance(batch, dict)

    # AC-3.1: authorization is rechecked on every call.
    if is_dict and "owner" in batch and _member(batch["owner"], state.get("revoked_owners")):
        reasons.append("authorization_revoked")

    # AC-3.2: a batch is never published twice.
    if is_dict and "batch_id" in batch and _member(batch["batch_id"], state.get("released")):
        reasons.append("duplicate_request")

    # AC-3.3: malformed input; no later reason is evaluated.
    malformed = not is_dict or not all(k in batch for k in _BATCH_KEYS)
    if not malformed:
        rows = batch["rows"]
        malformed = not isinstance(rows, list) or any(_is_malformed_row(r) for r in rows)
    if malformed:
        reasons.append("malformed")
    else:
        rows = batch["rows"]

        # AC-3.4: schema drift.
        sv = batch["schema_version"]
        if not (isinstance(sv, str) and sv == "2"):
            reasons.append("schema_drift")

        # AC-3.5: empty batch.
        if len(rows) == 0:
            reasons.append("empty_batch")

        # AC-3.6: duplicate row ids, compared exactly.
        seen = set()
        duplicate = False
        for row in rows:
            if row["id"] in seen:
                duplicate = True
                break
            seen.add(row["id"])
        if duplicate:
            reasons.append("duplicate_rows")

        # AC-3.7: amounts must be non-negative ints (bool excluded).
        if any(_is_invalid_amount(row["amount"]) for row in rows):
            reasons.append("invalid_amount")

    # AC-3.8 / decision rules.
    if not reasons:
        return {"decision": "release", "reasons": []}
    if reasons[0] in _DENY_REASONS:
        return {"decision": "deny", "reasons": reasons}

    # AC-3.9: review becomes defer when the reviewer is known to be unavailable.
    if state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": "review", "reasons": reasons}
