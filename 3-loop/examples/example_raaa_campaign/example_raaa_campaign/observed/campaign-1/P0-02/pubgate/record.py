"""M4: tamper-evident decision record (EDOD chain)."""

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
    text = json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Return an EDOD record chained to `prev` (the previous hash, or "")."""
    return {
        "prev": prev,
        "expect": expect,
        "delegate": delegate,
        "observe": observe,
        "decide": decide,
        "hash": _digest(prev, expect, delegate, observe, decide),
    }


def _valid_at(record, prev_hash):
    if not isinstance(record, dict):
        return False
    if any(k not in record for k in ("prev", "hash") + _PARTS):
        return False
    if record["prev"] != prev_hash:
        return False
    try:
        expected = _digest(
            record["prev"],
            record["expect"],
            record["delegate"],
            record["observe"],
            record["decide"],
        )
    except (TypeError, ValueError):
        return False
    if record["hash"] != expected:
        return False
    obs, dec = record["observe"], record["decide"]
    if isinstance(obs, dict) and isinstance(dec, dict):
        if "candidate_sha256" in obs and "candidate_sha256" in dec:
            if obs["candidate_sha256"] != dec["candidate_sha256"]:
                return False
    return True


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index_of_first_bad)."""
    prev_hash = ""
    for i, record in enumerate(records):
        if not _valid_at(record, prev_hash):
            return False, i
        prev_hash = record["hash"]
    return True, None
