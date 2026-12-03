"""Tamper-evident EDOD decision records (AC-4.1 to AC-4.3)."""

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
    text = json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build one chained record. `prev` is the previous record's hash, or ""."""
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


def _record_is_valid(record, expected_prev):
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in ("prev", "hash") + _PARTS):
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
    """Return (True, None) for a valid chain, else (False, index of first bad record)."""
    prev_hash = ""
    for i, record in enumerate(records):
        if not _record_is_valid(record, prev_hash):
            return (False, i)
        prev_hash = record["hash"]
    return (True, None)
