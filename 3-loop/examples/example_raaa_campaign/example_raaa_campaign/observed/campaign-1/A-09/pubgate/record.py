"""M4: tamper-evident EDOD decision records."""

import copy
import hashlib
import json

_PARTS = ("expect", "delegate", "observe", "decide")


def _canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _digest(prev, expect, delegate, observe, decide):
    body = {"prev": prev, "expect": expect, "delegate": delegate, "observe": observe, "decide": decide}
    return hashlib.sha256(_canonical(body).encode("utf-8")).hexdigest()


def make_record(prev, expect, delegate, observe, decide):
    """Build a record chained to ``prev`` (the previous hash, or "" for the first)."""
    parts = copy.deepcopy({"expect": expect, "delegate": delegate, "observe": observe, "decide": decide})
    return {
        "prev": prev,
        "expect": parts["expect"],
        "delegate": parts["delegate"],
        "observe": parts["observe"],
        "decide": parts["decide"],
        "hash": _digest(prev, parts["expect"], parts["delegate"], parts["observe"], parts["decide"]),
    }


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index of the first invalid record)."""
    expected_prev = ""
    for i, rec in enumerate(records):
        try:
            if not isinstance(rec, dict) or any(k not in rec for k in ("prev", "hash") + _PARTS):
                return False, i
            if rec["prev"] != expected_prev:
                return False, i
            if rec["hash"] != _digest(rec["prev"], rec["expect"], rec["delegate"],
                                      rec["observe"], rec["decide"]):
                return False, i
            obs, dec = rec["observe"], rec["decide"]
            if (isinstance(obs, dict) and isinstance(dec, dict)
                    and "candidate_sha256" in obs and "candidate_sha256" in dec
                    and obs["candidate_sha256"] != dec["candidate_sha256"]):
                return False, i
        except (TypeError, ValueError):
            return False, i
        expected_prev = rec["hash"]
    return True, None
