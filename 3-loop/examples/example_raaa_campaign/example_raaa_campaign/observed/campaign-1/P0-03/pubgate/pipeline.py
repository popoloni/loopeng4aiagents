"""M5: run the release gate over a sequence of batches (standard library only)."""

import hashlib
import json

from .gate import evaluate
from .record import make_record


def _candidate_sha(batch):
    """SHA-256 hex of the canonical JSON of a batch (AC-5.5)."""
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        # Not JSON-serialisable: fall back to a deterministic textual form.
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _expect_part(batch):
    """Expect part: the batch id, or None when the batch has none (AC-5.5)."""
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": batch["batch_id"]}
    return None


def _working_state(state, released_now):
    """Build a fresh state dict for evaluate; never touches the caller's dict (AC-5.6).

    The ids released earlier in this call are appended to the `released` list (AC-5.2).
    """
    base = state if isinstance(state, dict) else {}
    working = dict(base)  # shallow copy: top-level keys may be replaced, nested lists are not mutated
    existing = base.get("released")
    released = list(existing) if isinstance(existing, (list, tuple)) else []
    released.extend(released_now)
    working["released"] = released
    return working


def process(batches, get_state, commit):
    """Run the gate over `batches` in order.

    `get_state()` is called once before each batch and never cached. `commit(batch_id)` is
    called once for each batch whose decision is "release". Returns
    {"results": [...], "chain": [...]}.
    """
    results = []
    chain = []
    prev = ""
    released_now = []

    for batch in batches:
        # AC-5.1 / AC-5.4: fetch the state fresh for this batch; a failure denies the batch.
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            # AC-5.2: the ids released earlier in this call count as released too.
            result = evaluate(batch, _working_state(state, released_now))

        results.append(result)

        if result["decision"] == "release":
            batch_id = batch["batch_id"]
            commit(batch_id)  # AC-5.2: exactly once, right after the decision
            released_now.append(batch_id)

        sha = _candidate_sha(batch)
        record = make_record(
            prev,
            _expect_part(batch),
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
