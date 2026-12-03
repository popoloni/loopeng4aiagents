"""M4: tamper-evident EDOD decision records."""

import copy
import hashlib
import json

_KEYS = ("prev", "expect", "delegate", "observe", "decide")


def _canon(obj):
    """Canonical JSON text. Falls back to repr() only for values JSON cannot encode."""
    try:
        return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        pass
    try:
        return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=repr)
    except (TypeError, ValueError):
        return repr(obj)


def _digest(prev, expect, delegate, observe, decide):
    body = {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
    }
    return hashlib.sha256(_canon(body).encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build a chained record. The arguments are copied, not referenced."""
    parts = copy.deepcopy({
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
    })
    parts["hash"] = _digest(
        parts["prev"], parts["expect"], parts["delegate"], parts["observe"], parts["decide"]
    )
    return parts


def _record_is_valid(record, expected_prev):
    if not isinstance(record, dict) or any(k not in record for k in _KEYS + ("hash",)):
        return False
    if record["prev"] != expected_prev:
        return False
    if record["hash"] != _digest(
        record["prev"], record["expect"], record["delegate"], record["observe"], record["decide"]
    ):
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
    """Return (True, None) for a valid chain, else (False, index of first bad record)."""
    prev_hash = ""
    for index, record in enumerate(records):
        if not _record_is_valid(record, prev_hash):
            return (False, index)
        prev_hash = record["hash"]
    return (True, None)
