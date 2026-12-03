"""M1: eligibility before expected value.

A route is eligible when its ``bound`` is less than or equal to ``ceiling``.
Among eligible routes the one with the highest net value is chosen.
"""

import math


def _is_number(value):
    """True for int/float values, excluding bool and non-finite floats."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return not (isinstance(value, float) and not math.isfinite(value))


def _net(route, good_value, loss):
    """Return the unrounded net value, or None when inputs are missing or non-numeric."""
    for key in ("p_good", "p_harm", "cost"):
        if key not in route or not _is_number(route[key]):
            return None
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    Returns a dict with keys ``chosen``, ``net``, ``eligible`` and ``ineligible``.
    Never mutates its arguments and never raises for malformed route entries.
    """
    net_out = {}
    eligible_names = []
    ineligible = {}
    # (-net, cost, name) for each eligible route with a computable net value
    candidates = []

    if not isinstance(routes, (list, tuple)):
        routes = []

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        net = _net(route, good_value, loss)
        if net is not None:
            net_out[name] = round(net, 2)

        if "bound" not in route:
            ineligible[name] = "missing bound: a route without a bound is ineligible"
            continue

        bound = route["bound"]
        if not _is_number(bound):
            ineligible[name] = f"bound {bound!r} is not a finite number"
            continue
        if not _is_number(ceiling) or bound > ceiling:
            ineligible[name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue

        if net is None:
            ineligible[name] = "missing or non-numeric p_good, p_harm or cost; net value cannot be computed"
            continue

        eligible_names.append(name)
        candidates.append((-net, route["cost"], name))

    chosen = min(candidates)[2] if candidates else None

    return {
        "chosen": chosen,
        "net": net_out,
        "eligible": eligible_names,
        "ineligible": ineligible,
    }
