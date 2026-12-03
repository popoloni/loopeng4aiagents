"""Route selection: eligibility first, then expected net value (SPEC M1)."""

import math


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_finite_number(value):
    return _is_number(value) and math.isfinite(value)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is less than or equal to ``ceiling``.
    Ineligible routes are never chosen. Ties on net value (rounded to 2
    decimals) go to the lower ``cost``, then to the alphabetically smaller name.
    This function never raises for malformed route entries and does not mutate
    its arguments.
    """
    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (name, rounded_net, cost, input_index) for eligible routes

    if not isinstance(routes, (list, tuple)):
        routes = []

    for index, route in enumerate(routes):
        if not isinstance(route, dict):
            continue
        name = route.get("name")

        # Net value, computed only when every input is present and numeric.
        value = None
        if all(_is_number(route.get(k)) for k in ("p_good", "p_harm", "cost")):
            raw = good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]
            if _is_finite_number(raw):
                value = round(raw, 2)
        if value is not None:
            net[name] = value

        # Eligibility.
        if "bound" not in route:
            reason = "missing bound: no conservative harm bound was given"
        elif not _is_finite_number(route["bound"]):
            reason = "bound is not a finite number"
        elif route["bound"] > ceiling:
            reason = "bound %r exceeds ceiling %r" % (route["bound"], ceiling)
        else:
            reason = None

        if reason is None and value is None:
            reason = "missing or non-numeric p_good, p_harm or cost: net value unknown"

        if reason is not None:
            ineligible[name] = reason
            continue

        eligible.append(name)
        candidates.append((name, value, route["cost"], index))

    chosen = None
    if candidates:
        best = min(candidates, key=lambda c: (-c[1], c[2], str(c[0]), c[3]))
        chosen = best[0]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
