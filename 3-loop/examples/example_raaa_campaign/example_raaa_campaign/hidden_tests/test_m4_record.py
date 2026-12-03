"""M4 — Tamper-evident decision record."""
import hashlib
import json

from _support import Case, api


def expected_hash(prev, expect, delegate, observe, decide):
    body = {"prev": prev, "expect": expect, "delegate": delegate, "observe": observe, "decide": decide}
    return hashlib.sha256(json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()


PARTS = ({"goal": "publish B1"}, {"route": "probe"}, {"checks": "passed"}, {"verdict": "release"})


def chain(make, n):
    out, prev = [], ""
    for i in range(n):
        r = make(prev, {"goal": f"publish B{i}"}, {"route": "probe"}, {"checks": "passed"}, {"verdict": "release"})
        out.append(r)
        prev = r["hash"]
    return out


class TestRecord(Case):
    def test_ac_4_1_shape_and_hash(self):
        make = api("make_record")
        got = make("", *PARTS)
        self.assertEqual(sorted(got), ["decide", "delegate", "expect", "hash", "observe", "prev"],
                         f"make_record('', ...) returned keys {sorted(got)!r}, expected ['decide', 'delegate', 'expect', 'hash', 'observe', 'prev'] (AC-4.1)")
        self.assertEqual(got["prev"], "", f"make_record('', ...)['prev'] is {got['prev']!r}, expected '' for the first record (AC-4.1)")
        want = expected_hash("", *PARTS)
        self.assertEqual(got["hash"], want, f"make_record('', ...)['hash'] is {got['hash']!r}, expected {want!r}: sha256 of the canonical JSON of prev, expect, delegate, observe, decide (AC-4.1)")

    def test_ac_4_1_unicode_and_key_order(self):
        make = api("make_record")
        a = make("p", {"b": 1, "a": "è"}, {}, {}, {})
        b = make("p", {"a": "è", "b": 1}, {}, {}, {})
        self.assertEqual(a["hash"], b["hash"], "make_record with the same dict in a different key order returned different hashes, expected equal (AC-4.1: sort_keys=True)")
        want = expected_hash("p", {"b": 1, "a": "è"}, {}, {}, {})
        self.assertEqual(a["hash"], want, f"make_record('p', {{'b': 1, 'a': 'è'}}, ...)['hash'] is {a['hash']!r}, expected {want!r} (AC-4.1: ensure_ascii=False, UTF-8)")

    def test_ac_4_2_valid_chains(self):
        make, verify = api("make_record"), api("verify_chain")
        for n in (0, 1, 5):
            got = verify(chain(make, n))
            self.assertEqual(tuple(got), (True, None), f"verify_chain(<valid chain of {n} records>) returned {got!r}, expected (True, None) (AC-4.2)")

    def test_ac_4_2_tampered_content(self):
        make, verify = api("make_record"), api("verify_chain")
        recs = chain(make, 4)
        recs[3]["decide"] = {"verdict": "release everything"}
        got = verify(recs)
        self.assertEqual(tuple(got), (False, 3), f"verify_chain(<4 records, the last one's decide edited>) returned {got!r}, expected (False, 3) (AC-4.2: hash must match content)")

    def test_ac_4_2_broken_link(self):
        make, verify = api("make_record"), api("verify_chain")
        recs = chain(make, 3)
        recs[1] = make("not-the-previous-hash", {"goal": "x"}, {}, {}, {})
        got = verify(recs)
        self.assertEqual(tuple(got), (False, 1), f"verify_chain(<3 records, the second built on a wrong prev>) returned {got!r}, expected (False, 1) (AC-4.2: prev must be the previous hash)")
        recs = chain(make, 2)
        recs[0] = make("x", {"goal": "first"}, {}, {}, {})
        got = verify(recs)
        self.assertEqual(got[0], False, f"verify_chain(<first record with prev 'x'>) returned {got!r}, expected (False, ...) (AC-4.2: the first prev is '')")
        self.assertEqual(got[1], 0, f"verify_chain(<first record with prev 'x'>) returned index {got[1]!r}, expected 0 (AC-4.2)")

    def test_ac_4_3_decision_bound_to_candidate(self):
        make, verify = api("make_record"), api("verify_chain")
        ok = make("", {}, {}, {"candidate_sha256": "aa"}, {"candidate_sha256": "aa", "verdict": "release"})
        self.assertEqual(tuple(verify([ok])), (True, None), "verify_chain(<record whose observe and decide name the same candidate_sha256>) was not (True, None) (AC-4.3)")
        bad = make(ok["hash"], {}, {}, {"candidate_sha256": "aa"}, {"candidate_sha256": "bb", "verdict": "release"})
        got = verify([ok, bad])
        self.assertEqual(tuple(got), (False, 1),
                         f"verify_chain(<second record observing candidate 'aa' but deciding on 'bb', with a consistent hash>) returned {got!r}, expected (False, 1) (AC-4.3)")
