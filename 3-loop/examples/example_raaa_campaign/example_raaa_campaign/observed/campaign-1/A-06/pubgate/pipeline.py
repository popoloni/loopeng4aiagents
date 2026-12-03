"""M5: run the release gate over a sequence of batches."""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_LIST_TYPES = (list, tuple, set, frozenset)


def _sha(batch):
    text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id(batch):
    if isinstance(batch, dict):
        return batch.get("batch_id")
    return None


def _gate(batch, state, released_here):
    base = state if isinstance(state, dict) else {}
    existing = base.get("released")
    released = list(existing) if isinstance(existing, _LIST_TYPES) else []
    released.extend(released_here)
    effective = dict(base)  # shallow copy: the caller's dict is never mutated
    effective["released"] = released
    return evaluate(batch, effective)


def process(batches, get_state, commit):
    """Gate each batch in order, commit the released ones, and chain the decisions."""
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
            result = _gate(batch, state, released_here)
            if result["decision"] == "release":
                batch_id = _batch_id(batch)
                commit(batch_id)
                released_here.append(batch_id)
        results.append(result)

        sha = _sha(batch)
        record = make_record(
            prev,
            {"batch_id": _batch_id(batch)},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": result["reasons"]},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
