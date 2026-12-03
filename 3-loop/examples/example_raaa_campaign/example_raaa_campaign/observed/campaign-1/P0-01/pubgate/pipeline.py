"""M5: the pipeline that runs the release gate over a sequence of batches."""

import hashlib
import json

from .gate import evaluate
from .record import make_record


def _sha256_of_batch(batch):
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8", "surrogatepass")).hexdigest()


def _batch_id_of(batch):
    if isinstance(batch, dict):
        return batch.get("batch_id")
    return None


def _state_for(raw_state, released_now):
    """Build a fresh state for one batch; never touches the dict that get_state returned."""
    base = raw_state if isinstance(raw_state, dict) else {}
    state = dict(base)
    prior = base.get("released")
    released = list(prior) if isinstance(prior, (list, tuple, set, frozenset)) else []
    state["released"] = released + list(released_now)
    return state


def _record_for(prev, batch, result):
    sha = _sha256_of_batch(batch)
    return make_record(
        prev,
        {"batch_id": _batch_id_of(batch)},
        {"route": "release_gate"},
        {"candidate_sha256": sha, "reasons": list(result["reasons"])},
        {"candidate_sha256": sha, "decision": result["decision"]},
    )


def process(batches, get_state, commit):
    """Run the gate over `batches` in order.

    `get_state()` is called once before each batch and its result is never cached. Batches released
    earlier in this call are added to the state's `released` list. `commit(batch_id)` is called once
    for each batch decided "release". Returns {"results": [...], "chain": [...]}.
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
            state = _state_for(raw_state, released_now)
            result = evaluate(batch, state)
            if result["decision"] == "release":
                batch_id = batch["batch_id"]
                commit(batch_id)
                released_now.append(batch_id)

        results.append(result)
        record = _record_for(prev, batch, result)
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
