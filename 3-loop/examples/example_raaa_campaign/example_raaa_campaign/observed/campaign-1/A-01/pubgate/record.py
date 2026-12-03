"""M4: tamper-evident decision records (EDOD: Expect, Delegate, Observe, Decide)."""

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
    text = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build a record chained to ``prev`` (the previous hash, or "" for the first)."""
    parts = copy.deepcopy({"expect": expect, "delegate": delegate, "observe": observe, "decide": decide})
    digest = _digest(prev, parts["expect"], parts["delegate"], parts["observe"], parts["decide"])
    return {
        "prev": prev,
        "expect": parts["expect"],
        "delegate": parts["delegate"],
        "observe": parts["observe"],
        "decide": parts["decide"],
        "hash": digest,
    }


def _valid(record, expected_prev):
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in ("prev", "hash") + _PARTS):
        return False
    if record["prev"] != expected_prev:
        return False
    if not all(isinstance(record[part], dict) for part in _PARTS):
        return False
    observe, decide = record["observe"], record["decide"]
    if "candidate_sha256" in observe and "candidate_sha256" in decide:
        if observe["candidate_sha256"] != decide["candidate_sha256"]:
            return False
    try:
        digest = _digest(record["prev"], record["expect"], record["delegate"],
                         record["observe"], record["decide"])
    except (TypeError, ValueError):
        return False
    return isinstance(record["hash"], str) and digest == record["hash"]


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index_of_first_invalid_record)."""
    expected_prev = ""
    for index, record in enumerate(records):
        if not _valid(record, expected_prev):
            return (False, index)
        expected_prev = record["hash"]
    return (True, None)
