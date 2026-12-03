"""M4: the tamper-evident decision record. `make_record` chains a record; `verify_chain` checks a chain."""

import hashlib
import json

_CANDIDATE_KEY = "candidate_sha256"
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
    """Return an EDOD record chained to `prev` (the previous record's hash, or "" for the first)."""
    parts = {"expect": expect, "delegate": delegate, "observe": observe, "decide": decide}
    record = {"prev": prev}
    for name in _PARTS:
        record[name] = parts[name]
    record["hash"] = _digest(prev, expect, delegate, observe, decide)
    return record


def _record_is_valid(record, expected_prev):
    """Check one record against the expected previous hash. Never raises."""
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in ("prev", "hash") + _PARTS):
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
    observe, decide = record["observe"], record["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if _CANDIDATE_KEY in observe and _CANDIDATE_KEY in decide:
            if observe[_CANDIDATE_KEY] != decide[_CANDIDATE_KEY]:
                return False
    return True


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index of the first invalid record)."""
    expected_prev = ""
    for index, record in enumerate(records):
        if not _record_is_valid(record, expected_prev):
            return (False, index)
        expected_prev = record["hash"]
    return (True, None)
