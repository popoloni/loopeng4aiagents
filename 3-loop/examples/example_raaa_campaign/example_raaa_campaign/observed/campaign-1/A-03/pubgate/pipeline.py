"""M5: run the release gate over a sequence of batches."""

from __future__ import annotations

import hashlib
import json

from ._util import as_list
from .gate import evaluate
from .record import make_record


def _batch_sha(batch) -> str:
    try:
        text = json.dumps(batch, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    except (TypeError, ValueError):
        # Values JSON cannot encode: fall back to repr so one bad batch cannot stop the run.
        text = repr(batch)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _expect_for(batch):
    if isinstance(batch, dict) and "batch_id" in batch:
        return {"batch_id": batch["batch_id"]}
    return None


def process(batches, get_state, commit) -> dict:
    """Gate each batch in order, committing releases. Returns {"results": [...], "chain": [...]}."""
    results: list = []
    chain: list = []
    released_here: list = []
    prev = ""

    for batch in batches:
        try:
            state = get_state()
        except Exception:
            result = {"decision": "deny", "reasons": ["state_unavailable"]}
        else:
            current = dict(state) if isinstance(state, dict) else {}
            current["released"] = as_list(current.get("released")) + released_here
            result = evaluate(batch, current)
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
            {"candidate_sha256": sha, "reasons": list(result["reasons"])},
            {"candidate_sha256": sha, "decision": result["decision"]},
        )
        chain.append(record)
        prev = record["hash"]

    return {"results": results, "chain": chain}
