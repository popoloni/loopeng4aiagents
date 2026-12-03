"""The tamper-evident EDOD decision record (M4).

``make_record(prev, expect, delegate, observe, decide)`` builds one chained record.
``verify_chain(records)`` returns ``(True, None)`` for a valid chain, or ``(False, i)``
where ``i`` is the index of the first invalid record. Neither function mutates its arguments.
"""

import copy
import hashlib
import json

_PARTS = ("expect", "delegate", "observe", "decide")


def _digest(prev, expect, delegate, observe, decide):
    """SHA-256 hex digest of the canonical JSON of the five fields (AC-4.1)."""
    body = {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
    }
    text = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Return ``{"prev", "expect", "delegate", "observe", "decide", "hash"}`` (AC-4.1)."""
    parts = {
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    record = {"prev": prev}
    record.update(parts)
    record["hash"] = _digest(prev, parts["expect"], parts["delegate"], parts["observe"], parts["decide"])
    return record


def _is_valid(record, expected_prev):
    """One record: its prev links to the previous hash, its hash matches, and AC-4.3 holds."""
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in ("prev", "hash") + _PARTS):
        return False
    if record["prev"] != expected_prev:
        return False
    observe, decide = record["observe"], record["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False  # AC-4.3: the decision is bound to a different candidate
    try:
        expected = _digest(record["prev"], record["expect"], record["delegate"],
                           record["observe"], record["decide"])
    except (TypeError, ValueError):
        return False  # content that cannot be serialised cannot match any hash
    return record["hash"] == expected


def verify_chain(records):
    """``(True, None)`` for a valid chain, else ``(False, i)`` for the first invalid index (AC-4.2)."""
    if not isinstance(records, (list, tuple)):
        return (False, 0)
    prev = ""
    for index, record in enumerate(records):
        if not _is_valid(record, prev):
            return (False, index)
        prev = record["hash"]
    return (True, None)
