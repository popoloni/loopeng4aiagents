"""Pipeline: run the release gate over a sequence of batches (SPEC M5).

``get_state`` is called once before each batch and never cached. Ids published earlier in the
same call are added to the state's ``released`` list, on a copy, so neither the batches nor the
dicts returned by ``get_state`` are mutated.
"""

import hashlib
import json

from .record import make_record
from .release import evaluate

_STATE_UNAVAILABLE = "state_unavailable"
_DELEGATE = {"route": "release_gate"}


def _canonical_text(value):
    """Canonical JSON of ``value``. Falls back to ``repr`` for values JSON cannot encode."""
    try:
        return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        pass
    try:
        return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=repr)
    except (TypeError, ValueError):
        return repr(value)


def _sha256_of(value):
    return hashlib.sha256(_canonical_text(value).encode("utf-8")).hexdigest()


def _state_for_batch(state, released_here):
    """Copy of ``state`` whose ``released`` list also holds the ids released earlier in this call."""
    based = dict(state) if isinstance(state, dict) else {}
    prior = based.get("released")
    released = list(prior) if isinstance(prior, (list, tuple, set, frozenset)) else []
    based["released"] = released + list(released_here)
    return based


def process(batches, get_state, commit):
    """Run the release gate over ``batches`` in order.

    Returns ``{"results": [...], "chain": [...]}``. ``results`` holds the ``evaluate`` result of
    each batch. ``chain`` holds one record per batch, chained from ``""``. ``commit(batch_id)`` is
    called once for each batch whose decision is ``"release"``.
    """
    results = []
    chain = []
    prev = ""
    released_here = []

    for batch in list(batches):
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": [_STATE_UNAVAILABLE]}
        else:
            result = evaluate(batch, _state_for_batch(state, released_here))
        results.append(result)

        decision = result["decision"]
        if decision == "release":
            batch_id = batch["batch_id"]
            released_here.append(batch_id)
            commit(batch_id)

        sha = _sha256_of(batch)
        has_id = isinstance(batch, dict) and "batch_id" in batch
        expect = {"batch_id": batch["batch_id"]} if has_id else None
        record = make_record(
            prev,
            expect,
            _DELEGATE,
            {"candidate_sha256": sha, "reasons": result["reasons"]},
            {"candidate_sha256": sha, "decision": decision},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}


__all__ = ["process"]
