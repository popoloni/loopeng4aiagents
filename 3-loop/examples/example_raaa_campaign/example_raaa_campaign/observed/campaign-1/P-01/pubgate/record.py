"""M4: tamper-evident EDOD decision records (see SPEC.md, M4)."""

import copy
import hashlib
import json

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
    """Return a chained EDOD record whose hash covers prev and the four parts.

    The inputs are deep-copied so the returned record does not alias
    (and cannot be changed through) the caller's dicts.
    """
    prev = copy.deepcopy(prev)
    expect = copy.deepcopy(expect)
    delegate = copy.deepcopy(delegate)
    observe = copy.deepcopy(observe)
    decide = copy.deepcopy(decide)
    return {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
        "hash": _digest(prev, expect, delegate, observe, decide),
    }


def _is_valid_at(record, expected_prev):
    if not isinstance(record, dict):
        return False
    if any(key not in record for key in _PARTS + ("prev", "hash")):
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
    """Return (True, None) for a valid chain, else (False, index of first bad record).

    A record is bad when its hash does not match its content, its prev is not
    the previous record's hash (or "" for index 0), or its observe and decide
    carry differing candidate_sha256 values (AC-4.3). Never raises on malformed
    input; a malformed record is reported as invalid at its index.
    """
    try:
        items = list(records)
    except TypeError:
        return (False, 0)
    expected_prev = ""
    for i, record in enumerate(items):
        if not _is_valid_at(record, expected_prev):
            return (False, i)
        expected_prev = record["hash"]
    return (True, None)
