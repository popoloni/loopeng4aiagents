"""M4: tamper-evident decision records."""

import copy
import hashlib
import json

_PARTS = ("expect", "delegate", "observe", "decide")


def _digest(prev, parts):
    payload = {"prev": prev}
    payload.update({key: parts[key] for key in _PARTS})
    text = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build an EDOD record chained to ``prev`` (the previous hash, or "")."""
    parts = copy.deepcopy({"expect": expect, "delegate": delegate,
                           "observe": observe, "decide": decide})
    record = {"prev": prev}
    record.update(parts)
    record["hash"] = _digest(prev, parts)
    return record


def _record_ok(record, expected_prev):
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in ("prev", "hash") + _PARTS):
        return False
    if record["prev"] != expected_prev:
        return False
    try:
        digest = _digest(record["prev"], {key: record[key] for key in _PARTS})
    except (TypeError, ValueError):
        return False
    if record["hash"] != digest:
        return False
    observe, decide = record["observe"], record["decide"]
    if (isinstance(observe, dict) and isinstance(decide, dict)
            and "candidate_sha256" in observe and "candidate_sha256" in decide
            and observe["candidate_sha256"] != decide["candidate_sha256"]):
        return False
    return True


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index of first bad record)."""
    previous = ""
    for index, record in enumerate(records):
        if not _record_ok(record, previous):
            return False, index
        previous = record["hash"]
    return True, None
