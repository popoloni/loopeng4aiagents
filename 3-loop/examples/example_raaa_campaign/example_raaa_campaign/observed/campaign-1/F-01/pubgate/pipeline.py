"""M5: the pipeline.

``process`` runs the release gate over a sequence of batches. For each batch it
asks ``get_state`` for a fresh state (AC-5.1), adds the ids released earlier in
the same call (AC-5.2), evaluates the gate, commits releases, and records one
hash-chained decision record per batch (AC-5.5). Nothing passed in is mutated
(AC-5.6).
"""

import hashlib
import json

from .chain import make_record
from .gate import evaluate


def _batch_sha(batch):
    """SHA-256 hex of the canonical JSON of a batch (AC-5.5)."""
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id_of(batch):
    """The batch's ``batch_id``, or ``None`` when ``batch`` is not a dict or lacks it."""
    if isinstance(batch, dict) and "batch_id" in batch:
        return batch["batch_id"]
    return None


def _with_released(state, released_now):
    """Return a new state dict: ``state`` with ``released_now`` appended to its ``released`` list.

    ``state`` is never modified; only a shallow copy is changed.
    """
    if isinstance(state, dict):
        new_state = dict(state)
        existing = state.get("released")
    else:
        new_state = {}
        existing = None
    if isinstance(existing, (list, tuple, set, frozenset)):
        released = list(existing)
    else:
        released = []
    released.extend(released_now)
    new_state["released"] = released
    return new_state


def process(batches, get_state, commit):
    """Run the gate over ``batches`` in order.

    Returns ``{"results": [...], "chain": [...]}``. ``get_state`` is called with no
    arguments before each batch. ``commit(batch_id)`` is called once for each
    batch decided ``"release"``.
    """
    results = []
    chain = []
    released_now = []
    prev = ""

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            state_for_batch = _with_released(state, released_now)
            result = evaluate(batch, state_for_batch)
            if result.get("decision") == "release":
                batch_id = _batch_id_of(batch)
                commit(batch_id)
                released_now.append(batch_id)

        results.append(result)

        sha = _batch_sha(batch)
        reasons = list(result.get("reasons", []))
        record = make_record(
            prev,
            {"batch_id": _batch_id_of(batch)},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": reasons},
            {"candidate_sha256": sha, "decision": result.get("decision")},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
