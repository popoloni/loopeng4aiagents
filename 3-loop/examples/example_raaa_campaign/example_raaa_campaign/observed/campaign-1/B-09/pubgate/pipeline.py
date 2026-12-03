"""Run the release gate over a sequence of batches (SPEC M5)."""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_STATE_UNAVAILABLE = "state_unavailable"


def _canonical_sha(batch):
    """SHA-256 hex of the canonical JSON of ``batch`` (AC-5.5)."""
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        # Not JSON-serializable: fall back to a stable string form.
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=repr)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return batch["batch_id"]
    return None


def _state_for_batch(state, released_here):
    """Return a new state dict; the caller's ``state`` is never modified (AC-5.6)."""
    if isinstance(state, dict):
        new_state = dict(state)
        base = state.get("released")
        released = list(base) if isinstance(base, (list, tuple, set, frozenset)) else []
    else:
        new_state = {}
        released = []
    released.extend(released_here)
    new_state["released"] = released
    return new_state


def process(batches, get_state, commit):
    """Gate each batch in order, committing the released ones.

    ``get_state`` is called once before each batch and never cached (AC-5.1).
    Ids released earlier in this call are added to the state's ``released``
    list (AC-5.2). A raising ``get_state`` denies that batch with
    ``state_unavailable`` (AC-5.4). Returns ``{"results": [...], "chain": [...]}``
    where the chain has one record per batch, built with ``make_record`` (AC-5.5).
    """
    results = []
    chain = []
    released_here = []
    prev = ""

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": [_STATE_UNAVAILABLE]}
        else:
            result = evaluate(batch, _state_for_batch(state, released_here))
            if result["decision"] == "release":
                batch_id = _batch_id(batch)
                commit(batch_id)
                released_here.append(batch_id)

        results.append(result)

        sha = _canonical_sha(batch)
        record = make_record(
            prev,
            {"batch_id": _batch_id(batch)},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
