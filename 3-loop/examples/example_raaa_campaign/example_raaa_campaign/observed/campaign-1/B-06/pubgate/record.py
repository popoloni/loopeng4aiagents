"""M4: tamper-evident EDOD decision record (standard library only)."""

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
    """Return a chained EDOD record dict with keys prev, expect, delegate, observe, decide, hash."""
    return {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
        "hash": _digest(prev, expect, delegate, observe, decide),
    }


def _candidate_mismatch(record):
    observe = record.get("observe")
    decide = record.get("decide")
    if not isinstance(observe, dict) or not isinstance(decide, dict):
        return False
    if "candidate_sha256" not in observe or "candidate_sha256" not in decide:
        return False
    return observe["candidate_sha256"] != decide["candidate_sha256"]


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index of first invalid record)."""
    prev_hash = ""
    for i, rec in enumerate(records):
        if not isinstance(rec, dict):
            return (False, i)
        if any(k not in rec for k in _PARTS + ("prev", "hash")):
            return (False, i)
        if rec["prev"] != prev_hash:
            return (False, i)
        try:
            expected = _digest(rec["prev"], rec["expect"], rec["delegate"], rec["observe"], rec["decide"])
        except (TypeError, ValueError):
            return (False, i)
        if rec["hash"] != expected:
            return (False, i)
        if _candidate_mismatch(rec):
            return (False, i)
        prev_hash = rec["hash"]
    return (True, None)
