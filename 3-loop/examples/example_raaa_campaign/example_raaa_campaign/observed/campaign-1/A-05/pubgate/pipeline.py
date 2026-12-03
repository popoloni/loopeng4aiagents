"""M5 - the pipeline: run the gate over a sequence of batches."""

import copy
import hashlib
import json

from .gate import evaluate
from .record import make_record


def _batch_sha(batch):
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)  # batch holds values JSON cannot encode
    return hashlib.sha256(text.encode("utf-8", "surrogatepass")).hexdigest()


def _with_released(state, released_here):
    """Return a copy of state whose released list also has this call's releases. Never mutates state."""
    base = dict(state) if isinstance(state, dict) else {}
    prior = base.get("released")
    prior_ids = list(prior) if isinstance(prior, (list, tuple, set, frozenset)) else []
    base["released"] = prior_ids + list(released_here)
    return base


def process(batches, get_state, commit):
    """Run the release gate over batches in order.

    get_state() is called before each batch and never cached. commit(batch_id) is called
    once for each batch whose decision is "release". Returns {"results": [...], "chain": [...]}.
    """
    results = []
    chain = []
    released_here = []
    prev = ""

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _with_released(state, released_here))

        if result["decision"] == "release":
            batch_id = batch["batch_id"]  # release implies a well-formed dict batch
            commit(batch_id)
            released_here.append(batch_id)

        sha = _batch_sha(batch)
        expect = {"batch_id": batch.get("batch_id") if isinstance(batch, dict) else None}
        delegate = {"route": "release_gate"}
        observe = {"candidate_sha256": sha, "reasons": copy.deepcopy(result["reasons"])}
        decide = {"candidate_sha256": sha, "decision": result["decision"]}
        record = make_record(prev, expect, delegate, observe, decide)

        results.append(result)
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
