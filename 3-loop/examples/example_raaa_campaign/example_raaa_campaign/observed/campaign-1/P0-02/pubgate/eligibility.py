"""M1 - eligibility before expected value.

select(routes, ceiling, good_value, loss) picks the eligible route with the
highest net value. Eligibility (bound <= ceiling) is decided first; net value
is only compared among eligible routes.
"""

import math

_NUMERIC_KEYS = ("p_good", "p_harm", "cost")


def _is_number(x):
    """True for finite int/float values (bool counts as int, per Python)."""
    if not isinstance(x, (int, float)):
        return False
    if isinstance(x, float) and not math.isfinite(x):
        return False
    return True


def _net(route, good_value, loss):
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the best eligible route; see SPEC.md M1."""
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible_names = []    # names of eligible routes, in input order
    eligible = []          # (name, rounded net, cost) for eligible routes
    ineligible = {}

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")

        # Net value, for every route that has all of p_good, p_harm and cost.
        has_all = all(k in route for k in _NUMERIC_KEYS)
        values_ok = has_all and all(_is_number(route[k]) for k in _NUMERIC_KEYS)
        route_net = None
        if values_ok:
            try:
                route_net = round(_net(route, good_value, loss), 2)
            except (TypeError, ValueError, OverflowError, ArithmeticError):
                route_net = None
            if route_net is not None and not math.isfinite(route_net):
                route_net = None
        if has_all and route_net is not None:
            net[name] = route_net

        # Eligibility: bound must exist and be a number <= ceiling.
        if "bound" not in route:
            ineligible[name] = "missing key 'bound'; without a bound the route is not eligible"
            continue
        bound = route["bound"]
        if not _is_number(bound):
            ineligible[name] = "bound is not a finite number"
            continue
        if bound > ceiling:
            ineligible[name] = "bound %s exceeds ceiling %s" % (bound, ceiling)
            continue

        # Eligible on bound; it still needs a usable net value to be compared.
        if route_net is None:
            missing = [k for k in _NUMERIC_KEYS if k not in route or not _is_number(route[k])]
            ineligible[name] = "cannot compute net value; missing or invalid: " + ", ".join(missing)
            continue

        eligible_names.append(name)
        eligible.append((name, route_net, route["cost"]))

    chosen = None
    if eligible:
        # Highest net first; then lower cost; then alphabetical name.
        best = min(eligible, key=lambda t: (-t[1], t[2], str(t[0])))
        chosen = best[0]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible_names,
        "ineligible": ineligible,
    }
