"""M5: the pipeline.

``process`` runs the release gate over a sequence of batches. For each batch it asks
``get_state`` for a fresh state, evaluates the batch against that state (with the ids
released earlier in the same call added), commits the batch when it is released, and
records the decision in a tamper-evident chain. It never mutates its arguments.
"""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_LIST_TYPES = (list, tuple, set, frozenset)


def _candidate_sha256(batch):
    """SHA-256 hex of the canonical JSON of the batch (AC-5.5).

    Falls back to ``repr`` for values JSON cannot encode, so the digest is always defined.
    """
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=repr)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id(batch):
    """The batch's ``batch_id``, or ``None`` when the batch is not a dict or has none."""
    if isinstance(batch, dict):
        return batch.get("batch_id")
    return None


def _state_for_batch(raw_state, released_here):
    """A new state dict: a shallow copy of ``raw_state`` whose ``released`` list also
    holds the ids released earlier in this call. ``raw_state`` is not mutated."""
    base = raw_state if isinstance(raw_state, dict) else {}
    state = dict(base)
    existing = base.get("released")
    released = list(existing) if isinstance(existing, _LIST_TYPES) else []
    state["released"] = released + list(released_here)
    return state


def process(batches, get_state, commit):
    """Run the gate over ``batches`` in order.

    ``get_state()`` is called once before each batch and never cached. ``commit(batch_id)``
    is called once for each batch whose decision is ``"release"``, right after that decision.
    If ``get_state()`` raises, the batch is denied with ``state_unavailable``, not committed,
    and processing continues.

    Returns ``{"results": [...], "chain": [...]}``, where ``results`` holds the ``evaluate``
    result of each batch and ``chain`` holds one record per batch, chained from ``""``.
    """
    results = []
    chain = []
    prev = ""
    released_here = []

    for batch in batches:
        candidate = _candidate_sha256(batch)
        try:
            raw_state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            state = _state_for_batch(raw_state, released_here)
            result = evaluate(batch, state)
            if result.get("decision") == "release":
                batch_id = batch["batch_id"]
                released_here.append(batch_id)
                commit(batch_id)

        results.append(result)
        record = make_record(
            prev,
            {"batch_id": _batch_id(batch)},
            {"route": "release_gate"},
            {"candidate_sha256": candidate, "reasons": list(result["reasons"])},
            {"candidate_sha256": candidate, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
