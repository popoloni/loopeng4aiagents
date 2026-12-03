"""M5 - The pipeline: run the gate over a sequence of batches."""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_LIST_LIKE = (list, tuple, set, frozenset)


def _batch_sha256(batch):
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8", "surrogatepass")).hexdigest()


def process(batches, get_state, commit):
    """Gate each batch in order, committing releases, and record every decision.

    ``get_state`` is called once before each batch and never cached. Ids released
    earlier in this call are added to the state's ``released`` list. ``commit`` is
    called once for each batch decided ``"release"``. Neither the batches nor the
    state dicts are mutated.
    """
    results = []
    chain = []
    released_now = []
    prev_hash = ""

    for batch in batches:
        try:
            state = get_state()
            if not isinstance(state, dict):
                raise TypeError("state is not a dict")
            released = state.get("released")
            released = list(released) if isinstance(released, _LIST_LIKE) else []
            effective = dict(state)
            effective["released"] = released + released_now
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, effective)

        if result["decision"] == "release":
            batch_id = batch["batch_id"]
            commit(batch_id)
            released_now.append(batch_id)

        results.append(result)

        sha = _batch_sha256(batch)
        record = make_record(
            prev_hash,
            {"batch_id": batch.get("batch_id") if isinstance(batch, dict) else None},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev_hash = record["hash"]

    return {"results": results, "chain": chain}
