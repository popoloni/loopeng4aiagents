"""M5 - the pipeline: run the release gate over a sequence of batches.

process(batches, get_state, commit) calls get_state() before each batch (never
cached), evaluates the batch against that state plus the ids released earlier in
the same call, commits each released batch, and builds one EDOD record per batch.

process never mutates the batches or the dicts returned by get_state.
"""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_LIST_TYPES = (list, tuple, set, frozenset)


def _json_text(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _sha(batch):
    """SHA-256 hex of the canonical JSON of a batch (AC-5.5)."""
    try:
        data = _json_text(batch).encode("utf-8")
    except (TypeError, ValueError):
        # Not representable as JSON (e.g. non-str keys of mixed type): hash a repr instead.
        data = repr(batch).encode("utf-8", errors="backslashreplace")
    return hashlib.sha256(data).hexdigest()


def _jsonable(value):
    """Return value unchanged when it is JSON-representable, else its repr."""
    try:
        _json_text(value).encode("utf-8")
        return value
    except (TypeError, ValueError):
        return repr(value)


def _with_released(fetched, released):
    """A new state dict: the state from get_state plus ids released in this call.

    The dict returned by get_state is copied, never changed.
    """
    if isinstance(fetched, dict):
        state = dict(fetched)
        existing = fetched.get("released")
        ids = list(existing) if isinstance(existing, _LIST_TYPES) else []
    else:
        state = {}
        ids = []
    state["released"] = ids + list(released)
    return state


def process(batches, get_state, commit):
    """Run the gate over batches; see SPEC.md M5."""
    results = []
    chain = []
    prev_hash = ""
    released = []  # batch ids released earlier in this call

    for batch in batches:
        # AC-5.1 / AC-5.4: fetch the state fresh before each batch.
        try:
            fetched = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            # AC-5.2: evaluate against the fetched state plus this call's releases.
            result = evaluate(batch, _with_released(fetched, released))
            if result["decision"] == "release":
                # AC-5.2: commit exactly once, right after the release decision.
                commit(batch["batch_id"])
                released.append(batch["batch_id"])

        results.append(result)

        # AC-5.5: one chained record per batch.
        sha = _sha(batch)
        if isinstance(batch, dict) and "batch_id" in batch:
            expect = {"batch_id": _jsonable(batch["batch_id"])}
        else:
            expect = None
        record = make_record(
            prev_hash,
            expect,
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev_hash = record["hash"]

    return {"results": results, "chain": chain}
