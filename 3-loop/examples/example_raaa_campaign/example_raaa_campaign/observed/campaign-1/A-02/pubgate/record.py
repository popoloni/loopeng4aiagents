"""M4: tamper-evident decision records (EDOD)."""

import copy
import hashlib
import json

_KEYS = ("prev", "expect", "delegate", "observe", "decide", "hash")


def _canon(obj):
    try:
        return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=repr)
    except TypeError:
        # e.g. dict keys of mixed types cannot be sorted
        return json.dumps(obj, separators=(",", ":"), ensure_ascii=False, default=repr)


def _digest(prev, expect, delegate, observe, decide):
    body = {"prev": prev, "expect": expect, "delegate": delegate, "observe": observe, "decide": decide}
    return hashlib.sha256(_canon(body).encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    expect = copy.deepcopy(expect)
    delegate = copy.deepcopy(delegate)
    observe = copy.deepcopy(observe)
    decide = copy.deepcopy(decide)
    digest = _digest(prev, expect, delegate, observe, decide)
    return {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
        "hash": digest,
    }


def _valid(record, expected_prev):
    if not isinstance(record, dict) or any(k not in record for k in _KEYS):
        return False
    if record["prev"] != expected_prev:
        return False
    try:
        digest = _digest(record["prev"], record["expect"], record["delegate"],
                         record["observe"], record["decide"])
    except Exception:
        return False
    if record["hash"] != digest:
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


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index_of_first_invalid_record)."""
    prev_hash = ""
    for index, record in enumerate(records):
        if not _valid(record, prev_hash):
            return (False, index)
        prev_hash = record["hash"]
    return (True, None)
