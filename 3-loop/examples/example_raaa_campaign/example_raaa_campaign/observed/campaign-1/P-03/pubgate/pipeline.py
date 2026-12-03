"""The pipeline over a sequence of batches (M5).

``process(batches, get_state, commit)`` runs the release gate on each batch in order.
``get_state()`` is called once before each batch and never cached. The state used for a
batch is the one it returned, with the ids released earlier in this call added to its
``released`` list. ``commit(batch_id)`` is called once for each ``release`` decision.
Neither the batches nor the dicts returned by ``get_state`` are mutated.
"""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_COLLECTIONS = (list, tuple, set, frozenset)


def _candidate_sha256(batch):
    """SHA-256 hex of the canonical JSON of a batch (AC-5.5).

    A batch that cannot be serialised as JSON falls back to the SHA-256 of its repr so
    that the pipeline never raises on odd input.
    """
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8", "surrogatepass")).hexdigest()


def _state_for(returned, released_here):
    """A new state dict: the returned state plus the ids released earlier in this call.

    The returned dict is copied, never changed (AC-5.2, AC-5.6). A non-dict return is
    treated as an empty state, which is what ``evaluate`` does with it anyway.
    """
    base = returned if isinstance(returned, dict) else {}
    state = dict(base)
    existing = state.get("released")
    released = list(existing) if isinstance(existing, _COLLECTIONS) else []
    released.extend(released_here)
    state["released"] = released
    return state


def _expect(batch):
    """``{"batch_id": ...}``, or None when the batch is not a dict or has no batch_id (AC-5.5)."""
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": batch["batch_id"]}
    return None


def process(batches, get_state, commit):
    """Run the gate over ``batches`` in order and return ``{"results": [...], "chain": [...]}``.

    ``results`` holds the ``evaluate`` result for each batch (AC-5.3). A batch whose
    ``get_state()`` call raises any exception gets a deny with ``state_unavailable``,
    is not committed, and does not stop later batches (AC-5.4). ``chain`` holds one
    record per batch, chained from ``""`` and verifiable by ``verify_chain`` (AC-5.5).
    """
    try:
        items = list(batches)
    except TypeError:
        items = []

    results = []
    chain = []
    prev = ""
    released_here = []

    for batch in items:
        sha = _candidate_sha256(batch)
        try:
            returned = get_state()
        except Exception:  # AC-5.4: any exception from get_state
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            state = _state_for(returned, released_here)
            result = evaluate(batch, state)  # AC-5.2
            if result["decision"] == "release":
                commit(batch["batch_id"])  # AC-5.2: once, right after the decision
                released_here.append(batch["batch_id"])

        results.append(result)
        record = make_record(
            prev,
            _expect(batch),
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": result["reasons"]},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
