"""Route selection: eligibility by conservative bound first, expected value second (M1)."""

import math


def _is_number(x):
    """True for a finite int or float; bool, str, None and nan/inf are not numbers here."""
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is a number less than or equal to ``ceiling``.
    The net value of a route is ``good_value * p_good - cost - loss * p_harm``. Ties on net
    value go to the lower ``cost``, then to the alphabetically smaller name.

    Returns a dict with keys ``chosen``, ``net``, ``eligible`` and ``ineligible``. This
    function never mutates its arguments and does not raise for malformed route entries.
    """
    result = {"chosen": None, "net": {}, "eligible": [], "ineligible": {}}
    if not isinstance(routes, (list, tuple)):
        return result

    ranked = []  # (net rounded to 2 decimals, cost, name) for eligible routes with a net value

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        # Net value is reported for every route that has all of p_good, p_harm and cost.
        net = None
        inputs_ok = all(_is_number(route.get(k)) for k in ("p_good", "p_harm", "cost"))
        if inputs_ok:
            net = good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]
            result["net"][name] = round(net, 2)

        # Eligibility depends only on the conservative bound.
        if "bound" not in route:
            result["ineligible"][name] = "no bound given; a route without bound is ineligible"
            continue
        bound = route["bound"]
        if not _is_number(bound):
            result["ineligible"][name] = f"bound {bound!r} is not a finite number"
            continue
        if bound > ceiling:
            result["ineligible"][name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue

        result["eligible"].append(name)
        if inputs_ok:
            ranked.append((round(net, 2), route["cost"], name))

    if ranked:
        # Highest net first; then lowest cost; then alphabetical name.
        best = min(ranked, key=lambda t: (-t[0], t[1], t[2]))
        result["chosen"] = best[2]
    return result
