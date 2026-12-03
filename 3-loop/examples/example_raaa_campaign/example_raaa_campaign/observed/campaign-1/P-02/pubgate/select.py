"""M1 - eligibility before expected value."""

import math

_NET_FIELDS = ("p_good", "p_harm", "cost")


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _net_value(route, good_value, loss):
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the route with the highest net value among the eligible routes.

    A route is eligible when its ``bound`` is a number <= ``ceiling``.
    Ineligible routes are never chosen. Ties on the net value (rounded to
    2 decimals) go to the lower ``cost``, then to the alphabetically
    smaller name. The arguments are never mutated.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    # (rank_net, cost, name) for each eligible route that has a net value
    candidates = []

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        has_value = all(field in route for field in _NET_FIELDS)
        values_ok = has_value and all(_is_number(route[f]) for f in _NET_FIELDS)
        if values_ok:
            value = round(_net_value(route, good_value, loss), 2)
            net[name] = value

        # Eligibility.
        reason = None
        if "bound" not in route:
            reason = "missing bound: no conservative bound given"
        elif not _is_number(route["bound"]) or math.isnan(route["bound"]):
            reason = "bound is not a number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"

        if reason is None and not values_ok:
            missing = [f for f in _NET_FIELDS if f not in route]
            if missing:
                reason = "missing " + ", ".join(missing) + ": net value cannot be computed"
            else:
                reason = "non-numeric " + ", ".join(_NET_FIELDS) + ": net value cannot be computed"

        if reason is not None:
            ineligible[name] = reason
        else:
            eligible.append(name)
            candidates.append((-value, route["cost"], name))

    chosen = None
    if candidates:
        candidates.sort(key=lambda c: (c[0], c[1], c[2]))
        chosen = candidates[0][2]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
