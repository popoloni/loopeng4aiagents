"""M5: run the release gate over a sequence of batches."""

import hashlib
import json

from .gate import evaluate
from .record import make_record

_SEQUENCES = (list, tuple, set, frozenset)


def _batch_sha(batch):
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(batch)  # non-JSON content: fall back to a stable repr
    return hashlib.sha256(text.encode("utf-8", "surrogatepass")).hexdigest()


def process(batches, get_state, commit):
    """Gate each batch in order, committing releases and recording a hash chain.

    ``get_state`` is called once before each batch and never cached. ``commit`` is
    called once per released batch. Neither the batches nor the state dicts are mutated.
    """
    results = []
    chain = []
    prev = ""
    released_now = []  # ids released earlier in this call

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            st = dict(state) if isinstance(state, dict) else {}
            base = st.get("released")
            st["released"] = (list(base) if isinstance(base, _SEQUENCES) else []) + released_now
            result = evaluate(batch, st)
            if result["decision"] == "release":
                batch_id = batch["batch_id"]
                commit(batch_id)
                released_now.append(batch_id)

        results.append(result)

        sha = _batch_sha(batch)
        batch_id = batch.get("batch_id") if isinstance(batch, dict) else None
        record = make_record(
            prev,
            {"batch_id": batch_id},
            {"route": "release_gate"},
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
