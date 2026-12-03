"""M4: tamper-evident EDOD decision records."""

from __future__ import annotations

import copy
import hashlib
import json


def _digest(prev, expect, delegate, observe, decide) -> str:
    payload = json.dumps(
        {"prev": prev, "expect": expect, "delegate": delegate, "observe": observe, "decide": decide},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide) -> dict:
    """Build one chained record. The parts are deep-copied, so later mutation does not alter it."""
    expect, delegate, observe, decide = (copy.deepcopy(p) for p in (expect, delegate, observe, decide))
    return {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
        "hash": _digest(prev, expect, delegate, observe, decide),
    }


def _record_ok(record, expected_prev) -> bool:
    if not isinstance(record, dict):
        return False
    if record.get("prev") != expected_prev:
        return False
    observe, decide = record.get("observe"), record.get("decide")
    if isinstance(observe, dict) and isinstance(decide, dict):
        if "candidate_sha256" in observe and "candidate_sha256" in decide:
            if observe["candidate_sha256"] != decide["candidate_sha256"]:
                return False
    try:
        digest = _digest(
            record.get("prev"),
            record.get("expect"),
            record.get("delegate"),
            observe,
            decide,
        )
    except (TypeError, ValueError):
        return False
    return record.get("hash") == digest


def verify_chain(records) -> tuple:
    """Return (True, None) for a valid chain, else (False, index_of_first_bad_record)."""
    prev = ""
    for i, record in enumerate(records):
        if not _record_ok(record, prev):
            return (False, i)
        prev = record["hash"]
    return (True, None)
