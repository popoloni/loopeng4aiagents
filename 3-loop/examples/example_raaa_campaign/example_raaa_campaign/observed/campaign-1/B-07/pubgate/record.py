"""M4: tamper-evident decision record.

An EDOD record has four dict parts (Expect, Delegate, Observe, Decide) and is
chained to the previous record by SHA-256 hash. ``make_record`` builds one
record; ``verify_chain`` checks a list of them and reports the first invalid index.
"""

import copy
import hashlib
import json

_PARTS = ("expect", "delegate", "observe", "decide")


def _digest(prev, expect, delegate, observe, decide):
    """SHA-256 hex digest over the canonical JSON of the record content."""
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
    """Build one chained record. ``prev`` is the previous record's hash, or ``""`` for the first.

    The returned dict holds deep copies of the parts, so later changes to the
    arguments do not affect the record. The arguments are not mutated.
    """
    expect = copy.deepcopy(expect)
    delegate = copy.deepcopy(delegate)
    observe = copy.deepcopy(observe)
    decide = copy.deepcopy(decide)
    return {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
        "hash": _digest(prev, expect, delegate, observe, decide),
    }


def _record_is_valid(record, expected_prev):
    """True when the record is well formed, chained to ``expected_prev``, hashes correctly
    and binds its decision to the observed candidate (AC-4.3)."""
    if not isinstance(record, dict):
        return False
    for key in ("prev", "hash") + _PARTS:
        if key not in record:
            return False
    if record["prev"] != expected_prev:
        return False
    if not isinstance(record["hash"], str):
        return False

    observe = record["observe"]
    decide = record["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False

    try:
        expected_hash = _digest(
            record["prev"], record["expect"], record["delegate"], record["observe"], record["decide"]
        )
    except (TypeError, ValueError):
        return False
    return record["hash"] == expected_hash


def verify_chain(records):
    """Check a chain of records.

    Returns ``(True, None)`` for a valid chain (the empty list is valid). Otherwise
    returns ``(False, i)`` where ``i`` is the index of the first invalid record. Never
    raises for malformed input, and does not mutate its argument.
    """
    if not isinstance(records, (list, tuple)):
        return (False, 0)

    prev = ""
    for index, record in enumerate(records):
        if not _record_is_valid(record, prev):
            return (False, index)
        prev = record["hash"]
    return (True, None)
