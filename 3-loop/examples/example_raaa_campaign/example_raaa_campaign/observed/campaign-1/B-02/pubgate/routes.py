"""M1 — eligibility before expected value."""

_VALUE_KEYS = ("p_good", "p_harm", "cost")


def _net(route, good_value, loss):
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is less than or equal to ``ceiling``.
    Routes without a usable ``bound`` are ineligible, as are routes missing one of
    the values needed to compute their net value. The input is never mutated.
    """
    chosen = None
    net = {}
    eligible = []
    ineligible = {}
    scored = []  # (net, cost, name) for eligible routes

    for index, route in enumerate(routes or []):
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            name = f"route[{index}]"

        has_values = all(k in route for k in _VALUE_KEYS)
        values_numeric = has_values and all(
            isinstance(route[k], (int, float)) and not isinstance(route[k], bool)
            for k in _VALUE_KEYS
        )
        if has_values and values_numeric:
            value = _net(route, good_value, loss)
            net[name] = round(value, 2)

        if "bound" not in route:
            ineligible[name] = "no bound given; bound is required to judge eligibility"
            continue
        bound = route["bound"]
        if not isinstance(bound, (int, float)) or isinstance(bound, bool) or bound != bound:
            ineligible[name] = f"bound {bound!r} is not a number"
            continue
        if bound > ceiling:
            ineligible[name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue
        if not has_values:
            missing = [k for k in _VALUE_KEYS if k not in route]
            ineligible[name] = "missing " + ", ".join(missing) + "; cannot compute net value"
            continue
        if not values_numeric:
            ineligible[name] = "p_good, p_harm and cost must be numbers"
            continue

        eligible.append(name)
        scored.append((value, route["cost"], name))

    if scored:
        # highest net first; ties go to lower cost, then alphabetical name
        best = min(scored, key=lambda t: (-t[0], t[1], t[2]))
        chosen = best[2]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
