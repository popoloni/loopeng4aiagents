"""M5: the pipeline - run the release gate over a sequence of batches."""

import hashlib
import json

from .gate import evaluate
from .record import make_record


def _batch_sha(batch):
    """SHA-256 hex of the canonical JSON of a batch (AC-5.5).

    Falls back to the repr of the batch when it cannot be serialised as JSON
    (for example non-string keys that cannot be sorted, or values JSON does not know).
    """
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
        data = text.encode("utf-8")
    except Exception:
        data = repr(batch).encode("utf-8", "surrogatepass")
    return hashlib.sha256(data).hexdigest()


def _effective_state(state, released_now):
    """Fresh state dict for one batch (AC-5.2). Never mutates `state`."""
    base = state if isinstance(state, dict) else {}
    effective = dict(base)
    prior = base.get("released")
    if isinstance(prior, (list, tuple, set, frozenset)):
        ids = list(prior)
    else:
        ids = []
    ids.extend(released_now)
    effective["released"] = ids
    return effective


def process(batches, get_state, commit):
    """Run the gate over `batches` in order.

    `get_state()` is called once before each batch and its result is never cached.
    `commit(batch_id)` is called once for each batch whose decision is "release".
    Returns ``{"results": [...], "chain": [...]}``.
    """
    results = []
    chain = []
    prev = ""
    released_now = []

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _effective_state(state, released_now))
            if result["decision"] == "release":
                batch_id = batch["batch_id"]
                commit(batch_id)
                released_now.append(batch_id)

        results.append(result)

        sha = _batch_sha(batch)
        if isinstance(batch, dict) and "batch_id" in batch:
            expect = {"batch_id": batch["batch_id"]}
        else:
            expect = None
        record = make_record(
            prev,
            expect,
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": result["reasons"]},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
