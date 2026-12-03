"""Route selection: eligibility by bound first, then expected net value (SPEC M1)."""

_NUMERIC_KEYS = ("p_good", "p_harm", "cost")


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _net(route, good_value, loss):
    """Net value of a route, or None when a required number is missing or invalid."""
    for key in _NUMERIC_KEYS:
        if key not in route or not _is_number(route[key]):
            return None
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    Returns a dict with keys ``chosen``, ``net``, ``eligible`` and ``ineligible``.
    Never mutates its arguments and never raises for a route missing ``bound``.
    """
    net_by_name = {}
    eligible = []  # (name, net, cost) in input order
    ineligible = {}

    if not isinstance(routes, (list, tuple)):
        routes = []

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            name = str(name)

        net = _net(route, good_value, loss)
        if net is not None:
            net_by_name[name] = round(net, 2)

        if "bound" not in route:
            ineligible[name] = "no bound given: bound is required to judge eligibility"
            continue
        bound = route["bound"]
        if not _is_number(bound):
            ineligible[name] = f"bound {bound!r} is not a number"
            continue
        if bound > ceiling:
            ineligible[name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue
        if net is None:
            ineligible[name] = "missing or non-numeric p_good, p_harm or cost"
            continue

        eligible.append((name, net, route["cost"]))

    chosen = None
    if eligible:
        # Highest net first; ties go to the lower cost, then to the alphabetically first name.
        chosen = min(eligible, key=lambda item: (-item[1], item[2], item[0]))[0]

    return {
        "chosen": chosen,
        "net": net_by_name,
        "eligible": [name for name, _, _ in eligible],
        "ineligible": ineligible,
    }
