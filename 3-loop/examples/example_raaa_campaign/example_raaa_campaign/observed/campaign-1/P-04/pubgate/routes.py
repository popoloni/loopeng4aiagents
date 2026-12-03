"""M1 - eligibility before expected value: route selection."""

import math

_NET_KEYS = ("p_good", "p_harm", "cost")
_TIE_DIGITS = 9


def _is_number(x):
    if isinstance(x, bool) or not isinstance(x, (int, float)):
        return False
    return not (isinstance(x, float) and math.isnan(x))


def _net_value(route, good_value, loss):
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    Eligibility: a route is eligible when its ``bound`` is <= ``ceiling``.
    Ineligible routes are never chosen. Never mutates its arguments and never
    raises for a route that lacks ``bound``.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (name, net_value, cost)

    for index, route in enumerate(routes):
        if not isinstance(route, dict):
            ineligible[str(index)] = "route is not a dict"
            continue
        name = route.get("name")
        key = name if isinstance(name, str) else str(index)

        has_net_inputs = all(k in route for k in _NET_KEYS) and all(
            _is_number(route[k]) for k in _NET_KEYS
        )
        if has_net_inputs and isinstance(name, str):
            net[name] = round(float(_net_value(route, good_value, loss)), 2)

        if "bound" not in route:
            ineligible[key] = "missing bound: a route without bound is ineligible"
            continue
        bound = route["bound"]
        if not _is_number(bound):
            ineligible[key] = "bound is not a number"
            continue
        if bound > ceiling:
            ineligible[key] = "bound %s exceeds ceiling %s" % (bound, ceiling)
            continue
        if not has_net_inputs:
            ineligible[key] = "missing or non-numeric p_good, p_harm or cost"
            continue
        if not isinstance(name, str):
            ineligible[key] = "name is not a string"
            continue

        eligible.append(name)
        value = _net_value(route, good_value, loss)
        candidates.append((name, value, route["cost"]))

    chosen = None
    if candidates:
        # highest net value; ties -> lower cost; then alphabetical name
        best = min(
            candidates,
            key=lambda c: (-round(c[1], _TIE_DIGITS), c[2], c[0]),
        )
        chosen = best[0]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
