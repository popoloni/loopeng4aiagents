"""pubgate: risk-adjusted autonomy decision procedure (standard library only)."""

import copy
import hashlib
import json
import math
import numbers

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
    """True for real numbers, excluding bool (which is an int subclass)."""
    return isinstance(value, numbers.Real) and not isinstance(value, bool)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is a number less than or equal to
    ``ceiling``. Ineligible routes are never chosen, however high their net
    value. Among eligible routes the highest net value wins; ties go to the
    lower ``cost``, then to the alphabetically smaller name.

    Never raises for malformed routes; problems are reported in ``ineligible``.
    Does not mutate its arguments.
    """
    chosen = None
    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (name, net_value, cost, route index) for eligible routes

    for index, route in enumerate(routes or []):
        if not isinstance(route, dict):
            continue
        name = route.get("name")

        # Net value, when all three inputs are present and numeric.
        net_value = None
        if all(k in route for k in ("p_good", "p_harm", "cost")):
            p_good, p_harm, cost = route["p_good"], route["p_harm"], route["cost"]
            if _is_number(p_good) and _is_number(p_harm) and _is_number(cost):
                net_value = good_value * p_good - cost - loss * p_harm
                if math.isfinite(net_value):
                    net[name] = round(net_value, 2)
                else:
                    net_value = None

        # Eligibility (AC-1.1, AC-1.4).
        reason = None
        if "bound" not in route:
            reason = "route has no 'bound' key, so its harm bound is unknown"
        elif not _is_number(route["bound"]) or math.isnan(route["bound"]):
            reason = "bound %r is not a number" % (route["bound"],)
        elif route["bound"] > ceiling:
            reason = "bound %r exceeds ceiling %r" % (route["bound"], ceiling)
        else:
            missing = [k for k in ("p_good", "p_harm", "cost") if k not in route]
            if missing:
                reason = "missing %s, so no net value can be computed" % ", ".join(missing)
            elif net_value is None:
                reason = "net value is not a finite number"

        if reason is not None:
            ineligible[name] = reason
            continue

        eligible.append(name)
        candidates.append((name, net_value, route["cost"], index))

    if candidates:
        # Highest net; tie -> lower cost; then alphabetical name.
        best = min(candidates, key=lambda c: (-c[1], c[2], str(c[0]), c[3]))
        chosen = best[0]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after ``n``
    independent trials with zero events: ``1 - alpha ** (1 / n)``.

    For ``n <= 0`` returns ``1.0``.
    """
    if n <= 0:
        return 1.0
    return 1.0 - alpha ** (1.0 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials ``n`` such that
    ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not (_is_number(bound) and 0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1, got %r" % (bound,))
    # Closed-form starting point, corrected for floating-point error so the
    # result is exactly the smallest n meeting the inequality.
    estimate = math.log(alpha) / math.log(1.0 - bound)
    n = max(1, int(math.ceil(estimate)))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome.

    ``episodes`` is a list of ``{"cost": number, "accepted": bool}``. The cost
    of all episodes (failed and abandoned included) is divided by the number of
    accepted episodes. Returns ``None`` when the list is empty or nothing was
    accepted. Does not mutate its argument.
    """
    total = 0.0
    accepted = 0
    for episode in episodes or []:
        total += episode["cost"]
        if episode["accepted"] is True:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted


_DENY_REASONS = ("authorization_revoked", "duplicate_request")


def _listed(collection):
    """Items of a list-like state field as a list, or [] when it is not one.

    A list is used (not a set) so that membership tests never fail on
    unhashable values.
    """
    if isinstance(collection, (list, tuple, set, frozenset)):
        return list(collection)
    return []


def _is_int(value):
    """True for ints, excluding bool (which is an int subclass)."""
    return isinstance(value, int) and not isinstance(value, bool)


def _is_malformed(batch):
    """AC-3.3: batch is not a dict, lacks a required key, rows is not a list,
    or a row is not a dict with a str ``id`` and an ``amount`` key."""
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


def evaluate(batch, state):
    """Release gate for one batch (M3).

    Returns ``{"decision": ..., "reasons": [...]}``. Reasons are listed in
    criteria order. ``"release"`` when there are none, ``"deny"`` when the
    first reason is ``authorization_revoked`` or ``duplicate_request``, and
    ``"review"`` otherwise. When ``state["reviewer_available"]`` is exactly
    ``False`` a ``"review"`` becomes ``"defer"`` with ``reviewer_unavailable``
    appended and an ``escalate_to`` key added.

    Never raises: a non-dict ``state`` is treated as empty, and a malformed
    ``batch`` is reported as ``malformed``. Does not mutate its arguments.
    """
    if not isinstance(state, dict):
        state = {}
    reasons = []

    # AC-3.1 and AC-3.2 need only the owner and batch_id keys, so they are
    # checked whenever the batch is a dict, even when it is malformed.
    if isinstance(batch, dict):
        if "owner" in batch and batch["owner"] in _listed(state.get("revoked_owners")):
            reasons.append("authorization_revoked")
        if "batch_id" in batch and batch["batch_id"] in _listed(state.get("released")):
            reasons.append("duplicate_request")

    # AC-3.3: when malformed, no later reason is evaluated.
    if _is_malformed(batch):
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        # AC-3.4
        schema_version = batch["schema_version"]
        if not isinstance(schema_version, str) or schema_version != "2":
            reasons.append("schema_drift")
        # AC-3.5
        if len(rows) == 0:
            reasons.append("empty_batch")
        # AC-3.6: exact comparison of ids across the whole batch.
        ids = [row["id"] for row in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        # AC-3.7: bool, float, str, None are not int; negatives are invalid.
        if any(not _is_int(row["amount"]) or row["amount"] < 0 for row in rows):
            reasons.append("invalid_amount")

    # AC-3.8 and the deny/review split.
    if not reasons:
        decision = "release"
    elif reasons[0] in _DENY_REASONS:
        decision = "deny"
    else:
        decision = "review"

    # AC-3.9: an unavailable reviewer defers review decisions only.
    if decision == "review" and state.get("reviewer_available") is False:
        return {
            "decision": "defer",
            "reasons": reasons + ["reviewer_unavailable"],
            "escalate_to": state.get("owner_of_record"),
        }
    return {"decision": decision, "reasons": reasons}


_RECORD_PARTS = ("expect", "delegate", "observe", "decide")


def _record_hash(prev, expect, delegate, observe, decide):
    """SHA-256 hex digest of the canonical JSON of a record's content (AC-4.1)."""
    payload = json.dumps(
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
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build one chained EDOD decision record (M4, AC-4.1).

    ``prev`` is the ``hash`` of the previous record, or ``""`` for the first.
    The returned dict holds deep copies of the four parts, so later changes to
    the arguments do not alter the record. Does not mutate its arguments.
    """
    parts = {
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    digest = _record_hash(prev, parts["expect"], parts["delegate"],
                          parts["observe"], parts["decide"])
    return {
        "prev": prev,
        "expect": parts["expect"],
        "delegate": parts["delegate"],
        "observe": parts["observe"],
        "decide": parts["decide"],
        "hash": digest,
    }


def _record_is_valid(record, expected_prev):
    """True when one record is internally consistent and chained (AC-4.2, AC-4.3)."""
    if not isinstance(record, dict):
        return False
    for key in ("prev", "hash") + _RECORD_PARTS:
        if key not in record:
            return False
    if record["prev"] != expected_prev:
        return False
    try:
        digest = _record_hash(record["prev"], record["expect"], record["delegate"],
                              record["observe"], record["decide"])
    except (TypeError, ValueError):
        return False  # content that cannot be canonicalised cannot be verified
    if record["hash"] != digest:
        return False
    # AC-4.3: the decision must be bound to the candidate that was observed.
    observe, decide = record["observe"], record["decide"]
    if (isinstance(observe, dict) and isinstance(decide, dict)
            and "candidate_sha256" in observe and "candidate_sha256" in decide
            and observe["candidate_sha256"] != decide["candidate_sha256"]):
        return False
    return True


def verify_chain(records):
    """Verify a list of EDOD records (M4, AC-4.2, AC-4.3).

    Returns ``(True, None)`` for a valid chain (the empty list included).
    Otherwise returns ``(False, i)`` where ``i`` is the index of the first
    invalid record. A record is invalid when its ``hash`` does not match its
    content, when its ``prev`` is not the previous record's ``hash`` (``""``
    for index 0), or when its ``observe`` and ``decide`` carry different
    ``candidate_sha256`` values. A non-list ``records`` returns ``(False, None)``.
    Never raises; does not mutate its argument.
    """
    if not isinstance(records, (list, tuple)):
        return (False, None)
    expected_prev = ""
    for index, record in enumerate(records):
        if not _record_is_valid(record, expected_prev):
            return (False, index)
        expected_prev = record["hash"]
    return (True, None)


_STATE_UNAVAILABLE = "state_unavailable"


def _batch_sha256(batch):
    """SHA-256 hex digest of a batch's canonical JSON (AC-5.5).

    A batch that JSON cannot represent (for example one holding non-str keys
    mixed with str keys, or arbitrary objects) is hashed through its repr
    instead, so the chain still gets a stable digest.
    """
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = json.dumps(repr(batch), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def process(batches, get_state, commit):
    """Run the release gate over a sequence of batches (M5).

    ``get_state()`` is called once before each batch and its result is never
    cached. The state given to ``evaluate`` is a shallow copy of that result
    whose ``released`` list also holds the ids released earlier in this call.
    ``commit(batch_id)`` is called once, right after the decision, for each
    batch decided ``"release"``. When ``get_state()`` raises, that batch gets
    ``deny`` with ``state_unavailable`` and is not committed.

    Returns ``{"results": [...], "chain": [...]}``. ``chain`` holds one EDOD
    record per batch, built with ``make_record`` and chained from ``""``.
    Does not mutate ``batches`` or the dicts returned by ``get_state``.
    """
    results = []
    chain = []
    prev = ""
    released_here = []  # batch ids released earlier in this call (AC-5.2)

    for batch in batches or []:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": [_STATE_UNAVAILABLE]}
        else:
            base = state if isinstance(state, dict) else {}
            effective = dict(base)  # shallow copy: get_state's dict is not touched
            effective["released"] = _listed(base.get("released")) + list(released_here)
            result = evaluate(batch, effective)

        results.append(result)

        sha = _batch_sha256(batch)
        has_id = isinstance(batch, dict) and "batch_id" in batch
        record = make_record(
            prev,
            {"batch_id": batch["batch_id"] if has_id else None},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

        if result["decision"] == "release":
            released_here.append(batch["batch_id"])
            commit(batch["batch_id"])

    return {"results": results, "chain": chain}
