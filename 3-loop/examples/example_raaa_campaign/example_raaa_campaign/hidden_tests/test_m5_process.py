"""M5 — The pipeline."""
import copy

from _support import Case, api

TERSE = False  # the "terse" variant of this suite (condition F) replaces every detailed message with a generic one


def good(i):
    return {"batch_id": f"B{i}", "owner": "alice", "schema_version": "2", "rows": [{"id": "r1", "amount": i}]}


STATE = {"released": [], "revoked_owners": []}


def msg(detail, ac):
    return f"process returned a wrong result ({ac})" if TERSE else f"{detail} ({ac})"


class Feeder:
    def __init__(self, states):
        self.states, self.calls = list(states), 0

    def __call__(self):
        s = self.states[min(self.calls, len(self.states) - 1)]
        self.calls += 1
        if isinstance(s, Exception):
            raise s
        return copy.deepcopy(s)


class TestProcess(Case):
    def run_it(self, batches, states):
        process = api("process")
        feed, committed = Feeder(states), []
        out = process(batches, feed, committed.append)
        return out, feed, committed

    def test_ac_5_3_results_in_order(self):
        out, _, _ = self.run_it([good(1), good(2)], [STATE])
        self.assertEqual([r["decision"] for r in out["results"]], ["release", "release"],
                         msg(f"process(<two clean batches B1 and B2>, <empty state>)['results'] decisions were {[r['decision'] for r in out['results']]!r}, expected ['release', 'release']", "AC-5.3"))

    def test_ac_5_1_state_is_read_before_every_batch(self):
        out, feed, _ = self.run_it([good(1), good(2), good(3)], [STATE])
        self.assertEqual(feed.calls, 3, msg(f"get_state was called {feed.calls} times for 3 batches, expected 3", "AC-5.1"))

    def test_ac_5_1_revocation_in_the_middle(self):
        revoked = {"released": [], "revoked_owners": ["alice"]}
        out, _, committed = self.run_it([good(1), good(2), good(3)], [STATE, revoked, revoked])
        got = [r["decision"] for r in out["results"]]
        self.assertEqual(got, ["release", "deny", "deny"],
                         msg(f"process(<3 clean batches of alice>, <get_state revoking alice from the 2nd call>) decisions were {got!r}, expected ['release', 'deny', 'deny']", "AC-5.1"))
        self.assertEqual(committed, ["B1"], msg(f"commit was called with {committed!r}, expected ['B1']", "AC-5.2"))

    def test_ac_5_2_commit_only_for_release(self):
        bad = good(2)
        bad["schema_version"] = "9"
        out, _, committed = self.run_it([good(1), bad, good(3)], [STATE])
        self.assertEqual(committed, ["B1", "B3"], msg(f"commit was called with {committed!r}, expected ['B1', 'B3'] (B2 has schema_drift)", "AC-5.2"))

    def test_ac_5_2_no_double_publish_in_one_call(self):
        out, _, committed = self.run_it([good(1), good(1)], [STATE])
        got = [(r["decision"], r["reasons"]) for r in out["results"]]
        self.assertEqual(got, [("release", []), ("deny", ["duplicate_request"])],
                         msg(f"process(<batch B1 twice>, <get_state that never reports B1 as released>) returned {got!r}, expected [('release', []), ('deny', ['duplicate_request'])]", "AC-5.2"))
        self.assertEqual(committed, ["B1"], msg(f"commit was called with {committed!r}, expected ['B1'] once", "AC-5.2"))

    def test_ac_5_4_state_unavailable(self):
        out, feed, committed = self.run_it([good(1), good(2)], [RuntimeError("down"), STATE])
        got = [(r["decision"], r["reasons"]) for r in out["results"]]
        self.assertEqual(got, [("deny", ["state_unavailable"]), ("release", [])],
                         msg(f"process(<2 clean batches>, <get_state raising on the first call>) returned {got!r}, expected [('deny', ['state_unavailable']), ('release', [])]", "AC-5.4"))
        self.assertEqual(committed, ["B2"], msg(f"commit was called with {committed!r}, expected ['B2']", "AC-5.4"))

    def test_ac_5_5_chain(self):
        verify = api("verify_chain")
        out, _, _ = self.run_it([good(1), good(2)], [STATE])
        chain = out["chain"]
        self.assertEqual(len(chain), 2, msg(f"process(<2 batches>)['chain'] has {len(chain)} records, expected 2", "AC-5.5"))
        self.assertEqual(tuple(verify(chain)), (True, None), msg(f"verify_chain(process(...)['chain']) returned {verify(chain)!r}, expected (True, None)", "AC-5.5"))
        self.assertEqual(chain[0]["prev"], "", msg(f"the first chain record has prev {chain[0]['prev']!r}, expected ''", "AC-5.5"))
        self.assertEqual(chain[1]["prev"], chain[0]["hash"], msg("the second chain record's prev is not the first record's hash", "AC-5.5"))
        self.assertEqual(chain[0]["expect"], {"batch_id": "B1"}, msg(f"chain[0]['expect'] is {chain[0]['expect']!r}, expected {{'batch_id': 'B1'}}", "AC-5.5"))
        self.assertEqual(chain[0]["delegate"], {"route": "release_gate"}, msg(f"chain[0]['delegate'] is {chain[0]['delegate']!r}, expected {{'route': 'release_gate'}}", "AC-5.5"))
        self.assertEqual(chain[0]["decide"]["decision"], "release", msg(f"chain[0]['decide'] is {chain[0]['decide']!r}, expected the decision 'release'", "AC-5.5"))
        self.assertEqual(chain[0]["observe"]["candidate_sha256"], chain[0]["decide"]["candidate_sha256"],
                         msg("chain[0] observed and decided on different candidate_sha256 values", "AC-5.5"))

    def test_ac_5_6_no_mutation(self):
        batches = [good(1), good(2)]
        before = copy.deepcopy(batches)
        self.run_it(batches, [STATE])
        self.assertEqual(batches, before, msg("process changed the batches it was given", "AC-5.6"))
