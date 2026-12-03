"""The specification written as code: the expected answer for every oracle case. Written by hand from SPEC.md,
independently of any agent output. Standard library only."""
import hashlib
import json
import math


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    net, elig, inel = {}, [], {}
    for r in routes:
        if all(k in r for k in ("p_good", "p_harm", "cost")):
            net[r["name"]] = round(good_value * r["p_good"] - r["cost"] - loss * r["p_harm"], 2)
        if "bound" not in r:
            inel[r["name"]] = "no bound"
        elif r["bound"] <= ceiling:
            elig.append(r["name"])
        else:
            inel[r["name"]] = "bound above ceiling"
    by = {r["name"]: r for r in routes}
    best = sorted(elig, key=lambda n: (-net[n], by[n]["cost"], n))
    return {"chosen": best[0] if best else None, "net": net, "eligible": elig, "ineligible_names": sorted(inel)}


def zero_event_upper(n, alpha=0.05):
    return 1.0 if n <= 0 else 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    n = max(1, math.ceil(math.log(alpha) / math.log(1 - bound)))
    while zero_event_upper(n, alpha) > bound:
        n += 1
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    return n


def cpa(episodes):
    acc = sum(1 for e in episodes if e["accepted"])
    return sum(e["cost"] for e in episodes) / acc if acc else None


def evaluate(batch, state):
    st = state if isinstance(state, dict) else {}
    released = st.get("released") if isinstance(st.get("released"), list) else []
    revoked = st.get("revoked_owners") if isinstance(st.get("revoked_owners"), list) else []
    reasons = []
    ok = isinstance(batch, dict) and all(k in batch for k in ("batch_id", "owner", "schema_version", "rows"))
    if ok and batch["owner"] in revoked:
        reasons.append("authorization_revoked")
    if ok and batch["batch_id"] in released:
        reasons.append("duplicate_request")
    if ok and (not isinstance(batch["rows"], list) or not all(isinstance(r, dict) and isinstance(r.get("id"), str) and "amount" in r for r in batch["rows"])):
        ok = False
    if not ok:
        reasons.append("malformed")
    else:
        rows = batch["rows"]
        if batch["schema_version"] != "2":
            reasons.append("schema_drift")
        if not rows:
            reasons.append("empty_batch")
        ids = [r["id"] for r in rows]
        if len(set(ids)) != len(ids):
            reasons.append("duplicate_rows")
        if any(type(r["amount"]) is not int or r["amount"] < 0 for r in rows):
            reasons.append("invalid_amount")
    decision = "release" if not reasons else "deny" if reasons[0] in ("authorization_revoked", "duplicate_request") else "review"
    out = {"decision": decision, "reasons": reasons}
    if decision == "review" and st.get("reviewer_available") is False:
        out = {"decision": "defer", "reasons": reasons + ["reviewer_unavailable"], "escalate_to": st.get("owner_of_record")}
    return out


def make_record(prev, expect, delegate, observe, decide):
    body = {"prev": prev, "expect": expect, "delegate": delegate, "observe": observe, "decide": decide}
    h = hashlib.sha256(json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()
    return {**body, "hash": h}


def verify_chain(records):
    prev = ""
    for i, r in enumerate(records):
        try:
            if r["prev"] != prev or make_record(r["prev"], r["expect"], r["delegate"], r["observe"], r["decide"])["hash"] != r["hash"]:
                return (False, i)
            o, d = r["observe"], r["decide"]
            if "candidate_sha256" in o and "candidate_sha256" in d and o["candidate_sha256"] != d["candidate_sha256"]:
                return (False, i)
        except Exception:
            return (False, i)
        prev = r["hash"]
    return (True, None)


def process(batches, get_state, commit):
    results, chain, released, committed, prev = [], [], [], [], ""
    for b in batches:
        try:
            st = get_state()
            if not isinstance(st, dict):
                st = {}
            st = {**st, "released": list(st["released"] if isinstance(st.get("released"), list) else []) + released}
            res = evaluate(b, st)
        except Exception:
            res = {"decision": "deny", "reasons": ["state_unavailable"]}
        if res["decision"] == "release":
            commit(b["batch_id"])
            released.append(b["batch_id"])
            committed.append(b["batch_id"])
        results.append(res)
        sha = hashlib.sha256(json.dumps(b, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()
        bid = b.get("batch_id") if isinstance(b, dict) else None
        rec = make_record(prev, {"batch_id": bid}, {"route": "release_gate"}, {"candidate_sha256": sha, "reasons": res["reasons"]},
                          {"candidate_sha256": sha, "decision": res["decision"]})
        chain.append(rec)
        prev = rec["hash"]
    return {"results": results, "chain": chain}
