"""M5 - the pipeline: run the release gate over a sequence of batches (see SPEC.md, AC-5.1 to AC-5.6).

Stdlib only. ``process`` never mutates its arguments, the batches, or the dicts returned by ``get_state``.
"""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_SEQ_TYPES = (list, tuple, set, frozenset)


def _dumps(value):
    """Canonical JSON text of a batch (AC-5.5). Falls back to repr for values JSON cannot encode."""
    try:
        return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=repr)


def _sha256(value):
    return hashlib.sha256(_dumps(value).encode("utf-8")).hexdigest()


def _batch_id(batch):
    """The batch id when it is present, else None."""
    if isinstance(batch, dict) and "batch_id" in batch:
        return batch["batch_id"]
    return None


def _effective_state(state, released_now):
    """Copy of the state with this call's released ids added (AC-5.2). Never mutates `state`."""
    base = state if isinstance(state, dict) else {}
    st = dict(base)
    released = base.get("released")
    st["released"] = (list(released) if isinstance(released, _SEQ_TYPES) else []) + list(released_now)
    return st


def process(batches, get_state, commit):
    """Run the gate over `batches` in order. Returns {"results": [...], "chain": [...]}."""
    results = []
    chain = []
    released_now = []
    prev = ""

    for batch in batches:
        # AC-5.1: fetch the state fresh before every batch; a failure denies only this batch.
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _effective_state(state, released_now))

        # AC-5.2: commit exactly once per release, right after its decision.
        if result["decision"] == "release":
            batch_id = _batch_id(batch)
            commit(batch_id)
            released_now.append(batch_id)

        results.append(result)

        # AC-5.5: one chained record per batch.
        sha = _sha256(batch)
        expect = {"batch_id": batch["batch_id"]} if isinstance(batch, dict) and "batch_id" in batch else None
        record = make_record(
            prev,
            expect,
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
