"""M5: the pipeline, ``process(batches, get_state, commit)`` (see SPEC.md).

The gate runs once per batch over a state fetched fresh for that batch. Ids
released earlier in the same call are added to a copy of ``released``. Every
batch gets one decision record, chained from ``""``. No input is mutated.
"""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_ROUTE = {"route": "release_gate"}


def _canonical(value):
    return json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )


def _sha(batch):
    try:
        text = _canonical(batch)
    except (TypeError, ValueError):
        # Not JSON-serializable: bind the candidate to its repr instead.
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return batch["batch_id"]
    return None


def _expect(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": batch["batch_id"]}
    return None


def _state_for_batch(state, released_now):
    """Return a fresh state dict; the caller's state is never modified."""
    base = dict(state) if isinstance(state, dict) else {}
    previous = base.get("released")
    if isinstance(previous, (list, tuple, set, frozenset)):
        released = list(previous)
    else:
        released = []
    released.extend(released_now)
    base["released"] = released
    return base


def process(batches, get_state, commit):
    """Run the gate over ``batches`` and return ``{"results": [...], "chain": [...]}``."""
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
            result = evaluate(batch, _state_for_batch(state, released_now))

        decision = result["decision"]
        reasons = list(result["reasons"])
        if decision == "release":
            batch_id = _batch_id(batch)
            commit(batch_id)
            released_now.append(batch_id)
        results.append(result)

        sha = _sha(batch)
        record = make_record(
            prev,
            _expect(batch),
            dict(_ROUTE),
            {"candidate_sha256": sha, "reasons": reasons},
            {"candidate_sha256": sha, "decision": decision},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
