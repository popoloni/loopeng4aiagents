"""M4: tamper-evident EDOD decision record (standard library only)."""

import copy
import hashlib
import json

_PART_KEYS = ("expect", "delegate", "observe", "decide")


def _canonical(prev, expect, delegate, observe, decide):
    payload = {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
    }
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _digest(prev, expect, delegate, observe, decide):
    return hashlib.sha256(
        _canonical(prev, expect, delegate, observe, decide).encode("utf-8")
    ).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Return a chained EDOD record. `prev` is the previous record's hash, or "" for the first."""
    parts = {
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    digest = _digest(prev, parts["expect"], parts["delegate"], parts["observe"], parts["decide"])
    return {
        "prev": prev,
        "expect": parts["expect"],
        "delegate": parts["delegate"],
        "observe": parts["observe"],
        "decide": parts["decide"],
        "hash": digest,
    }


def _record_is_valid(record, expected_prev):
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in _PART_KEYS) or "prev" not in record or "hash" not in record:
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
    if (
        isinstance(observe, dict)
        and isinstance(decide, dict)
        and "candidate_sha256" in observe
        and "candidate_sha256" in decide
        and observe["candidate_sha256"] != decide["candidate_sha256"]
    ):
        return False
    return True


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index_of_first_invalid_record)."""
    prev_hash = ""
    for i, record in enumerate(records):
        if not _record_is_valid(record, prev_hash):
            return False, i
        prev_hash = record["hash"]
    return True, None
