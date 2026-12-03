"""Tamper-evident EDOD decision records (M4)."""

import copy
import hashlib
import json

_KEYS = ("prev", "expect", "delegate", "observe", "decide")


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
    parts = {
        "prev": prev,
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    record = dict(parts)
    record["hash"] = _digest(**parts)
    return record


def _record_ok(record, index, prev_hash):
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in _KEYS + ("hash",)):
        return False
    if record["prev"] != prev_hash:
        return False
    try:
        expected = _digest(
            record["prev"],
            record["expect"],
            record["delegate"],
            record["observe"],
            record["decide"],
        )
    except (TypeError, ValueError):
        return False
    if record["hash"] != expected:
        return False
    observe, decide = record["observe"], record["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False
    return True


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index of the first invalid record)."""
    prev_hash = ""
    for index, record in enumerate(records):
        if not _record_ok(record, index, prev_hash):
            return False, index
        prev_hash = record["hash"]
    return True, None
