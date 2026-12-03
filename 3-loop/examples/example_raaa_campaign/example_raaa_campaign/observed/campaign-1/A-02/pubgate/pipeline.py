"""M5: run the release gate over a sequence of batches."""

import hashlib

from .gate import evaluate
from .record import _canon, make_record

_SEQUENCE_TYPES = (list, tuple, set, frozenset)


def process(batches, get_state, commit):
    results = []
    chain = []
    released_now = []  # ids committed earlier in this same call
    prev_hash = ""

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            base = state if isinstance(state, dict) else {}
            prior = base.get("released")
            released = list(prior) if isinstance(prior, _SEQUENCE_TYPES) else []
            released.extend(released_now)
            gate_state = dict(base)  # shallow copy; the caller's dict is not touched
            gate_state["released"] = released
            result = evaluate(batch, gate_state)
            if result["decision"] == "release":
                batch_id = batch["batch_id"]
                commit(batch_id)
                released_now.append(batch_id)

        results.append(result)

        sha = hashlib.sha256(_canon(batch).encode("utf-8")).hexdigest()
        batch_id = batch.get("batch_id") if isinstance(batch, dict) else None
        record = make_record(
            prev_hash,
            {"batch_id": batch_id},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev_hash = record["hash"]

    return {"results": results, "chain": chain}
