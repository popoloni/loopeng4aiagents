"""M1: eligibility before expected value."""

import math


def _is_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is a number <= ``ceiling``. Net value is
    ``good_value * p_good - cost - loss * p_harm``. Ties go to lower cost, then to
    the alphabetically smaller name. Routes without a ``name`` string are skipped.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    raw_value = {}  # name -> unrounded net, used for ranking only
    candidates = []  # (-raw net, cost, name) for eligible routes that can be scored

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        p_good = route.get("p_good")
        p_harm = route.get("p_harm")
        cost = route.get("cost")
        scored = _is_num(p_good) and _is_num(p_harm) and _is_num(cost)
        if scored:
            value = good_value * p_good - cost - loss * p_harm
            raw_value[name] = value
            net[name] = round(value, 2)

        if "bound" not in route:
            reason = "no bound given"
        elif not _is_num(route["bound"]):
            reason = "bound is not a finite number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        else:
            reason = None

        if reason is None:
            eligible.append(name)
            if scored:
                candidates.append((-raw_value[name], cost, name))
        else:
            ineligible[name] = reason

    chosen = min(candidates)[2] if candidates else None
    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
