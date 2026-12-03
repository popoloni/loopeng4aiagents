"""M5: run the release gate over a sequence of batches."""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_CONTAINERS = (list, tuple, set, frozenset)


def _candidate_sha256(batch):
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        # Batches that JSON cannot encode still get a stable digest of their repr.
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def process(batches, get_state, commit):
    """Gate each batch in order, committing releases and chaining a decision record per batch.

    ``get_state`` is called once before each batch and its result is never cached.
    Ids released earlier in this call are added to the state's ``released`` list, so a
    batch is never released twice in one call. ``commit(batch_id)`` is called once per
    batch whose decision is "release". Neither the batches nor the state dicts are mutated.
    """
    results = []
    chain = []
    released_here = []
    prev = ""

    for batch in batches:
        try:
            raw_state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            base = raw_state if isinstance(raw_state, dict) else {}
            prior = base.get("released", [])
            if not isinstance(prior, _CONTAINERS):
                prior = []
            state = dict(base)
            state["released"] = list(prior) + released_here
            result = evaluate(batch, state)

        decision = result["decision"]
        reasons = list(result["reasons"])

        if decision == "release":
            batch_id = batch["batch_id"]
            released_here.append(batch_id)
            commit(batch_id)

        results.append(result)

        has_id = isinstance(batch, dict) and "batch_id" in batch
        sha = _candidate_sha256(batch)
        record = make_record(
            prev,
            {"batch_id": batch["batch_id"]} if has_id else None,
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": reasons},
            {"candidate_sha256": sha, "decision": decision},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
