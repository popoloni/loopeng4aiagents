"""M1 - Eligibility before expected value."""

import math

_REQUIRED_VALUE_KEYS = ("p_good", "p_harm", "cost")


def _is_number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _net(route, good_value, loss):
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def _ineligibility_reason(route, ceiling):
    """Return a non-empty reason string if the route is ineligible, else None."""
    if "bound" not in route:
        return "missing bound: the route has no conservative harm bound"
    bound = route["bound"]
    if not _is_number(bound) or math.isnan(bound):
        return "bound is not a number"
    for key in _REQUIRED_VALUE_KEYS:
        if key not in route:
            return f"missing {key}: no expected value can be computed"
        if not _is_number(route[key]):
            return f"{key} is not a number"
    if bound <= ceiling:
        return None
    return f"bound {bound} exceeds ceiling {ceiling}"


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is less than or equal to ``ceiling``.
    Net value is ``good_value * p_good - cost - loss * p_harm``. Ties go to the
    lower cost, then to the alphabetically earlier name. Never raises for
    routes with missing or malformed fields.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (net_value, cost, name) for eligible routes

    for route in routes:
        if not isinstance(route, dict) or "name" not in route:
            continue
        name = route["name"]

        value = None
        if all(k in route and _is_number(route[k]) for k in _REQUIRED_VALUE_KEYS):
            value = _net(route, good_value, loss)
            net[name] = round(value, 2)

        reason = _ineligibility_reason(route, ceiling)
        if reason is not None:
            ineligible[name] = reason
        else:
            eligible.append(name)
            candidates.append((value, route["cost"], name))

    chosen = None
    if candidates:
        # Highest net first; then lowest cost; then alphabetical name.
        best = min(candidates, key=lambda c: (-c[0], c[1], str(c[2])))
        chosen = best[2]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
