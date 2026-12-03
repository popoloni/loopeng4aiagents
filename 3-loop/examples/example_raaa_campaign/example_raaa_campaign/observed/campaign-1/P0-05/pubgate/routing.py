"""Eligibility before expected value (M1): route selection."""

import math

_NET_KEYS = ("p_good", "p_harm", "cost")


def _is_number(x):
    """True for a finite int or float. Bools are ints, so they count as numbers."""
    if isinstance(x, float):
        return math.isfinite(x)
    return isinstance(x, int)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is less than or equal to ``ceiling``.
    The net value is ``good_value * p_good - cost - loss * p_harm``.
    Ties go to the lower cost, then to the alphabetically lower name.
    Never raises for malformed routes; those are reported as ineligible.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []  # (name, rounded net, cost) for eligible routes, in input order
    ineligible = {}

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        reasons = []

        # Net value, when the three inputs exist and are finite numbers.
        value = None
        missing = [k for k in _NET_KEYS if k not in route]
        if missing:
            reasons.append("missing " + ", ".join(missing))
        elif all(_is_number(route[k]) for k in _NET_KEYS):
            value = (
                good_value * route["p_good"]
                - route["cost"]
                - loss * route["p_harm"]
            )
            net[name] = round(value, 2)
        else:
            reasons.append("p_good, p_harm and cost must be finite numbers")

        # Eligibility by bound.
        if "bound" not in route:
            reasons.append("missing bound: a route without a bound is ineligible")
        elif not _is_number(route["bound"]):
            reasons.append("bound must be a finite number")
        elif route["bound"] > ceiling:
            reasons.append(f"bound {route['bound']} exceeds ceiling {ceiling}")

        if reasons:
            ineligible[name] = "; ".join(reasons)
        else:
            eligible.append((name, round(value, 2), route["cost"]))

    chosen = None
    if eligible:
        # Highest net first, then lower cost, then alphabetical name.
        chosen = min(eligible, key=lambda e: (-e[1], e[2], e[0]))[0]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": [e[0] for e in eligible],
        "ineligible": ineligible,
    }
