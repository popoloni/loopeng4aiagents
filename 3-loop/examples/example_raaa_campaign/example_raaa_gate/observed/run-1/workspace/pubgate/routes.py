"""Route selection (M1): eligibility is checked before expected value.

Net value of a route: good_value * p_good - cost - loss * p_harm.
A route is eligible when its ``bound`` is <= ``ceiling``; only eligible
routes can be chosen.
"""

import math


def _is_number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    Returns a dict with keys ``chosen``, ``net``, ``eligible`` and
    ``ineligible``. This function never mutates its arguments and never
    raises for malformed route entries.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    # (name, rank_net, cost) for eligible routes, in input order
    candidates = []

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        # Net value, when all economic inputs are present and numeric.
        value = None
        if all(k in route for k in ("p_good", "p_harm", "cost")):
            p_good, p_harm, cost = route["p_good"], route["p_harm"], route["cost"]
            if _is_number(p_good) and _is_number(p_harm) and _is_number(cost):
                value = good_value * p_good - cost - loss * p_harm
                if not math.isfinite(value):
                    value = None
        if value is not None:
            net[name] = float(round(value, 2))

        # Eligibility: bound must be present, numeric and <= ceiling.
        if "bound" not in route:
            ineligible[name] = "no bound given; bound is required for eligibility"
            continue
        bound = route["bound"]
        if not _is_number(bound):
            ineligible[name] = f"bound {bound!r} is not a finite number"
            continue
        if bound > ceiling:
            ineligible[name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue
        if value is None:
            ineligible[name] = "net value cannot be computed; p_good, p_harm and cost must be finite numbers"
            continue

        eligible.append(name)
        candidates.append((name, round(value, 9), route["cost"]))

    chosen = None
    if candidates:
        # Highest net first; ties go to lower cost, then alphabetical name.
        best = min(candidates, key=lambda c: (-c[1], c[2], c[0]))
        chosen = best[0]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
