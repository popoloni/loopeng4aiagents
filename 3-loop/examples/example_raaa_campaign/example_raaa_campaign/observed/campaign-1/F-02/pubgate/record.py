"""Tamper-evident decision record (EDOD: Expect, Delegate, Observe, Decide).

Spec reference: SPEC.md, M4 (AC-4.1 to AC-4.3).

Each record is a dict with the keys ``prev``, ``expect``, ``delegate``,
``observe``, ``decide`` and ``hash``. ``hash`` is the SHA-256 of the canonical
JSON of the other five keys, and ``prev`` links the record to the hash of the
record before it (``""`` for the first one).
"""

import copy
import hashlib
import json

_PARTS = ("expect", "delegate", "observe", "decide")


def _digest(prev, expect, delegate, observe, decide):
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
    """Build one chained record. Does not mutate its arguments.

    ``prev`` is the ``hash`` of the previous record, or ``""`` for the first one.
    """
    parts = {
        "prev": prev,
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    parts["hash"] = _digest(
        parts["prev"], parts["expect"], parts["delegate"], parts["observe"], parts["decide"]
    )
    return parts


def _candidates_differ(record):
    """AC-4.3: True when observe and decide both carry candidate_sha256 and they differ."""
    observe = record.get("observe")
    decide = record.get("decide")
    if not (isinstance(observe, dict) and isinstance(decide, dict)):
        return False
    if "candidate_sha256" not in observe or "candidate_sha256" not in decide:
        return False
    return observe["candidate_sha256"] != decide["candidate_sha256"]


def _is_valid_at(record, expected_prev):
    """True when the record is well-formed, hash-consistent, linked and candidate-bound."""
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in ("prev", "hash") + _PARTS):
        return False
    try:
        expected_hash = _digest(
            record["prev"], record["expect"], record["delegate"],
            record["observe"], record["decide"],
        )
    except (TypeError, ValueError):
        return False
    if record["hash"] != expected_hash:
        return False
    if record["prev"] != expected_prev:
        return False
    if _candidates_differ(record):
        return False
    return True


def verify_chain(records):
    """Check a chain of records (AC-4.2, AC-4.3).

    Returns ``(True, None)`` for a valid chain (including the empty list), or
    ``(False, i)`` where ``i`` is the index of the first invalid record.
    Does not mutate its argument and does not raise on malformed input.
    """
    try:
        items = list(records)
    except TypeError:
        return (False, 0)

    expected_prev = ""
    for index, record in enumerate(items):
        if not _is_valid_at(record, expected_prev):
            return (False, index)
        expected_prev = record["hash"]
    return (True, None)
