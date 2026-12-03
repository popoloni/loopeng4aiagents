"""Route selection: eligibility first, then expected value (M1)."""

import math

_VALUE_KEYS = ("p_good", "p_harm", "cost")


def _is_number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def _net(route, good_value, loss):
    """Net value rounded to 2 decimals, or None when a value field is missing or not numeric."""
    if not all(k in route for k in _VALUE_KEYS):
        return None
    if not all(_is_number(route[k]) for k in _VALUE_KEYS):
        return None
    value = good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]
    return round(value, 2)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the best eligible route.

    A route is eligible when its ``bound`` is a finite number <= ``ceiling``. Among
    eligible routes the highest net value wins; ties go to the lower ``cost``, then to
    the alphabetically smaller name. Never mutates its arguments and never raises for
    a route missing ``bound``.
    """
    result = {"chosen": None, "net": {}, "eligible": [], "ineligible": {}}
    if not isinstance(routes, (list, tuple)):
        return result

    ranked = []  # (-net, cost, name_key, name) for eligible routes
    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        net = _net(route, good_value, loss)
        if name is not None and net is not None:
            result["net"][name] = net

        reason = None
        if "bound" not in route:
            reason = "missing key 'bound'; a route without a conservative bound is ineligible"
        elif not _is_number(route["bound"]):
            reason = f"bound {route['bound']!r} is not a finite number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        elif net is None:
            reason = "missing or non-numeric p_good, p_harm or cost; net value cannot be computed"

        if reason is not None:
            result["ineligible"][name] = reason
            continue

        result["eligible"].append(name)
        ranked.append((-net, route["cost"], str(name), name))

    if ranked:
        ranked.sort(key=lambda t: (t[0], t[1], t[2]))
        result["chosen"] = ranked[0][3]
    return result
