"""Tamper-evident EDOD decision record (M4).

A record has four parts (expect, delegate, observe, decide) and is chained to the
previous record by hash.
"""

import copy
import hashlib
import json

_CANDIDATE_KEY = "candidate_sha256"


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
    """Return a chained record dict. Arguments are copied, never mutated."""
    parts = {
        "expect": copy.deepcopy(expect),
        "delegate": copy.deepcopy(delegate),
        "observe": copy.deepcopy(observe),
        "decide": copy.deepcopy(decide),
    }
    return {
        "prev": prev,
        **parts,
        "hash": _digest(prev, parts["expect"], parts["delegate"],
                        parts["observe"], parts["decide"]),
    }


def _record_ok(record, expected_prev):
    if not isinstance(record, dict):
        return False
    keys = ("prev", "expect", "delegate", "observe", "decide", "hash")
    if any(k not in record for k in keys):
        return False
    if record["prev"] != expected_prev:
        return False
    try:
        digest = _digest(record["prev"], record["expect"], record["delegate"],
                         record["observe"], record["decide"])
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
    """Return (True, None) for a valid chain, else (False, index of first bad record)."""
    prev = ""
    for i, record in enumerate(records):
        if not _record_ok(record, prev):
            return False, i
        prev = record["hash"]
    return True, None
