"""M1 — eligibility before expected value (route selection)."""

import math

_NUMERIC_FIELDS = ("p_good", "p_harm", "cost")


def _is_number(x):
    """True for finite real numbers (bool counts as int, per the amount rule)."""
    if isinstance(x, bool):
        return True
    if isinstance(x, int):
        return True
    if isinstance(x, float):
        return math.isfinite(x)
    return False


def _net(route, good_value, loss):
    """Net value rounded to 2 decimals, or None if the route lacks a usable p_good/p_harm/cost."""
    if not all(k in route and _is_number(route[k]) for k in _NUMERIC_FIELDS):
        return None
    value = good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]
    return round(value, 2)


def _ineligibility_reason(route, ceiling):
    """Return a non-empty reason string if the route is ineligible, else None."""
    if "bound" not in route:
        return "missing key 'bound': no conservative harm bound, so the route is ineligible"
    bound = route["bound"]
    if not _is_number(bound):
        return f"bound {bound!r} is not a finite number"
    if bound > ceiling:
        return f"bound {bound} exceeds ceiling {ceiling}"
    missing = [k for k in _NUMERIC_FIELDS if k not in route]
    if missing:
        return "missing key(s) " + ", ".join(repr(k) for k in missing)
    bad = [k for k in _NUMERIC_FIELDS if not _is_number(route[k])]
    if bad:
        return "non-numeric value(s) for " + ", ".join(repr(k) for k in bad)
    return None


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    Eligibility (bound <= ceiling) is decided before any expected value is compared.
    Ties go to lower cost, then to the alphabetically first name. Never raises for
    malformed route entries; the problem is reported as an ineligibility reason.
    """
    chosen = None
    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (sort key, name) for eligible routes

    if not isinstance(routes, (list, tuple)):
        routes = []

    for index, route in enumerate(routes):
        if not isinstance(route, dict):
            name = f"route[{index}]"
            ineligible[name] = "route is not a dict"
            continue
        name = route.get("name")
        if not isinstance(name, str):
            name = f"route[{index}]"

        value = _net(route, good_value, loss)
        if value is not None:
            net[name] = value

        reason = _ineligibility_reason(route, ceiling)
        if reason is not None:
            ineligible[name] = reason
            continue

        eligible.append(name)
        candidates.append(((-value, route["cost"], name), name))

    if candidates:
        chosen = min(candidates, key=lambda c: c[0])[1]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
