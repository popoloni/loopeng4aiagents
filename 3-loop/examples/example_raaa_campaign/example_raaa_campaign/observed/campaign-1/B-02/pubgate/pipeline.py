"""M5 — the pipeline: run the release gate over a sequence of batches.

`process` calls `get_state()` once per batch (never caching the result), evaluates each
batch with the release gate, commits the batches that are released, and builds one
tamper-evident record per batch. It never mutates the batches or the state dicts that
`get_state` returns.
"""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_COLLECTIONS = (list, tuple, set, frozenset)


def _batch_sha(batch):
    """SHA-256 hex of the canonical JSON of the batch (repr fallback for non-JSON content)."""
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return batch["batch_id"]
    return None


def _state_for(returned, released_here):
    """A fresh copy of the state, with ids released earlier in this call added to `released`."""
    base = returned if isinstance(returned, dict) else {}
    state = dict(base)
    prior = base.get("released")
    released = list(prior) if isinstance(prior, _COLLECTIONS) else []
    released.extend(released_here)
    state["released"] = released
    return state


def process(batches, get_state, commit):
    """Run the release gate over `batches`.

    Returns ``{"results": [...], "chain": [...]}``. `results` holds the `evaluate` result for
    each batch, in order. A batch whose `get_state()` call raises is denied with
    ``state_unavailable`` and is not committed. `commit(batch_id)` is called once for each
    released batch, right after its decision. `chain` holds one record per batch, linked
    with `make_record` starting from ``""``.
    """
    results = []
    chain = []
    prev = ""
    released_here = []

    for batch in batches:
        try:
            returned = get_state()
        except Exception:
            decision = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            decision = evaluate(batch, _state_for(returned, released_here))
            if decision["decision"] == "release":
                batch_id = batch["batch_id"]
                commit(batch_id)
                released_here.append(batch_id)

        results.append(decision)

        sha = _batch_sha(batch)
        record = make_record(
            prev,
            {"batch_id": _batch_id(batch)},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(decision["reasons"])},
            {"candidate_sha256": sha, "decision": decision["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
