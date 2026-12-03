"""M5 - The pipeline: run the release gate over a sequence of batches."""

from __future__ import annotations

import hashlib
import json

from .gate import evaluate
from .record import make_record

_SEQUENCES = (list, tuple, set, frozenset)


def _batch_text(batch) -> str:
    try:
        return json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        return repr(batch)


def _state_for(state, released_here: list) -> dict:
    """Copy the state from get_state() and add the ids released earlier in this call."""
    base = dict(state) if isinstance(state, dict) else {}
    released = base.get("released")
    released_list = list(released) if isinstance(released, _SEQUENCES) else []
    base["released"] = released_list + list(released_here)
    return base


def process(batches, get_state, commit) -> dict:
    """Run the gate over ``batches`` in order.

    ``get_state()`` is called before each batch and never cached. ``commit(batch_id)`` is
    called once for each batch whose decision is "release". Returns ``{"results": [...],
    "chain": [...]}`` with one EDOD record per batch.
    """
    results: list = []
    chain: list = []
    released_here: list = []
    prev = ""

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _state_for(state, released_here))
        results.append(result)

        batch_id = None
        has_id = isinstance(batch, dict) and "batch_id" in batch
        if has_id:
            batch_id = batch["batch_id"]

        if result["decision"] == "release":
            commit(batch_id)
            released_here.append(batch_id)

        sha = hashlib.sha256(_batch_text(batch).encode("utf-8")).hexdigest()
        record = make_record(
            prev,
            {"batch_id": batch_id} if has_id else None,
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
