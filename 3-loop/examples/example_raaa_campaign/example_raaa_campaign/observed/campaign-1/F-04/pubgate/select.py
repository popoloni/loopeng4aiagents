"""M1 - Eligibility before expected value: route selection.

A route is eligible when its conservative harm ``bound`` is at most ``ceiling``.
Only eligible routes can be chosen; among them the highest net value wins.
"""

import math

_REQUIRED_NUMBERS = ("p_good", "p_harm", "cost")


def _is_number(value):
    """True for finite int/float values; bool, str, None and nan/inf are rejected."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return math.isfinite(value)


def _net(route, good_value, loss):
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def _ineligibility_reason(route, ceiling):
    """Return a non-empty reason string if the route is ineligible, else None."""
    if "bound" not in route:
        return "route has no bound; a conservative bound is required"
    bound = route["bound"]
    if not _is_number(bound):
        return "bound is not a finite number"
    if bound > ceiling:
        return "bound " + repr(bound) + " exceeds ceiling " + repr(ceiling)
    for key in _REQUIRED_NUMBERS:
        if key not in route:
            return "route has no " + key + "; cannot compute its net value"
        if not _is_number(route[key]):
            return key + " is not a finite number; cannot compute its net value"
    return None


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the best eligible route.

    Returns a dict with keys ``chosen`` (name or None), ``net`` (name -> net value
    rounded to 2 decimals, for every route with p_good, p_harm and cost),
    ``eligible`` (eligible names in input order) and ``ineligible``
    (name -> non-empty reason). Never raises for a route missing ``bound``.
    The arguments are not mutated.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (sort_key, name) for eligible routes

    for index, route in enumerate(routes):
        if not isinstance(route, dict):
            ineligible["<route " + str(index) + ">"] = "route is not a dict"
            continue
        name = route.get("name")
        if not isinstance(name, str):
            name = "<route " + str(index) + ">"

        has_numbers = all(
            key in route and _is_number(route[key]) for key in _REQUIRED_NUMBERS
        )
        value = _net(route, good_value, loss) if has_numbers else None
        if value is not None:
            net[name] = round(value, 2)

        reason = _ineligibility_reason(route, ceiling)
        if reason is not None:
            ineligible[name] = reason
            continue

        eligible.append(name)
        # Rank on net rounded to 9 places so float noise does not break ties.
        sort_key = (-round(value, 9), route["cost"], name)
        candidates.append((sort_key, name))

    chosen = min(candidates)[1] if candidates else None

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
