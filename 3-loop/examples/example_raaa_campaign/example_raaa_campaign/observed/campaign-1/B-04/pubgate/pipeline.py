"""Pipeline (M5): run the release gate over a sequence of batches.

For each batch, get_state() is called afresh and its result is never cached. The
batch is evaluated against a private copy of that state, whose released list also
holds the ids released earlier in the same call. commit(batch_id) runs once for
each release decision, right after the decision. A get_state that raises denies
that batch with state_unavailable and the run continues. Each batch adds one
record to the decision chain. Neither the batches nor the dicts returned by
get_state are mutated.
"""

import copy
import hashlib
import json

from .gate import evaluate
from .record import make_record

_COLLECTIONS = (list, tuple, set, frozenset)


def _batch_sha(batch):
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _private_state(state, committed):
    """Return a fresh state dict; the caller's state and lists are never written to."""
    try:
        base = copy.deepcopy(state)
    except Exception:
        base = dict(state) if isinstance(state, dict) else {}
    if not isinstance(base, dict):
        base = {}
    base = dict(base)
    prior = base.get("released")
    released = list(prior) if isinstance(prior, _COLLECTIONS) else []
    base["released"] = released + list(committed)
    return base


def _expect(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": batch["batch_id"]}
    return None


def process(batches, get_state, commit):
    """Run the gate over `batches` and return {"results": [...], "chain": [...]}.

    get_state() is called once before each batch. commit(batch_id) is called once
    for each batch decided "release". The chain has one make_record per batch,
    chained from "".
    """
    results = []
    chain = []
    prev = ""
    committed = []
    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _private_state(state, committed))
            if result["decision"] == "release":
                commit(batch["batch_id"])
                committed.append(batch["batch_id"])
        results.append(result)

        sha = _batch_sha(batch)
        record = make_record(
            prev,
            _expect(batch),
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": result["reasons"]},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]
    return {"results": results, "chain": chain}
