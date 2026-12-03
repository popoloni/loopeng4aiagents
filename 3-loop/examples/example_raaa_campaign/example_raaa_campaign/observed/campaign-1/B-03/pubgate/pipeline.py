"""Run the release gate over a sequence of batches (M5, see SPEC.md AC-5.1 to AC-5.6).

`process` never mutates its arguments or the dicts returned by `get_state`.
"""

import hashlib
import json

from .gate import evaluate
from .record import make_record, verify_chain

_COLLECTIONS = (list, tuple, set, frozenset)


def _candidate_sha(batch):
    text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id_part(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return batch["batch_id"]
    return None


def _state_for_batch(state, released_now):
    """Return a fresh state dict: a shallow copy of `state` with the ids released in this call added.

    The caller's dict and its lists are never modified.
    """
    if isinstance(state, dict):
        fresh = dict(state)
        released = state.get("released")
    else:
        fresh = {}
        released = None
    if isinstance(released, _COLLECTIONS):
        fresh["released"] = list(released) + list(released_now)
    else:
        fresh["released"] = list(released_now)
    return fresh


def process(batches, get_state, commit):
    """Gate each batch in order, committing the ones that are released.

    Returns {"results": [evaluate result per batch], "chain": [one record per batch]}.
    """
    results = []
    chain = []
    released_now = []
    prev = ""

    for batch in batches:
        try:
            raw_state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            state = _state_for_batch(raw_state, released_now)
            result = evaluate(batch, state)

        decision = result["decision"]
        reasons = list(result["reasons"])
        if decision == "release":
            batch_id = batch["batch_id"]
            commit(batch_id)
            released_now.append(batch_id)

        results.append(result)

        sha = _candidate_sha(batch)
        record = make_record(
            prev,
            {"batch_id": _batch_id_part(batch)},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": reasons},
            {"candidate_sha256": sha, "decision": decision},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
