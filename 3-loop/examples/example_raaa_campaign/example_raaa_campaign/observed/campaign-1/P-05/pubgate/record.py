"""Tamper-evident EDOD decision record (M4, see SPEC.md)."""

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
    text = json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build a record chained to `prev` (the previous hash, or "" for the first)."""
    return {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
        "hash": _digest(prev, expect, delegate, observe, decide),
    }


def _record_ok(record, expected_prev):
    """Return True when one record is internally consistent and linked correctly."""
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in ("prev", "hash") + _PARTS):
        return False
    if record["prev"] != expected_prev:
        return False
    try:
        expected_hash = _digest(
            record["prev"],
            record["expect"],
            record["delegate"],
            record["observe"],
            record["decide"],
        )
    except (TypeError, ValueError):
        return False
    if record["hash"] != expected_hash:
        return False
    observe = record["observe"]
    decide = record["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False
    return True


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index of first bad record)."""
    try:
        items = list(records)
    except TypeError:
        return (False, 0)
    prev = ""
    for index, record in enumerate(items):
        if not _record_ok(record, prev):
            return (False, index)
        prev = record["hash"]
    return (True, None)
