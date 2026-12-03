"""Tamper-evident decision record (SPEC.md, M4)."""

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
    """Build an EDOD record chained to `prev` (the previous record's hash, or "")."""
    return {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
        "hash": _digest(prev, expect, delegate, observe, decide),
    }


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index of first invalid record)."""
    expected_prev = ""
    for i, rec in enumerate(records):
        if not isinstance(rec, dict):
            return False, i
        try:
            if rec.get("prev") != expected_prev:
                return False, i
            recomputed = _digest(*(rec.get(k) for k in ("prev",) + _PARTS))
        except (TypeError, ValueError):
            return False, i
        if rec.get("hash") != recomputed:
            return False, i
        observe = rec.get("observe")
        decide = rec.get("decide")
        if isinstance(observe, dict) and isinstance(decide, dict):
            if "candidate_sha256" in observe and "candidate_sha256" in decide:
                if observe["candidate_sha256"] != decide["candidate_sha256"]:
                    return False, i
        expected_prev = rec.get("hash")
    return True, None
