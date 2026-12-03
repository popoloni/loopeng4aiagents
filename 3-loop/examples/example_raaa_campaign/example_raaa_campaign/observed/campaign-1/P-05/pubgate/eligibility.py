"""M1: eligibility before expected value."""

_NUMBER_TYPES = (int, float)


def _is_number(value):
    return isinstance(value, _NUMBER_TYPES) and not isinstance(value, bool)


def _net_value(route, good_value, loss):
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is a number <= ``ceiling``.
    Ties on net value go to the lower ``cost``, then to the alphabetically
    smaller name. Never mutates its arguments and never raises for a
    malformed route; such routes are reported as ineligible.
    """
    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (net, cost, name) for eligible routes

    if not isinstance(routes, (list, tuple)):
        routes = []

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        has_inputs = all(k in route for k in ("p_good", "p_harm", "cost"))
        inputs_numeric = has_inputs and all(
            _is_number(route[k]) for k in ("p_good", "p_harm", "cost")
        )

        value = None
        if inputs_numeric:
            value = _net_value(route, good_value, loss)
            net[name] = round(value, 2)

        if "bound" not in route:
            reason = "no bound given; bound is required to judge eligibility"
        elif not _is_number(route["bound"]):
            reason = "bound is not a number"
        elif not route["bound"] <= ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        elif not inputs_numeric:
            reason = "missing or non-numeric p_good, p_harm or cost"
        else:
            reason = None

        if reason is None:
            eligible.append(name)
            candidates.append((value, route["cost"], name))
        else:
            ineligible[name] = reason

    chosen = None
    if candidates:
        # Highest net first, then lowest cost, then alphabetical name.
        best = min(candidates, key=lambda c: (-c[0], c[1], c[2]))
        chosen = best[2]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
