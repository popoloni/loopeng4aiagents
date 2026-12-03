"""Tamper-evident EDOD decision record (M4).

A record has the parts expect, delegate, observe and decide, and is chained to the
previous record by its hash. `hash` is the SHA-256 of the canonical JSON of the
prev link and the four parts. verify_chain also enforces that a decision is bound
to the candidate that was observed (candidate_sha256 in observe and decide).
"""

import copy
import hashlib
import json

_PARTS = ("expect", "delegate", "observe", "decide")


def _digest(prev, expect, delegate, observe, decide):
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
    """Return a record dict chained to `prev` (the previous hash, or "" for the first)."""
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


def _record_ok(record, expected_prev):
    if not isinstance(record, dict):
        return False
    for key in ("prev", "hash") + _PARTS:
        if key not in record:
            return False
    if record["prev"] != expected_prev:
        return False
    try:
        digest = _digest(record["prev"], record["expect"], record["delegate"],
                         record["observe"], record["decide"])
    except (TypeError, ValueError):
        return False
    if digest != record["hash"]:
        return False
    observe, decide = record["observe"], record["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False
    return True


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index_of_first_invalid_record)."""
    prev = ""
    for i, record in enumerate(records):
        if not _record_ok(record, prev):
            return False, i
        prev = record["hash"]
    return True, None
