"""M1 - eligibility before expected value."""

import math


def _is_num(x):
    """True for int/float that are finite; bool is not a number here."""
    if isinstance(x, bool):
        return False
    if isinstance(x, int):
        return True
    if isinstance(x, float):
        return math.isfinite(x)
    return False


def _net_value(route, good_value, loss):
    """Net value rounded to 2 decimals, or None when inputs are missing or non-numeric."""
    p_good = route.get("p_good")
    p_harm = route.get("p_harm")
    cost = route.get("cost")
    if not (_is_num(p_good) and _is_num(p_harm) and _is_num(cost)):
        return None
    try:
        value = float(good_value * p_good - cost - loss * p_harm)
    except (OverflowError, ValueError, TypeError, ZeroDivisionError):
        return None
    if not math.isfinite(value):
        return None
    return round(value, 2)


def _ineligible_reason(route, ceiling, net):
    """Return why a route is ineligible, or None when it is eligible."""
    if "bound" not in route:
        return "route has no bound, so its harm probability is unknown"
    bound = route["bound"]
    if not _is_num(bound):
        return "bound is not a finite number"
    if not bound <= ceiling:
        return f"bound {bound} exceeds ceiling {ceiling}"
    if net is None:
        return "p_good, p_harm and cost must all be finite numbers to compute net value"
    return None


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    Ties go to the lower cost, then to the alphabetically earlier name.
    Never mutates its arguments.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    ranked = []  # (-net, cost, name) for eligible routes

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue  # a route without a str name cannot be reported or chosen

        value = _net_value(route, good_value, loss)
        if value is not None:
            net[name] = value

        reason = _ineligible_reason(route, ceiling, value)
        if reason is None:
            eligible.append(name)
            ranked.append((-value, route["cost"], name))
        else:
            ineligible[name] = reason

    chosen = min(ranked)[2] if ranked else None
    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
