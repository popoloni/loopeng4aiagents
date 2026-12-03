"""M1: eligibility before expected value."""

import math

_ECON_KEYS = ("p_good", "p_harm", "cost")


def _is_number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value (see SPEC.md, M1)."""
    net = {}
    eligible = []
    ineligible = {}
    scored = []  # (name, exact_net, cost) for eligible routes with full economics

    if not isinstance(routes, (list, tuple)):
        routes = []

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        has_econ = all(_is_number(route.get(k)) for k in _ECON_KEYS)
        exact = None
        if has_econ:
            exact = good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]
            net[name] = round(exact, 2)

        reason = None
        if "bound" not in route:
            reason = "no bound: route has no bound key"
        elif not _is_number(route["bound"]):
            reason = "bound is not a finite number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        elif not has_econ:
            reason = "missing or non-numeric p_good, p_harm or cost"

        if reason is not None:
            ineligible[name] = reason
        else:
            eligible.append(name)
            scored.append((name, exact, route["cost"]))

    chosen = None
    if scored:
        # highest net first, then lowest cost, then alphabetical name
        chosen = min(scored, key=lambda t: (-t[1], t[2], t[0]))[0]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
