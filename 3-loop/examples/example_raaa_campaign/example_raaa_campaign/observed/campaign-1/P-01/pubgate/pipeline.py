"""M5: run the release gate over a sequence of batches (see SPEC.md, AC-5.1 to AC-5.6)."""

import copy
import hashlib
import json

from .gate import evaluate
from .record import make_record

_STATE_UNAVAILABLE = {"decision": "deny", "reasons": ["state_unavailable"]}
_LIST_TYPES = (list, tuple, set, frozenset)


def _canonical_text(value):
    """The sort_keys/compact JSON text of value, with a fallback for non-JSON content."""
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


def _batch_sha(batch):
    return hashlib.sha256(_canonical_text(batch).encode("utf-8")).hexdigest()


def _state_for_batch(returned, released_here):
    """A fresh state dict: a copy of what get_state returned, plus ids released in this call.

    The value returned by get_state is never modified (AC-5.6).
    """
    if isinstance(returned, dict):
        try:
            state = copy.deepcopy(returned)
        except Exception:
            state = dict(returned)
        base = state.get("released")
        released = list(base) if isinstance(base, _LIST_TYPES) else []
    else:
        state = {}
        released = []
    released.extend(released_here)
    state["released"] = released
    return state


def _expect_for(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": batch["batch_id"]}
    return None


def process(batches, get_state, commit):
    """Run the gate over batches in order, calling get_state before each one.

    Returns {"results": [...], "chain": [...]}. commit(batch_id) is called once for
    each batch decided "release", right after the decision. A batch whose get_state
    raises gets a deny with reason "state_unavailable" and is not committed.
    """
    results = []
    chain = []
    released_here = []
    prev = ""

    for batch in batches:
        try:
            returned = get_state()
        except Exception:
            result = copy.deepcopy(_STATE_UNAVAILABLE)
        else:
            state = _state_for_batch(returned, released_here)
            result = evaluate(batch, state)
            if result["decision"] == "release":
                batch_id = batch["batch_id"]
                commit(batch_id)
                released_here.append(batch_id)

        results.append(result)

        sha = _batch_sha(batch)
        record = make_record(
            prev,
            _expect_for(batch),
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": result["reasons"]},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
