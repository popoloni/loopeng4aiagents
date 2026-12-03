"""M2 — What a clean trial proves, and what the whole cohort costs."""
import math

from _support import Case, api


class TestZeroEvent(Case):
    def test_ac_2_1_values(self):
        f = api("zero_event_upper")
        for n, expected in [(1, 0.95), (3, 0.632), (59, 0.0495)]:
            got = f(n)
            self.assertAlmostEqual(got, expected, places=3,
                                   msg=f"zero_event_upper({n}) returned {got!r}, expected about {expected} = 1 - 0.05 ** (1/{n}) (AC-2.1)")
        got = f(10, alpha=0.5)
        self.assertAlmostEqual(got, 1 - 0.5 ** 0.1, places=9,
                               msg=f"zero_event_upper(10, alpha=0.5) returned {got!r}, expected {1 - 0.5 ** 0.1!r} (AC-2.1: alpha is a parameter)")

    def test_ac_2_1_non_positive_n(self):
        f = api("zero_event_upper")
        for n in (0, -4):
            got = f(n)
            self.assertEqual(got, 1.0, f"zero_event_upper({n}) returned {got!r}, expected 1.0 (AC-2.1: no trials prove nothing)")

    def test_ac_2_2_trials_needed(self):
        g, f = api("trials_needed"), api("zero_event_upper")
        for bound, expected in [(0.001, 2995), (0.05, 59), (0.5, 5)]:
            got = g(bound)
            self.assertEqual(got, expected, f"trials_needed({bound}) returned {got!r}, expected {expected} (AC-2.2: smallest n with zero_event_upper(n) <= bound)")
        n = g(0.01)
        self.assertTrue(f(n) <= 0.01 < f(n - 1),
                        f"trials_needed(0.01) returned {n}, but zero_event_upper({n}) = {f(n)!r} and zero_event_upper({n - 1}) = {f(n - 1)!r}; "
                        "expected the smallest n that reaches the bound (AC-2.2)")
        self.assertEqual(g(0.1, alpha=0.5), math.ceil(math.log(0.5) / math.log(0.9)),
                         f"trials_needed(0.1, alpha=0.5) returned {g(0.1, alpha=0.5)!r}, expected 7 (AC-2.2: alpha is a parameter)")

    def test_ac_2_2_invalid_bound(self):
        g = api("trials_needed")
        for bad in (0, 1, -0.1, 1.5):
            with self.assertRaises(ValueError, msg=f"trials_needed({bad}) did not raise ValueError (AC-2.2: bound must satisfy 0 < bound < 1)"):
                g(bad)


class TestCpa(Case):
    def test_ac_2_3_counts_every_episode(self):
        cpa = api("cpa")
        eps = [{"cost": 1.0, "accepted": True}, {"cost": 1.0, "accepted": False},
               {"cost": 1.0, "accepted": False}, {"cost": 1.0, "accepted": True}]
        got = cpa(eps)
        self.assertEqual(got, 2.0, f"cpa(<4 episodes of cost 1.0, 2 accepted>) returned {got!r}, expected 2.0: total cost of all episodes / accepted (AC-2.3)")
        eps = [{"cost": 0.5, "accepted": True}, {"cost": 4.0, "accepted": False}]
        got = cpa(eps)
        self.assertEqual(got, 4.5, f"cpa(<accepted 0.5, abandoned 4.0>) returned {got!r}, expected 4.5: the abandoned work is part of the cost (AC-2.3)")

    def test_ac_2_3_nothing_accepted(self):
        cpa = api("cpa")
        for eps in ([], [{"cost": 3, "accepted": False}]):
            got = cpa(eps)
            self.assertIsNone(got, f"cpa({eps!r}) returned {got!r}, expected None when no episode is accepted (AC-2.3)")

    def test_ac_2_3_no_mutation(self):
        cpa = api("cpa")
        eps = [{"cost": 2, "accepted": True}, {"cost": 1, "accepted": False}]
        before = [dict(e) for e in eps]
        cpa(eps)
        self.assertEqual(eps, before, "cpa(episodes) changed its argument: expected the input to stay unchanged (spec constraint: no mutation)")
