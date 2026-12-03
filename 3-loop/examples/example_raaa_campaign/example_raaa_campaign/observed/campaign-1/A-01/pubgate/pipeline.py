"""M5: run the release gate over a sequence of batches."""

import hashlib
import json

from .gate import evaluate
from .record import make_record


def _sha256_of_batch(batch):
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def process(batches, get_state, commit):
    """Gate each batch in order, committing releases and recording every decision.

    ``get_state()`` is called before each batch and never cached. Ids released earlier in
    this call are added to ``released`` for later batches. Arguments are not mutated.
    """
    results = []
    chain = []
    prev_hash = ""
    released_here = []

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            state = None

        if not isinstance(state, dict):
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            effective = dict(state)
            earlier = state.get("released")
            prior = list(earlier) if isinstance(earlier, (list, tuple, set, frozenset)) else []
            effective["released"] = prior + released_here
            result = evaluate(batch, effective)
            if result["decision"] == "release":
                batch_id = batch["batch_id"]
                commit(batch_id)
                released_here.append(batch_id)

        results.append(result)

        sha = _sha256_of_batch(batch)
        batch_id = batch.get("batch_id") if isinstance(batch, dict) else None
        record = make_record(
            prev_hash,
            {"batch_id": batch_id},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev_hash = record["hash"]

    return {"results": results, "chain": chain}
