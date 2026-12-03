"""M5 - the pipeline: process(batches, get_state, commit) (SPEC.md, M5)."""

import hashlib
import json

from .gate import evaluate
from .record import make_record


def _sha256_of(batch):
    """SHA-256 hex of the canonical JSON form of a batch (AC-5.5)."""
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        # Not JSON-serialisable: fall back to a stable textual form so the chain still builds.
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return batch["batch_id"]
    return None


def _state_for_batch(state, released_here):
    """Copy of the state with the ids released earlier in this call appended (AC-5.2).

    The copy is shallow and fresh, so neither the dict returned by get_state nor its
    lists are mutated (AC-5.6).
    """
    if isinstance(state, dict):
        base = state.get("released")
        copied = dict(state)
    else:
        base = None
        copied = {}
    if isinstance(base, (list, tuple, set, frozenset)):
        released = list(base)
    else:
        released = []
    released.extend(released_here)
    copied["released"] = released
    return copied


def process(batches, get_state, commit):
    """Run the release gate over a sequence of batches.

    get_state() is called once before each batch and never cached. commit(batch_id) is
    called once for each batch whose decision is "release", right after that decision.
    Returns {"results": [...], "chain": [...]}.
    """
    results = []
    chain = []
    released_here = []
    prev_hash = ""

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _state_for_batch(state, released_here))
            if result["decision"] == "release":
                batch_id = _batch_id(batch)
                commit(batch_id)
                released_here.append(batch_id)

        results.append(result)

        sha = _sha256_of(batch)
        record = make_record(
            prev_hash,
            {"batch_id": _batch_id(batch)},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": result["reasons"]},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev_hash = record["hash"]

    return {"results": results, "chain": chain}
