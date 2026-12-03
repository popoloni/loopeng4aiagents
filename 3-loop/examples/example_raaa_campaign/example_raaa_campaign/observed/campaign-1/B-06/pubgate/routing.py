"""Route selection: eligibility is decided before expected value (M1)."""

import math


def _is_number(value):
    """True for int and float, but not for bool (a bool is not a number here)."""
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _net_value(route, good_value, loss):
    """Net value good_value*p_good - cost - loss*p_harm, or None when an input is missing or not a number."""
    p_good = route.get("p_good")
    p_harm = route.get("p_harm")
    cost = route.get("cost")
    if not (_is_number(p_good) and _is_number(p_harm) and _is_number(cost)):
        return None
    return float(good_value * p_good - cost - loss * p_harm)


def _ineligibility(route, ceiling):
    """Return the reason a route is ineligible, or None when it is eligible (AC-1.1, AC-1.4)."""
    if "bound" not in route:
        return "no bound key: a route needs a conservative bound to be eligible"
    bound = route["bound"]
    if not _is_number(bound) or math.isnan(bound):
        return f"bound {bound!r} is not a number"
    if not bound <= ceiling:
        return f"bound {bound} exceeds ceiling {ceiling}"
    return None


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    Returns a dict with keys ``chosen``, ``net``, ``eligible`` and ``ineligible``. The arguments are not mutated.
    """
    result = {"chosen": None, "net": {}, "eligible": [], "ineligible": {}}
    if not isinstance(routes, (list, tuple)):
        return result

    ranked = []
    for route in routes:
        if not isinstance(route, dict) or not isinstance(route.get("name"), str):
            continue
        name = route["name"]

        net = _net_value(route, good_value, loss)
        if net is not None:
            result["net"][name] = float(round(net, 2))

        reason = _ineligibility(route, ceiling)
        if reason is None and (net is None or not math.isfinite(net)):
            reason = "p_good, p_harm and cost must be finite numbers to rank the route"
        if reason is not None:
            result["ineligible"][name] = reason
            continue

        result["eligible"].append(name)
        # Highest net first, then lowest cost, then alphabetical name.
        ranked.append((-float(round(net, 2)), route["cost"], name))

    if ranked:
        result["chosen"] = min(ranked)[2]
    return result
