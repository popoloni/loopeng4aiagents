"""M1: eligibility before expected value.

Routes are dicts with ``name``, ``p_good``, ``p_harm``, ``bound`` and ``cost``.
A route is eligible when its ``bound`` is <= ``ceiling``; only eligible routes
can be chosen. Net value is ``good_value * p_good - cost - loss * p_harm``.
The input routes are never mutated.
"""

import math

_NET_KEYS = ("p_good", "p_harm", "cost")


def _is_number(value):
    """True for int/float values that are not bool and not NaN."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return not (isinstance(value, float) and math.isnan(value))


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the best eligible route by net value.

    Returns a dict with keys ``chosen`` (name or None), ``net`` (name -> net
    value rounded to 2 decimals), ``eligible`` (eligible names in input order)
    and ``ineligible`` (name -> non-empty reason string).
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (sort_key, name) for eligible routes that have a net value

    for index, route in enumerate(routes):
        if isinstance(route, dict) and isinstance(route.get("name"), str):
            name = route["name"]
        else:
            name = f"route[{index}]"

        if not isinstance(route, dict):
            ineligible[name] = "route is not a dict"
            continue

        values_ok = all(key in route and _is_number(route[key]) for key in _NET_KEYS)
        value = None
        if values_ok:
            value = good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]
            net[name] = round(value, 2)

        # AC-1.1 / AC-1.4: eligibility depends on bound alone.
        if "bound" not in route:
            ineligible[name] = "missing bound: route has no bound, so it is ineligible"
            continue

        bound = route["bound"]
        if not _is_number(bound):
            ineligible[name] = "bound is not a number"
            continue

        if bound > ceiling:
            ineligible[name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue

        if not values_ok:
            # Bound passes, but a route without a usable net value cannot be chosen.
            ineligible[name] = (
                "missing or non-numeric p_good, p_harm or cost: cannot compute net value"
            )
            continue

        eligible.append(name)
        candidates.append((round(value, 6), -route["cost"], name))

    # Highest net first; ties go to lower cost, then alphabetical name.
    chosen = None
    if candidates:
        candidates.sort(key=lambda c: (-c[0], -c[1], c[2]))
        chosen = candidates[0][2]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
