"""Pipeline (M5): run the release gate over a sequence of batches."""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_SEQUENCE_TYPES = (list, tuple, set, frozenset)


def _dumps(value, **extra):
    return json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, **extra
    )


def _candidate_sha(batch):
    """AC-5.5: SHA-256 of the canonical JSON of the batch.

    Batches that JSON cannot encode (non-str keys, cycles, arbitrary objects)
    fall back to a lossless-enough text form so that processing never fails.
    """
    try:
        text = _dumps(batch)
    except (TypeError, ValueError):
        try:
            text = _dumps(batch, default=repr)
        except (TypeError, ValueError):
            text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _batch_id(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return batch["batch_id"]
    return None


def _with_released(state, released_now):
    """AC-5.2: a copy of `state` whose `released` list also has this call's releases.

    The dict returned by get_state is never modified.
    """
    base = state if isinstance(state, dict) else {}
    copied = dict(base)
    prior = base.get("released")
    released = list(prior) if isinstance(prior, _SEQUENCE_TYPES) else []
    released.extend(released_now)
    copied["released"] = released
    return copied


def process(batches, get_state, commit):
    """Run the gate over `batches` in order.

    `get_state()` is called once before each batch and never cached.
    `commit(batch_id)` is called once for each batch decided "release".
    Returns {"results": [...], "chain": [...]}.
    """
    results = []
    chain = []
    prev = ""
    released_now = []

    for batch in list(batches):
        try:
            state = get_state()
        except Exception:
            # AC-5.4: an unreadable state denies this batch; nothing is committed.
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _with_released(state, released_now))
            if result["decision"] == "release":
                batch_id = _batch_id(batch)
                commit(batch_id)
                released_now.append(batch_id)
        results.append(result)

        sha = _candidate_sha(batch)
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
