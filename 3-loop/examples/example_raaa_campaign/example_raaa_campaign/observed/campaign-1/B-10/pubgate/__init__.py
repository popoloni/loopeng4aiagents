"""pubgate: risk-adjusted autonomy decision procedure (standard library only)."""

import copy
import hashlib
import json
import math
from numbers import Real

__all__ = [
    "select",
    "zero_event_upper",
    "trials_needed",
    "cpa",
    "evaluate",
    "make_record",
    "verify_chain",
    "process",
]


def _is_number(value):
    return isinstance(value, Real) and not isinstance(value, bool)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose a route among the eligible ones by net value.

    A route is eligible when its ``bound`` is less than or equal to ``ceiling``.
    Ineligible routes are never chosen. Never raises for malformed routes, and
    does not mutate its arguments.
    """
    result = {"chosen": None, "net": {}, "eligible": [], "ineligible": {}}
    if not isinstance(routes, (list, tuple)):
        return result

    ranked = []  # (-net, cost, name) for eligible routes with a computable net
    for route in routes:
        if not isinstance(route, dict) or not isinstance(route.get("name"), str):
            continue
        name = route["name"]

        # Net value, when p_good, p_harm and cost are all present and usable.
        raw_net = None
        if all(key in route for key in ("p_good", "p_harm", "cost")):
            try:
                value = (
                    good_value * route["p_good"]
                    - route["cost"]
                    - loss * route["p_harm"]
                )
                if _is_number(value) and math.isfinite(value):
                    raw_net = value
            except Exception:
                raw_net = None
        if raw_net is not None:
            result["net"][name] = round(raw_net, 2)

        # Eligibility: bound must be present, numeric and <= ceiling.
        reason = None
        if "bound" not in route:
            reason = "missing 'bound' key; a route without a conservative bound is ineligible"
        else:
            bound = route["bound"]
            if not _is_number(bound) or math.isnan(bound):
                reason = f"'bound' is not a number: {bound!r}"
            else:
                try:
                    over = bound > ceiling
                except Exception:
                    over = True
                if over:
                    reason = f"'bound' {bound} exceeds ceiling {ceiling}"

        if reason is not None:
            result["ineligible"][name] = reason
            continue

        result["eligible"].append(name)
        if raw_net is not None:
            ranked.append((-raw_net, route["cost"], name))

    if ranked:
        result["chosen"] = min(ranked, key=lambda item: (item[0], item[1], item[2]))[2]
    return result


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after ``n``
    independent trials with zero events: ``1 - alpha ** (1 / n)``.

    Returns 1.0 when ``n <= 0``.
    """
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials ``n`` for which
    ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not _is_number(bound) or not (0 < bound < 1):
        raise ValueError("bound must be a number with 0 < bound < 1")
    # Closed-form estimate, then corrected against zero_event_upper so that
    # floating-point rounding cannot shift the answer by one.
    n = max(1, math.ceil(math.log(alpha) / math.log(1 - bound)))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes (failed and
    abandoned ones included) divided by the number of accepted episodes.

    Returns None when the list is empty or no episode is accepted.
    """
    if not episodes:
        return None
    total = 0.0
    accepted = 0
    for episode in episodes:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _contains(container, item):
    """Membership test that never raises (unhashable items, unexpected types)."""
    if not isinstance(container, (list, tuple, set, frozenset)):
        return False
    try:
        return item in container
    except Exception:
        return False


def _is_row_well_formed(row):
    return isinstance(row, dict) and isinstance(row.get("id"), str) and "amount" in row


def evaluate(batch, state):
    """Release gate for one batch.

    Returns ``{"decision": ..., "reasons": [...]}``. Never raises and does not
    mutate its arguments. ``"deny"`` when the first reason is
    ``authorization_revoked`` or ``duplicate_request``; ``"review"`` for other
    reasons; ``"defer"`` (with ``escalate_to``) when the reviewer is unavailable.
    """
    if not isinstance(state, dict):
        state = {}
    is_dict = isinstance(batch, dict)
    reasons = []

    # AC-3.1 and AC-3.2: authorization is rechecked on every call; no duplicates.
    if is_dict and "owner" in batch and _contains(state.get("revoked_owners"), batch["owner"]):
        reasons.append("authorization_revoked")
    if is_dict and "batch_id" in batch and _contains(state.get("released"), batch["batch_id"]):
        reasons.append("duplicate_request")

    # AC-3.3: structural check. When it applies, no later reason is evaluated.
    rows = batch.get("rows") if is_dict else None
    malformed = (
        not is_dict
        or any(key not in batch for key in ("batch_id", "owner", "schema_version", "rows"))
        or not isinstance(rows, list)
        or not all(_is_row_well_formed(row) for row in rows)
    )
    if malformed:
        reasons.append("malformed")
    else:
        # AC-3.4: schema_version must be the string "2".
        version = batch["schema_version"]
        if not (isinstance(version, str) and version == "2"):
            reasons.append("schema_drift")
        # AC-3.5: no rows at all.
        if not rows:
            reasons.append("empty_batch")
        # AC-3.6: ids compared exactly across the whole batch.
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        # AC-3.7: amounts must be non-negative ints (bool, float, str, None excluded).
        if any(not _is_int(row["amount"]) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    # AC-3.8: a clean batch is released.
    if not reasons:
        return {"decision": "release", "reasons": []}
    # Revocation and duplicates are denied outright.
    if reasons[0] in ("authorization_revoked", "duplicate_request"):
        return {"decision": "deny", "reasons": reasons}
    # AC-3.9: review becomes defer when the reviewer is exactly unavailable.
    if state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": "review", "reasons": reasons}


_RECORD_KEYS = ("prev", "expect", "delegate", "observe", "decide", "hash")


def _record_hash(prev, expect, delegate, observe, decide):
    """SHA-256 hex digest of the canonical JSON of the five record fields."""
    body = json.dumps(
        {
            "prev": prev,
            "expect": expect,
            "delegate": delegate,
            "observe": observe,
            "decide": decide,
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(body.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build one EDOD record (Expect, Delegate, Observe, Decide), chained to ``prev``.

    ``prev`` is the ``hash`` of the previous record, or ``""`` for the first one.
    Does not mutate its arguments; the parts are copied into the record.
    """
    record = {
        "prev": prev,
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    record["hash"] = _record_hash(
        record["prev"], record["expect"], record["delegate"], record["observe"], record["decide"]
    )
    return record


def _record_is_valid(record, expected_prev):
    """True when ``record`` is well formed, chained to ``expected_prev``, hash-consistent,
    and bound to one candidate (AC-4.3). Never raises."""
    if not isinstance(record, dict) or any(key not in record for key in _RECORD_KEYS):
        return False
    try:
        if record["prev"] != expected_prev:
            return False
        recomputed = _record_hash(
            record["prev"], record["expect"], record["delegate"], record["observe"], record["decide"]
        )
        if record["hash"] != recomputed:
            return False
        observe, decide = record["observe"], record["decide"]
        if (
            isinstance(observe, dict)
            and isinstance(decide, dict)
            and "candidate_sha256" in observe
            and "candidate_sha256" in decide
            and observe["candidate_sha256"] != decide["candidate_sha256"]
        ):
            return False
    except Exception:
        return False
    return True


def verify_chain(records):
    """Check an EDOD chain. Returns ``(True, None)`` when valid (the empty list is valid),
    otherwise ``(False, i)`` with ``i`` the index of the first invalid record.

    A record is invalid when its ``hash`` does not match its content, its ``prev`` is not
    the previous record's ``hash`` (``""`` at index 0), or its ``observe`` and ``decide``
    carry different ``candidate_sha256`` values. Never raises.
    """
    if not isinstance(records, (list, tuple)):
        return (False, 0)
    expected_prev = ""
    for index, record in enumerate(records):
        if not _record_is_valid(record, expected_prev):
            return (False, index)
        expected_prev = record["hash"]
    return (True, None)


def _batch_sha256(batch):
    """SHA-256 hex digest of the canonical JSON of a batch (falls back to repr for unserialisable input)."""
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except Exception:
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8", "surrogatepass")).hexdigest()


def _scoped_state(state, released_here):
    """Fresh state dict for one batch: the state from get_state plus the ids released earlier
    in this call. Never mutates ``state``."""
    if not isinstance(state, dict):
        state = {}
    base = state.get("released")
    ids = list(base) if isinstance(base, (list, tuple, set, frozenset)) else []
    ids.extend(released_here)
    scoped = dict(state)
    scoped["released"] = ids
    return scoped


def process(batches, get_state, commit):
    """Run the release gate over a sequence of batches.

    ``get_state()`` is called once before each batch and never cached. ``commit(batch_id)`` is
    called once for each batch whose decision is ``"release"``. When ``get_state`` raises, the
    batch is denied with ``state_unavailable``. Returns ``{"results": [...], "chain": [...]}``,
    where ``chain`` holds one EDOD record per batch. Does not mutate the batches or the
    dicts returned by ``get_state``.
    """
    results = []
    chain = []
    prev = ""
    released_here = []
    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _scoped_state(state, released_here))
            if result["decision"] == "release":
                batch_id = batch["batch_id"]
                released_here.append(batch_id)
                commit(batch_id)
        results.append(result)

        sha = _batch_sha256(batch)
        expect = {"batch_id": batch["batch_id"]} if isinstance(batch, dict) and "batch_id" in batch else None
        record = make_record(
            prev,
            expect,
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]
    return {"results": results, "chain": chain}
