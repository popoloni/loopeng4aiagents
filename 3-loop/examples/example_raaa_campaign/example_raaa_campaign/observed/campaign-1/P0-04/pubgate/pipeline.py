"""M5 pipeline: ``process(batches, get_state, commit) -> {"results": [...], "chain": [...]}``.

Runs the M3 gate over a sequence of batches. ``get_state`` is called before each batch and its
result is never cached. Ids released earlier in the same call are added to the ``released`` list
of the state used for later batches. ``commit`` is called once for each released batch. Each batch
also gets one M4 record, chained from ``""``. ``process`` never mutates its batches or the dicts
returned by ``get_state`` (standard library only).
"""

import copy
import hashlib
import json

from .gate import evaluate
from .record import make_record

_ROUTE = {"route": "release_gate"}


def _dumps(value):
    try:
        return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        pass
    try:
        return json.dumps(
            value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=repr
        )
    except (TypeError, ValueError):
        return repr(value)


def _sha(batch):
    """SHA-256 hex digest of the canonical JSON of ``batch`` (AC-5.5)."""
    return hashlib.sha256(_dumps(batch).encode("utf-8")).hexdigest()


def _expect(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": batch["batch_id"]}
    return None


def _working_state(state, released_here):
    """Copy the state from ``get_state`` and add the ids released earlier in this call (AC-5.2)."""
    working = copy.deepcopy(state) if isinstance(state, dict) else {}
    prior = working.get("released")
    ids = list(prior) if isinstance(prior, (list, tuple, set, frozenset)) else []
    ids.extend(released_here)
    working["released"] = ids
    return working


def process(batches, get_state, commit):
    """Run the release gate over ``batches``; return ``{"results": [...], "chain": [...]}``."""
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
            result = evaluate(batch, _working_state(state, released_here))

        if result["decision"] == "release":
            batch_id = batch["batch_id"]
            commit(batch_id)
            released_here.append(batch_id)

        sha = _sha(batch)
        record = make_record(
            prev,
            _expect(batch),
            dict(_ROUTE),
            {"candidate_sha256": sha, "reasons": result["reasons"]},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]
        results.append(result)

    return {"results": results, "chain": chain}
