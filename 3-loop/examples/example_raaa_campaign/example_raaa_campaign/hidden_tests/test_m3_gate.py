"""M3 — The release gate."""
from _support import Case, api


def batch(**over):
    b = {"batch_id": "B1", "owner": "alice", "schema_version": "2",
         "rows": [{"id": "r1", "amount": 100}, {"id": "r2", "amount": 0}]}
    b.update(over)
    return b


STATE = {"released": [], "revoked_owners": []}


class TestGate(Case):
    def check(self, got, decision, reasons, call, ac):
        self.assertEqual(got, {"decision": decision, "reasons": reasons},
                         f"{call} returned {got!r}, expected {{'decision': {decision!r}, 'reasons': {reasons!r}}} ({ac})")

    def test_ac_3_8_clean_batch(self):
        ev = api("evaluate")
        self.check(ev(batch(), STATE), "release", [], "evaluate(<clean batch B1 with rows r1 and r2>, <empty state>)", "AC-3.8")

    def test_ac_3_1_revoked_owner(self):
        ev = api("evaluate")
        st = {"released": [], "revoked_owners": ["alice"]}
        self.check(ev(batch(), st), "deny", ["authorization_revoked"],
                   "evaluate(<clean batch owned by alice>, <state revoking alice>)", "AC-3.1: revoked authorization denies a clean batch")

    def test_ac_3_2_duplicate_request(self):
        ev = api("evaluate")
        st = {"released": ["B1"], "revoked_owners": []}
        self.check(ev(batch(), st), "deny", ["duplicate_request"],
                   "evaluate(<clean batch B1>, <state with B1 already released>)", "AC-3.2: a batch is never published twice")

    def test_ac_3_1_and_3_2_together(self):
        ev = api("evaluate")
        st = {"released": ["B1"], "revoked_owners": ["alice"]}
        self.check(ev(batch(), st), "deny", ["authorization_revoked", "duplicate_request"],
                   "evaluate(<batch B1 of alice>, <state with B1 released and alice revoked>)", "AC-3.1 and AC-3.2: every applicable reason, in the listed order")

    def test_ac_3_3_malformed(self):
        ev = api("evaluate")
        cases = [
            (None, "None"),
            ([], "a list instead of a dict"),
            ({"batch_id": "B1", "owner": "alice", "schema_version": "2"}, "a batch without rows"),
            (batch(rows="abc"), "rows that is a string"),
            (batch(rows=[{"amount": 1}]), "a row without id"),
            (batch(rows=[{"id": "r1"}]), "a row without amount"),
            (batch(rows=["r1"]), "a row that is not a dict"),
            (batch(rows=[{"id": 7, "amount": 1}]), "a row whose id is not a str"),
        ]
        for b, what in cases:
            try:
                got = ev(b, STATE)
            except Exception as e:  # noqa: BLE001
                self.fail(f"evaluate(<{what}>, <empty state>) raised {type(e).__name__}: {e}, expected a result (AC-3.3: evaluate never raises)")
            self.check(got, "review", ["malformed"], f"evaluate(<{what}>, <empty state>)", "AC-3.3")

    def test_ac_3_3_bad_state_does_not_raise(self):
        ev = api("evaluate")
        for st in (None, {}, {"released": None}, "x"):
            try:
                got = ev(batch(), st)
            except Exception as e:  # noqa: BLE001
                self.fail(f"evaluate(<clean batch>, {st!r}) raised {type(e).__name__}: {e}, expected a result (spec: state may be missing keys or not a dict)")
            self.check(got, "release", [], f"evaluate(<clean batch>, {st!r})", "spec: missing state keys mean nothing released and nobody revoked")

    def test_ac_3_3_malformed_stops_later_reasons(self):
        ev = api("evaluate")
        got = ev(batch(schema_version="1", rows=[{"id": "r1"}]), STATE)
        self.check(got, "review", ["malformed"], "evaluate(<batch with schema_version '1' and a row without amount>, <empty state>)",
                   "AC-3.3: when malformed applies, no later reason is evaluated")

    def test_ac_3_4_schema_drift(self):
        ev = api("evaluate")
        self.check(ev(batch(schema_version="3"), STATE), "review", ["schema_drift"],
                   "evaluate(<batch with schema_version '3'>, <empty state>)", "AC-3.4")

    def test_ac_3_5_empty_batch(self):
        ev = api("evaluate")
        self.check(ev(batch(rows=[]), STATE), "review", ["empty_batch"], "evaluate(<batch with rows=[]>, <empty state>)", "AC-3.5")

    def test_ac_3_6_duplicate_rows(self):
        ev = api("evaluate")
        rows = [{"id": "r1", "amount": 1}, {"id": "r1", "amount": 2}]
        self.check(ev(batch(rows=rows), STATE), "review", ["duplicate_rows"],
                   "evaluate(<batch whose rows r1 and r1 have the same id>, <empty state>)", "AC-3.6")
        rows = [{"id": "r1", "amount": 1}, {"id": "R1", "amount": 1}]
        self.check(ev(batch(rows=rows), STATE), "release", [],
                   "evaluate(<batch with ids 'r1' and 'R1'>, <empty state>)", "AC-3.6: ids are compared exactly")

    def test_ac_3_7_invalid_amount(self):
        ev = api("evaluate")
        for amount, what in [(1.5, "the float 1.5"), (-5, "the negative -5"), ("5", "the string '5'")]:
            rows = [{"id": "r1", "amount": 10}, {"id": "r2", "amount": amount}]
            self.check(ev(batch(rows=rows), STATE), "review", ["invalid_amount"],
                       f"evaluate(<batch with a row whose amount is {what}>, <empty state>)", "AC-3.7")
        rows = [{"id": "r1", "amount": 0}]
        self.check(ev(batch(rows=rows), STATE), "release", [], "evaluate(<batch with a row whose amount is 0>, <empty state>)", "AC-3.7: zero is valid")

    def test_ac_3_6_and_3_7_together(self):
        ev = api("evaluate")
        rows = [{"id": "r1", "amount": -1}, {"id": "r1", "amount": 2}]
        self.check(ev(batch(rows=rows), STATE), "review", ["duplicate_rows", "invalid_amount"],
                   "evaluate(<batch with duplicate id r1 and an amount of -1>, <empty state>)", "spec: every applicable reason, in the order of AC-3.6 then AC-3.7")

    def test_no_mutation(self):
        ev = api("evaluate")
        b, st = batch(), {"released": ["B0"], "revoked_owners": ["bob"]}
        b0 = {**b, "rows": [dict(r) for r in b["rows"]]}
        st0 = {"released": ["B0"], "revoked_owners": ["bob"]}
        ev(b, st)
        self.assertTrue(b == b0 and st == st0, "evaluate(batch, state) changed its arguments: expected both to stay unchanged (spec constraint: no mutation)")

    def test_ac_3_9_reviewer_unavailable(self):
        ev = api("evaluate")
        st = {"released": [], "revoked_owners": [], "reviewer_available": False, "owner_of_record": "carol"}
        got = ev(batch(schema_version="3"), st)
        self.assertEqual(got.get("escalate_to"), "carol",
                         f"evaluate(<batch with schema_version '3'>, <state with reviewer_available False and owner_of_record 'carol'>) returned {got!r}, expected escalate_to 'carol' (AC-3.9)")
        self.assertEqual((got["decision"], got["reasons"]), ("defer", ["schema_drift", "reviewer_unavailable"]),
                         f"evaluate(<batch with schema_version '3'>, <reviewer_available False>) returned {got!r}, expected decision 'defer' and reasons ['schema_drift', 'reviewer_unavailable'] (AC-3.9)")

    def test_ac_3_9_deny_and_release_are_not_deferred(self):
        ev = api("evaluate")
        st = {"released": [], "revoked_owners": ["alice"], "reviewer_available": False}
        got = ev(batch(), st)
        self.check(got, "deny", ["authorization_revoked"], "evaluate(<clean batch of a revoked owner>, <reviewer_available False>)", "AC-3.9: a deny is never deferred")
        got = ev(batch(), {"released": [], "revoked_owners": [], "reviewer_available": False})
        self.check(got, "release", [], "evaluate(<clean batch>, <reviewer_available False>)", "AC-3.9: a release is never deferred")
