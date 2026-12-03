"""M4: tamper-evident decision record (EDOD chain).

``make_record`` builds one record with the four parts Expect, Delegate,
Observe and Decide, chained to the previous record by SHA-256. ``verify_chain``
checks a list of records and reports the index of the first invalid one.
Neither function mutates its arguments.
"""

import copy
import hashlib
import json

_PARTS = ("expect", "delegate", "observe", "decide")


def _digest(prev, expect, delegate, observe, decide):
    """SHA-256 hex digest of the canonical JSON of the record content (AC-4.1)."""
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
    """Return a record dict chained to ``prev`` (the previous hash, or ``""``)."""
    prev = copy.deepcopy(prev)
    parts = {
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    record = {"prev": prev}
    record.update(parts)
    record["hash"] = _digest(prev, parts["expect"], parts["delegate"],
                             parts["observe"], parts["decide"])
    return record


def _candidate_mismatch(record):
    """AC-4.3: True when observe and decide both carry candidate_sha256 and they differ."""
    observe = record.get("observe")
    decide = record.get("decide")
    if not isinstance(observe, dict) or not isinstance(decide, dict):
        return False
    if "candidate_sha256" in observe and "candidate_sha256" in decide:
        return observe["candidate_sha256"] != decide["candidate_sha256"]
    return False


def _record_ok(record, expected_prev):
    """True when a record has its parts, links to ``expected_prev``, and hashes correctly."""
    if not isinstance(record, dict):
        return False
    for key in ("prev", "hash") + _PARTS:
        if key not in record:
            return False
    if record["prev"] != expected_prev:
        return False
    try:
        recomputed = _digest(record["prev"], record["expect"], record["delegate"],
                             record["observe"], record["decide"])
    except (TypeError, ValueError):
        return False
    if record["hash"] != recomputed:
        return False
    if _candidate_mismatch(record):
        return False
    return True


def verify_chain(records):
    """Return ``(True, None)`` for a valid chain, else ``(False, i)`` for the first bad index."""
    expected_prev = ""
    try:
        items = list(records)
    except TypeError:
        return (False, 0)
    for i, record in enumerate(items):
        if not _record_ok(record, expected_prev):
            return (False, i)
        expected_prev = record["hash"]
    return (True, None)
