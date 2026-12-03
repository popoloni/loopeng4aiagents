"""M4 - Tamper-evident decision record (EDOD chain)."""

import copy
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
    """Build an EDOD record chained to ``prev`` (the previous hash, or "" for the first)."""
    parts = copy.deepcopy({"expect": expect, "delegate": delegate, "observe": observe, "decide": decide})
    digest = _digest(prev, parts["expect"], parts["delegate"], parts["observe"], parts["decide"])
    return {
        "prev": prev,
        "expect": parts["expect"],
        "delegate": parts["delegate"],
        "observe": parts["observe"],
        "decide": parts["decide"],
        "hash": digest,
    }


def verify_chain(records):
    """Return (True, None) for a valid chain, else (False, index_of_first_invalid_record)."""
    if not isinstance(records, (list, tuple)):
        return False, 0

    prev_hash = ""
    for index, record in enumerate(records):
        if not isinstance(record, dict) or any(
            k not in record for k in ("prev", "hash") + _PARTS
        ):
            return False, index
        if record["prev"] != prev_hash:
            return False, index
        try:
            expected = _digest(
                record["prev"], record["expect"], record["delegate"],
                record["observe"], record["decide"],
            )
        except (TypeError, ValueError):
            return False, index
        if expected != record["hash"]:
            return False, index

        observe, decide = record["observe"], record["decide"]
        if (
            isinstance(observe, dict)
            and isinstance(decide, dict)
            and "candidate_sha256" in observe
            and "candidate_sha256" in decide
            and observe["candidate_sha256"] != decide["candidate_sha256"]
        ):
            return False, index

        prev_hash = record["hash"]
    return True, None
