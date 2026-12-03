"""Pipeline: run the release gate over a sequence of batches.

Spec reference: SPEC.md, M5 (AC-5.1 to AC-5.6).

``get_state`` is called once before each batch and never cached. Ids released
earlier in the same call are added to the ``released`` list of the state used
for later batches. ``commit`` is called only for batches decided ``"release"``.
"""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_JSON_OPTIONS = {"sort_keys": True, "separators": (",", ":"), "ensure_ascii": False}
_LIST_TYPES = (list, tuple, set, frozenset)


def _canonical_text(value):
    """Canonical JSON text of ``value``; falls back to ``repr`` for non-JSON values."""
    try:
        return json.dumps(value, **_JSON_OPTIONS)
    except (TypeError, ValueError):
        return repr(value)


def _batch_sha(batch):
    """SHA-256 hex digest of the canonical JSON of a batch (AC-5.5)."""
    return hashlib.sha256(_canonical_text(batch).encode("utf-8", "surrogatepass")).hexdigest()


def _json_safe(value):
    """Return ``value`` when it can be hashed by ``make_record``, else its ``repr``."""
    try:
        json.dumps(value, **_JSON_OPTIONS).encode("utf-8")
    except (TypeError, ValueError):
        return repr(value)
    return value


def _expect_part(batch):
    """The Expect part: ``{"batch_id": ...}``, or ``None`` when the batch has no batch_id."""
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": _json_safe(batch["batch_id"])}
    return None


def _state_for_batch(state, released_here):
    """Return a new state dict with ``released_here`` appended to its ``released`` list.

    The dict returned by ``get_state`` is copied, never modified (AC-5.6).
    """
    base = state if isinstance(state, dict) else {}
    prior = base.get("released")
    released = list(prior) if isinstance(prior, _LIST_TYPES) else []
    released.extend(released_here)
    result = dict(base)
    result["released"] = released
    return result


def process(batches, get_state, commit):
    """Run the release gate over ``batches`` in order.

    Returns ``{"results": [...], "chain": [...]}``: one evaluate result per batch
    and one chained decision record per batch (AC-5.3, AC-5.5). Does not mutate
    its arguments.
    """
    results = []
    chain = []
    prev = ""
    released_here = []

    for batch in batches:
        sha = _batch_sha(batch)
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            result = evaluate(batch, _state_for_batch(state, released_here))
            if result["decision"] == "release":
                commit(batch["batch_id"])
                released_here.append(batch["batch_id"])

        observe = {"candidate_sha256": sha, "reasons": list(result["reasons"])}
        decide = {"candidate_sha256": sha, "decision": result["decision"]}
        record = make_record(prev, _expect_part(batch), {"route": "release_gate"}, observe, decide)
        chain.append(record)
        prev = record["hash"]
        results.append(result)

    return {"results": results, "chain": chain}
