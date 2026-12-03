"""M4 — tamper-evident EDOD decision record.

Each record has four parts (expect, delegate, observe, decide), a `prev` link to the
previous record's hash, and a `hash` over the content. Public functions never mutate
their arguments.
"""

import hashlib
import json


def _canonical(prev, expect, delegate, observe, decide):
    body = {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
    }
    return json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _digest(prev, expect, delegate, observe, decide):
    return hashlib.sha256(
        _canonical(prev, expect, delegate, observe, decide).encode("utf-8")
    ).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build a chained record. `prev` is the previous record's hash, or "" for the first."""
    parts = {
        "prev": prev,
        "expect": dict(expect),
        "delegate": dict(delegate),
        "observe": dict(observe),
        "decide": dict(decide),
    }
    parts["hash"] = _digest(
        parts["prev"], parts["expect"], parts["delegate"], parts["observe"], parts["decide"]
    )
    return parts


def _record_ok(record, expected_prev):
    if not isinstance(record, dict):
        return False
    keys = ("prev", "expect", "delegate", "observe", "decide", "hash")
    if any(k not in record for k in keys):
        return False
    if record["prev"] != expected_prev:
        return False
    try:
        digest = _digest(
            record["prev"], record["expect"], record["delegate"],
            record["observe"], record["decide"],
        )
    except (TypeError, ValueError):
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
    """Return (True, None) for a valid chain, else (False, index of first invalid record)."""
    prev = ""
    for i, record in enumerate(records):
        if not _record_ok(record, prev):
            return (False, i)
        prev = record["hash"]
    return (True, None)
