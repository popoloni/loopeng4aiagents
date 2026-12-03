"""Tamper-evident decision record (M4).

An EDOD record holds four dict parts (Expect, Delegate, Observe, Decide) and is
chained to the previous record by its SHA-256 ``hash``.

``make_record`` builds a record; ``verify_chain`` checks a list of records and
returns ``(True, None)`` or ``(False, index_of_first_invalid_record)``.

Neither function mutates its arguments.
"""

import hashlib
import json

_HASHED_FIELDS = ("prev", "expect", "delegate", "observe", "decide")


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
    """Return a record chained to ``prev`` (the previous record's hash, or ``""``)."""
    record = {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
    }
    record["hash"] = _digest(prev, expect, delegate, observe, decide)
    return record


def _record_is_valid(record, expected_prev):
    if not isinstance(record, dict):
        return False
    try:
        if record.get("prev") != expected_prev:
            return False
        if any(field not in record for field in _HASHED_FIELDS) or "hash" not in record:
            return False
        digest = _digest(*(record[field] for field in _HASHED_FIELDS))
    except (TypeError, ValueError):
        return False
    if record["hash"] != digest:
        return False
    observe = record["observe"]
    decide = record["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False
    return True


def verify_chain(records):
    """Return ``(True, None)`` if ``records`` is a valid chain, else ``(False, i)``.

    ``i`` is the index of the first invalid record: its ``hash`` does not match
    its content, its ``prev`` is not the previous record's ``hash`` (``""`` for
    index 0), or its ``observe`` and ``decide`` bind different candidates.
    """
    expected_prev = ""
    for index, record in enumerate(records):
        if not _record_is_valid(record, expected_prev):
            return False, index
        expected_prev = record["hash"]
    return True, None
