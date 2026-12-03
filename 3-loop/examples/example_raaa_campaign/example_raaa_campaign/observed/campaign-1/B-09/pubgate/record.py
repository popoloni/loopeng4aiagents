"""Tamper-evident decision record (EDOD: Expect, Delegate, Observe, Decide)."""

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
    """Build a record chained to `prev` (the previous record's hash, or "" for the first)."""
    record = {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
    }
    record["hash"] = _digest(prev, expect, delegate, observe, decide)
    return record


def _record_ok(record, expected_prev):
    if not isinstance(record, dict):
        return False
    for key in _PARTS + ("prev", "hash"):
        if key not in record:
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
    observe = record["observe"]
    decide = record["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False
    return True


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index of first invalid record)."""
    prev = ""
    for i, record in enumerate(records):
        if not _record_ok(record, prev):
            return (False, i)
        prev = record["hash"]
    return (True, None)
