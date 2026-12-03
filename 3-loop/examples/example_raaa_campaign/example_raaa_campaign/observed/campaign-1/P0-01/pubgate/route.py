"""M1: eligibility before expected value."""

import math

_DEFAULT_CEILING = 0.001
_DEFAULT_GOOD_VALUE = 1000
_DEFAULT_LOSS = 5000


def _num(x):
    """Return x if it is a real number (int or float, bool included), else None."""
    if isinstance(x, (int, float)):
        return x
    return None


def _is_finite(x):
    return not (isinstance(x, float) and (math.isnan(x) or math.isinf(x)))


def _net(route, good_value, loss):
    """Net value of a route, or None when its inputs are missing or not numeric."""
    p_good = _num(route.get("p_good"))
    p_harm = _num(route.get("p_harm"))
    cost = _num(route.get("cost"))
    if p_good is None or p_harm is None or cost is None:
        return None
    value = good_value * p_good - cost - loss * p_harm
    if not _is_finite(value):
        return None
    return value


def select(routes, ceiling=_DEFAULT_CEILING, good_value=_DEFAULT_GOOD_VALUE, loss=_DEFAULT_LOSS):
    """Choose the best eligible route by net value.

    A route is eligible when its bound is <= ceiling; ineligible routes are never
    chosen. Returns a dict with keys chosen, net, eligible and ineligible.
    Never raises for malformed route entries; the problem is reported as an
    ineligibility reason instead. Does not mutate its arguments.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net_map = {}
    eligible = []
    ineligible = {}
    candidates = []  # (net rounded to 2 decimals, cost, name as str, name)

    for index, route in enumerate(routes):
        if not isinstance(route, dict):
            ineligible["route_%d" % index] = "route is not a dict"
            continue
        name = route.get("name", "route_%d" % index)

        value = _net(route, good_value, loss)
        if value is not None:
            net_map[name] = round(value, 2)

        if "bound" not in route:
            ineligible[name] = "missing bound"
            continue

        bound = _num(route.get("bound"))
        if bound is None or (isinstance(bound, float) and math.isnan(bound)):
            ineligible[name] = "bound is not a number"
            continue

        if bound > ceiling:
            ineligible[name] = "bound %s exceeds ceiling %s" % (bound, ceiling)
            continue

        eligible.append(name)
        if value is not None:
            candidates.append((round(value, 2), _num(route.get("cost")), str(name), name))

    chosen = None
    if candidates:
        # Highest net; tie goes to lower cost, then to alphabetical name.
        best = min(candidates, key=lambda c: (-c[0], c[1], c[2]))
        chosen = best[3]

    return {
        "chosen": chosen,
        "net": net_map,
        "eligible": eligible,
        "ineligible": ineligible,
    }
