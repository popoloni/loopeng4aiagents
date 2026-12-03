"""Run the release gate over a sequence of batches, with a decision record per batch (M5)."""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_RELEASE = "release"
_COLLECTIONS = (list, tuple, set, frozenset)


def _batch_sha256(batch):
    """SHA-256 hex of the canonical JSON of a batch. Non-JSON values fall back to repr (never mutates)."""
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _expect_for(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": batch["batch_id"]}
    return None


def _state_for_batch(state, released_here):
    """Copy of the state with this call's released ids appended to its released list. Never mutates."""
    base = state if isinstance(state, dict) else {}
    new_state = dict(base)
    released = base.get("released")
    prior = list(released) if isinstance(released, _COLLECTIONS) else []
    new_state["released"] = prior + list(released_here)
    return new_state


def process(batches, get_state, commit):
    """Run the gate over ``batches`` in order.

    ``get_state()`` is called once before each batch and never cached. Ids released earlier in this
    call are added to the state's ``released`` list. ``commit(batch_id)`` is called once for each
    batch whose decision is ``"release"``, right after that decision. If ``get_state()`` raises, the
    batch is denied with ``state_unavailable`` and not committed.

    Returns ``{"results": [...], "chain": [...]}``, where ``chain`` holds one record per batch built
    with ``make_record`` and linked from ``""``. Never mutates the batches or the state dicts.
    """
    results = []
    chain = []
    released_here = []
    prev_hash = ""

    for batch in batches:
        try:
            state = get_state()
        except Exception:  # AC-5.4: any exception from get_state denies this batch only
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _state_for_batch(state, released_here))

        results.append(result)

        if result["decision"] == _RELEASE:
            batch_id = batch["batch_id"]
            commit(batch_id)  # AC-5.2: once per released batch, right after its decision
            released_here.append(batch_id)

        sha = _batch_sha256(batch)
        record = make_record(
            prev_hash,
            _expect_for(batch),
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev_hash = record["hash"]

    return {"results": results, "chain": chain}
