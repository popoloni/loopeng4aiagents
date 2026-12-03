"""M1: eligibility before expected value."""

import math

_VALUE_KEYS = ("p_good", "p_harm", "cost")


def _is_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its conservative ``bound`` is <= ``ceiling``.
    Ties on net value go to the lower cost, then to the alphabetically
    smaller name. Never mutates ``routes`` and never raises for bad routes.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []      # names, input order
    ineligible = {}    # name -> reason
    scored = []        # (name, raw net, cost) for eligible routes

    for route in routes:
        if not isinstance(route, dict) or not isinstance(route.get("name"), str):
            continue
        name = route["name"]

        # Value fields: needed for the net value, and for choosing the route.
        missing = [k for k in _VALUE_KEYS if k not in route]
        value_ok = not missing and all(_is_num(route[k]) for k in _VALUE_KEYS)
        if value_ok:
            raw = good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]
            net[name] = float(round(raw, 2))

        # Eligibility reason, checked in order: bound, then value fields.
        reason = None
        if "bound" not in route:
            reason = "missing bound: the route has no conservative bound"
        elif not _is_num(route["bound"]):
            reason = "bound is not a finite number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        elif missing:
            reason = "missing " + ", ".join(missing) + ": net value is undefined"
        elif not value_ok:
            reason = "non-numeric " + ", ".join(_VALUE_KEYS) + ": net value is undefined"

        if reason is not None:
            ineligible[name] = reason
        else:
            eligible.append(name)
            scored.append((name, raw, route["cost"]))

    chosen = None
    if scored:
        chosen = min(scored, key=lambda e: (-e[1], e[2], e[0]))[0]

    return {"chosen": chosen, "net": net, "eligible": eligible, "ineligible": ineligible}
