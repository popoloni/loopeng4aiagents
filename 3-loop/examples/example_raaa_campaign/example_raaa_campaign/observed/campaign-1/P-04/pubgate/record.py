"""M4 - tamper-evident decision record: EDOD records chained by SHA-256."""

import copy
import hashlib
import json

_PARTS = ("expect", "delegate", "observe", "decide")


def _digest(prev, expect, delegate, observe, decide):
    payload = {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
    }
    text = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build one EDOD record chained to ``prev`` (the previous hash, or ``""``).

    Returns a dict with ``prev``, ``expect``, ``delegate``, ``observe``,
    ``decide`` and ``hash``. The arguments are copied, never mutated.
    """
    parts = {
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    digest = _digest(prev, parts["expect"], parts["delegate"], parts["observe"], parts["decide"])
    return {"prev": prev, **parts, "hash": digest}


def _record_ok(record, expected_prev):
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in ("prev", "hash") + _PARTS):
        return False
    if record["prev"] != expected_prev:
        return False
    try:
        digest = _digest(
            record["prev"],
            record["expect"],
            record["delegate"],
            record["observe"],
            record["decide"],
        )
    except (TypeError, ValueError):
        return False
    if record["hash"] != digest:
        return False
    # AC-4.3: a decision must be bound to the candidate that was observed.
    observe, decide = record["observe"], record["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False
    return True


def verify_chain(records):
    """Return ``(True, None)`` for a valid chain, else ``(False, i)``.

    ``i`` is the index of the first invalid record: its ``hash`` does not match
    its content, its ``prev`` is not the previous record's ``hash`` (``""`` for
    index 0), or its ``observe`` and ``decide`` name different candidates.
    """
    expected_prev = ""
    for i, record in enumerate(records):
        if not _record_ok(record, expected_prev):
            return False, i
        expected_prev = record["hash"]
    return True, None
