"""M5 - the pipeline: run the release gate over a sequence of batches."""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_LIST_TYPES = (list, tuple, set, frozenset)


def _batch_sha(batch):
    """SHA-256 hex of the canonical JSON of ``batch`` (repr fallback if not JSON-able)."""
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8", "surrogatepass")).hexdigest()


def _expect(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": batch["batch_id"]}
    return None


def _with_released(state, extra):
    """Copy of ``state`` whose ``released`` list also holds the ids in ``extra``.

    Never mutates ``state`` or its lists.
    """
    if not isinstance(state, dict):
        return {"released": list(extra)}
    adjusted = dict(state)
    earlier = state.get("released")
    known = list(earlier) if isinstance(earlier, _LIST_TYPES) else []
    adjusted["released"] = known + list(extra)
    return adjusted


def process(batches, get_state, commit):
    """Run the gate over ``batches`` in order.

    ``get_state()`` is called once before each batch and never cached. Ids
    released earlier in this call are added to the state's ``released`` list.
    ``commit(batch_id)`` is called once for each batch decided ``"release"``.
    If ``get_state()`` raises, that batch is denied with ``state_unavailable``.

    Returns ``{"results": [...], "chain": [...]}``: one evaluate result per
    batch, and one hash-chained record per batch (see ``make_record``).
    Never mutates the batches or the state dicts.
    """
    results = []
    chain = []
    prev = ""
    released = []
    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _with_released(state, released))
            if result["decision"] == "release":
                batch_id = batch["batch_id"]
                commit(batch_id)
                released.append(batch_id)

        sha = _batch_sha(batch)
        record = make_record(
            prev,
            _expect(batch),
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": result["reasons"]},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        results.append(result)
        chain.append(record)
        prev = record["hash"]
    return {"results": results, "chain": chain}
