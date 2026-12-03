"""M1: eligibility before expected value.

A route is eligible when its ``bound`` is at most ``ceiling``. Only eligible
routes can be chosen; among them the one with the highest net value wins.
"""

import math


def _is_number(value):
    """True for finite int/float values; bool is not a number here."""
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose a route among the eligible ones by net value.

    Never raises for malformed routes; problems are reported in ``ineligible``.
    Does not mutate its arguments.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (-net, cost, name) for eligible, scoreable routes

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        # Net value, computed only when every scoring input is a usable number.
        value = None
        if all(_is_number(route.get(k)) for k in ("p_good", "p_harm", "cost")):
            value = (
                good_value * route["p_good"]
                - route["cost"]
                - loss * route["p_harm"]
            )
            if not math.isfinite(value):
                value = None
            else:
                net[name] = round(value, 2)

        # Eligibility by bound.
        if "bound" not in route:
            reason = "no bound given; a route without bound is ineligible"
        elif not _is_number(route["bound"]):
            reason = f"bound {route['bound']!r} is not a finite number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        elif value is None:
            reason = "p_good, p_harm and cost must all be numbers to score the route"
        else:
            reason = None

        if reason is not None:
            ineligible[name] = reason
            continue

        eligible.append(name)
        candidates.append((-value, route["cost"], name))

    chosen = min(candidates)[2] if candidates else None

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
