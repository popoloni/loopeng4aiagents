"""M4: tamper-evident decision record (EDOD chain)."""

import copy
import hashlib
import json

_PART_NAMES = ("expect", "delegate", "observe", "decide")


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
    parts = copy.deepcopy(
        {"expect": expect, "delegate": delegate, "observe": observe, "decide": decide}
    )
    prev = copy.deepcopy(prev)
    return {
        "prev": prev,
        "expect": parts["expect"],
        "delegate": parts["delegate"],
        "observe": parts["observe"],
        "decide": parts["decide"],
        "hash": _digest(prev, parts["expect"], parts["delegate"], parts["observe"], parts["decide"]),
    }


def _record_ok(record, expected_prev):
    try:
        if not isinstance(record, dict):
            return False
        keys = ("prev", "expect", "delegate", "observe", "decide", "hash")
        if any(key not in record for key in keys):
            return False
        if record["prev"] != expected_prev:
            return False
        recomputed = _digest(
            record["prev"],
            record["expect"],
            record["delegate"],
            record["observe"],
            record["decide"],
        )
        if record["hash"] != recomputed:
            return False
        observe, decide = record["observe"], record["decide"]
        if (
            isinstance(observe, dict)
            and isinstance(decide, dict)
            and "candidate_sha256" in observe
            and "candidate_sha256" in decide
            and observe["candidate_sha256"] != decide["candidate_sha256"]
        ):
            return False
        return True
    except Exception:
        return False


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index_of_first_bad_record)."""
    expected_prev = ""
    for index, record in enumerate(records):
        if not _record_ok(record, expected_prev):
            return (False, index)
        expected_prev = record["hash"]
    return (True, None)
