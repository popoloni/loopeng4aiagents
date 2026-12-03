"""M5: the pipeline. `process(batches, get_state, commit)` runs the M3 gate over a sequence of batches.

Each batch gets a fresh state from `get_state()` (never cached). Ids released earlier in the same call are
added to that state's `released` list. Every batch produces one M4 record, chained from "".
Neither the batches nor the dicts returned by `get_state` are mutated.
"""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_LIST_TYPES = (list, tuple, set, frozenset)


def _sha256_of_batch(batch):
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        # Not JSON-serializable: fall back to a deterministic textual form of the value.
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id_of(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return batch["batch_id"]
    return None


def _state_for_batch(state, released_here):
    """Return a new state dict: the returned state with this call's released ids added (no mutation)."""
    base = {}
    existing = []
    if isinstance(state, dict):
        base = dict(state)
        if isinstance(state.get("released"), _LIST_TYPES):
            existing = list(state["released"])
    base["released"] = existing + list(released_here)
    return base


def process(batches, get_state, commit):
    """Run the release gate over `batches` in order. Returns {"results": [...], "chain": [...]}."""
    results = []
    chain = []
    prev = ""
    released_here = []

    for batch in batches:
        sha = _sha256_of_batch(batch)
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _state_for_batch(state, released_here))
            if result["decision"] == "release":
                batch_id = batch["batch_id"]
                released_here.append(batch_id)
                commit(batch_id)

        results.append(result)
        record = make_record(
            prev,
            {"batch_id": _batch_id_of(batch)},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
