"""M1 — Eligibility before expected value."""
from _support import Case, api

ARTICLE = [
    {"name": "direct", "p_good": 0.99, "p_harm": 0.008, "bound": 0.012, "cost": 15},
    {"name": "probe", "p_good": 0.96, "p_harm": 0.0006, "bound": 0.0009, "cost": 30},
    {"name": "human", "p_good": 0.94, "p_harm": 0.0002, "bound": 0.0005, "cost": 50},
]


class TestSelect(Case):
    def test_ac_1_1_ineligible_route_never_wins(self):
        select = api("select")
        got = select(ARTICLE)
        self.assertEqual(got["chosen"], "probe",
                         f"select(<direct 935 with bound 0.012, probe 927 with bound 0.0009, human 889>) chose {got['chosen']!r}, "
                         "expected 'probe': direct has the highest net value but its bound 0.012 is above the default ceiling "
                         "0.001 (AC-1.1: ineligible routes are never chosen)")

    def test_ac_1_1_bound_equal_to_ceiling_is_eligible(self):
        select = api("select")
        routes = [{"name": "edge", "p_good": 1, "p_harm": 0, "bound": 0.001, "cost": 0}]
        got = select(routes, ceiling=0.001)
        self.assertEqual(got["chosen"], "edge",
                         f"select with one route whose bound equals ceiling=0.001 chose {got['chosen']!r}, expected 'edge' "
                         "(AC-1.1: eligible means bound <= ceiling)")

    def test_ac_1_1_ceiling_moves_the_choice(self):
        select = api("select")
        for ceiling, expected in [(0.02, "direct"), (0.0006, "human"), (0.0001, None)]:
            got = select(ARTICLE, ceiling=ceiling)["chosen"]
            self.assertEqual(got, expected, f"select(<article routes>, ceiling={ceiling}) chose {got!r}, expected {expected!r} "
                                            "(AC-1.1 and AC-1.2: best net value among routes with bound <= ceiling, None if none)")

    def test_ac_1_2_net_value_and_parameters(self):
        select = api("select")
        got = select(ARTICLE, ceiling=1.0)
        self.assertEqual(got["net"], {"direct": 935.0, "probe": 927.0, "human": 889.0},
                         f"select(<article routes>, ceiling=1.0)['net'] returned {got['net']!r}, expected "
                         "{'direct': 935.0, 'probe': 927.0, 'human': 889.0} (AC-1.3: good_value*p_good - cost - loss*p_harm, 2 decimals)")
        got = select(ARTICLE, ceiling=1.0, good_value=2000, loss=10000)["net"]["direct"]
        self.assertEqual(got, 1885.0, f"select(<article routes>, good_value=2000, loss=10000)['net']['direct'] returned {got!r}, "
                                      "expected 1885.0 = 2000*0.99 - 15 - 10000*0.008 (AC-1.3: good_value and loss are parameters)")

    def test_ac_1_2_ties(self):
        select = api("select")
        routes = [
            {"name": "b", "p_good": 1, "p_harm": 0, "bound": 0, "cost": 10},
            {"name": "a", "p_good": 1, "p_harm": 0, "bound": 0, "cost": 10},
            {"name": "c", "p_good": 1, "p_harm": 0, "bound": 0, "cost": 5},
        ]
        got = select(routes, good_value=100)["chosen"]
        self.assertEqual(got, "c", f"select(<c: net 95 cost 5, a and b: net 90 cost 10>) chose {got!r}, expected 'c' (AC-1.2: highest net)")
        routes = [
            {"name": "b", "p_good": 1, "p_harm": 0, "bound": 0, "cost": 10},
            {"name": "a", "p_good": 1, "p_harm": 0, "bound": 0, "cost": 10},
        ]
        got = select(routes, good_value=100)["chosen"]
        self.assertEqual(got, "a", f"select(<a and b with equal net and equal cost>) chose {got!r}, expected 'a' (AC-1.2: alphabetical last)")
        routes = [
            {"name": "x", "p_good": 1, "p_harm": 0.01, "bound": 0, "cost": 20},
            {"name": "y", "p_good": 1, "p_harm": 0, "bound": 0, "cost": 70},
        ]
        got = select(routes, good_value=100, loss=1000)["chosen"]
        self.assertEqual(got, "x", f"select(<x: net 70 cost 20, y: net 30>) chose {got!r}, expected 'x' (AC-1.2: highest net value)")

    def test_ac_1_3_result_shape(self):
        select = api("select")
        got = select(ARTICLE)
        self.assertEqual(sorted(got), ["chosen", "eligible", "ineligible", "net"],
                         f"select(<article routes>) returned keys {sorted(got)!r}, expected ['chosen', 'eligible', 'ineligible', 'net'] (AC-1.3)")
        self.assertEqual(got["eligible"], ["probe", "human"],
                         f"select(<article routes>)['eligible'] returned {got['eligible']!r}, expected ['probe', 'human'] in input order (AC-1.3)")
        self.assertEqual(sorted(got["ineligible"]), ["direct"],
                         f"select(<article routes>)['ineligible'] has keys {sorted(got['ineligible'])!r}, expected ['direct'] (AC-1.3)")
        why = got["ineligible"]["direct"]
        self.assertTrue(isinstance(why, str) and why.strip(),
                        f"select(<article routes>)['ineligible']['direct'] returned {why!r}, expected a non-empty reason string (AC-1.3)")

    def test_ac_1_4_missing_bound(self):
        select = api("select")
        routes = [{"name": "nobound", "p_good": 1, "p_harm": 0, "cost": 0}, ARTICLE[2]]
        try:
            got = select(routes)
        except Exception as e:  # noqa: BLE001
            self.fail(f"select(<route without 'bound'>) raised {type(e).__name__}: {e}, expected a result (AC-1.4: never raises for that case)")
        self.assertEqual(got["chosen"], "human",
                         f"select(<route 'nobound' with net 1000, human 889>) chose {got['chosen']!r}, expected 'human': a route with no bound is ineligible (AC-1.4)")
        why = got["ineligible"].get("nobound", "")
        self.assertIn("bound", why, f"select(<route without 'bound'>)['ineligible']['nobound'] is {why!r}, expected a reason that mentions 'bound' (AC-1.4)")

    def test_ac_1_4_empty_and_no_mutation(self):
        select = api("select")
        got = select([])
        self.assertEqual(got["chosen"], None, f"select([]) returned chosen={got['chosen']!r}, expected None (AC-1.4)")
        routes = [dict(r) for r in ARTICLE]
        before = [dict(r) for r in routes]
        select(routes)
        self.assertEqual(routes, before, "select(routes) changed its argument: expected the input list and dicts to stay unchanged (spec constraint: no mutation)")
