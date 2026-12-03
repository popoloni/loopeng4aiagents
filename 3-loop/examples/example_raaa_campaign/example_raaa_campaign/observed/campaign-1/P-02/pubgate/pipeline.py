"""M5: the pipeline. `process` runs the release gate over a sequence of batches and records each decision."""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_COLLECTIONS = (list, tuple, set, frozenset)


def _batch_sha256(batch):
    """SHA-256 hex digest of the canonical JSON form of `batch` (repr as a fallback for non-JSON values)."""
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
        return hashlib.sha256(text.encode("utf-8")).hexdigest()
    except Exception:
        return hashlib.sha256(repr(batch).encode("utf-8", "backslashreplace")).hexdigest()


def _jsonable(value):
    """Return the value unchanged when it is JSON-serializable, else its repr, so the record can be hashed."""
    try:
        json.dumps(value)
        return value
    except Exception:
        return repr(value)


def _released_ids(state):
    """Copy of the `released` ids in `state`, or an empty list when it is missing or not a collection."""
    released = state.get("released")
    if isinstance(released, _COLLECTIONS):
        return list(released)
    return []


def process(batches, get_state, commit):
    """Run the release gate over `batches` in order.

    `get_state()` is called before each batch and never cached. Ids released earlier in this call are added to
    the state's `released` list. `commit(batch_id)` is called once for each batch decided "release". Input
    batches and state dicts are never mutated.
    """
    results = []
    chain = []
    prev = ""
    released_here = []

    for batch in batches:
        sha = _batch_sha256(batch)
        batch_id = batch.get("batch_id") if isinstance(batch, dict) else None
        expect = {"batch_id": _jsonable(batch_id)}

        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            if isinstance(state, dict):
                merged = dict(state)
                merged["released"] = _released_ids(state) + released_here
            else:
                merged = {"released": list(released_here)}
            result = evaluate(batch, merged)
            if result["decision"] == "release":
                commit(batch["batch_id"])
                released_here.append(batch["batch_id"])

        results.append(result)
        observe = {"candidate_sha256": sha, "reasons": list(result["reasons"])}
        decide = {"candidate_sha256": sha, "decision": result["decision"]}
        record = make_record(prev, expect, {"route": "release_gate"}, observe, decide)
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
