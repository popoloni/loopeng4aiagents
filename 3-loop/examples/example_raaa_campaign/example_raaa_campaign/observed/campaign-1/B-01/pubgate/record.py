"""Tamper-evident decision record (EDOD: Expect, Delegate, Observe, Decide)."""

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
    """Build a chained record. `prev` is the previous record's hash, or "" for the first.

    The inputs are deep-copied, so the returned record does not alias or mutate them.
    """
    parts = {
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    prev = copy.deepcopy(prev)
    return {
        "prev": prev,
        **parts,
        "hash": _digest(prev, parts["expect"], parts["delegate"], parts["observe"], parts["decide"]),
    }


def _record_is_valid(rec, expected_prev):
    if not isinstance(rec, dict):
        return False
    if any(key not in rec for key in ("prev", "hash") + _PARTS):
        return False
    if rec["prev"] != expected_prev:
        return False
    observe, decide = rec["observe"], rec["decide"]
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False
    try:
        expected = _digest(rec["prev"], rec["expect"], rec["delegate"], rec["observe"], rec["decide"])
    except (TypeError, ValueError):
        return False
    return rec["hash"] == expected


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index_of_first_invalid_record)."""
    try:
        items = list(records)
    except TypeError:
        return (False, 0)
    prev = ""
    for i, rec in enumerate(items):
        if not _record_is_valid(rec, prev):
            return (False, i)
        prev = rec["hash"]
    return (True, None)
