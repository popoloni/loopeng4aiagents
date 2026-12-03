"""M5: run the release gate over a sequence of batches."""

import hashlib

from .gate import evaluate
from .record import _canon, make_record


def _with_released(state, released_here):
    """Copy of the state with this call's released ids added. The input is not changed."""
    base = state if isinstance(state, dict) else {}
    released = base.get("released")
    prior = list(released) if isinstance(released, (list, tuple, set, frozenset)) else []
    new_state = dict(base)
    new_state["released"] = prior + list(released_here)
    return new_state


def process(batches, get_state, commit):
    """Gate each batch in order, committing the released ones and chaining a decision record per batch."""
    results = []
    chain = []
    prev_hash = ""
    released_here = []

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _with_released(state, released_here))

        if result["decision"] == "release":
            batch_id = batch["batch_id"]
            commit(batch_id)
            released_here.append(batch_id)

        candidate_sha = hashlib.sha256(_canon(batch).encode("utf-8")).hexdigest()
        if isinstance(batch, dict) and "batch_id" in batch:
            expect = {"batch_id": batch["batch_id"]}
        else:
            expect = None

        record = make_record(
            prev_hash,
            expect,
            {"route": "release_gate"},
            {"candidate_sha256": candidate_sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": candidate_sha, "decision": result["decision"]},
        )
        prev_hash = record["hash"]
        chain.append(record)
        results.append(result)

    return {"results": results, "chain": chain}
