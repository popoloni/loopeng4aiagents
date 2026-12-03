"""M4 - Tamper-evident decision record (EDOD: Expect, Delegate, Observe, Decide)."""

from __future__ import annotations

import hashlib
import json
from copy import deepcopy

_PARTS = ("expect", "delegate", "observe", "decide")


def _digest(prev, expect, delegate, observe, decide) -> str:
    payload = {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
    }
    text = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide) -> dict:
    """Build a record chained to ``prev`` (the previous record's hash, or "" for the first)."""
    expect, delegate, observe, decide = (deepcopy(x) for x in (expect, delegate, observe, decide))
    return {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
        "hash": _digest(prev, expect, delegate, observe, decide),
    }


def _is_valid(record, expected_prev) -> bool:
    try:
        if not isinstance(record, dict):
            return False
        if any(k not in record for k in ("prev", "hash") + _PARTS):
            return False
        if record["prev"] != expected_prev:
            return False
        digest = _digest(
            record["prev"],
            record["expect"],
            record["delegate"],
            record["observe"],
            record["decide"],
        )
        if digest != record["hash"]:
            return False
        observe, decide = record["observe"], record["decide"]
        if isinstance(observe, dict) and isinstance(decide, dict):
            if "candidate_sha256" in observe and "candidate_sha256" in decide:
                if observe["candidate_sha256"] != decide["candidate_sha256"]:
                    return False
        return True
    except (TypeError, ValueError):
        return False


def verify_chain(records) -> tuple:
    """Return (True, None) for a valid chain, else (False, index of the first invalid record)."""
    expected_prev = ""
    for index, record in enumerate(records):
        if not _is_valid(record, expected_prev):
            return (False, index)
        expected_prev = record["hash"]
    return (True, None)
