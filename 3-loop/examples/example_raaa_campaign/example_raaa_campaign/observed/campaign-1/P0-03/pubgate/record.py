"""M4: tamper-evident EDOD decision record (standard library only)."""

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
    """Return a chained EDOD record dict; the arguments are not mutated."""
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


def _record_ok(rec, expected_prev):
    """Check one record against the previous hash and its own content."""
    if not isinstance(rec, dict):
        return False
    for key in ("prev", "hash") + _PARTS:
        if key not in rec:
            return False
    if rec["prev"] != expected_prev:
        return False
    try:
        digest = _digest(rec["prev"], rec["expect"], rec["delegate"],
                         rec["observe"], rec["decide"])
    except (TypeError, ValueError):
        return False
    if rec["hash"] != digest:
        return False
    observe, decide = rec["observe"], rec["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False
    return True


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index of first bad record)."""
    if not isinstance(records, (list, tuple)):
        return (False, 0)
    prev = ""
    for i, rec in enumerate(records):
        if not _record_ok(rec, prev):
            return (False, i)
        prev = rec["hash"]
    return (True, None)
