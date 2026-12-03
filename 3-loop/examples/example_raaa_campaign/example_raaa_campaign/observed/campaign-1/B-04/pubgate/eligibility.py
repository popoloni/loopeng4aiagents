"""M1 - Eligibility before expected value.

Routes are screened for eligibility (``bound <= ceiling``) before their net
value is compared. Only eligible routes can be chosen.
"""

from numbers import Real


def _is_number(value):
    """True for real numbers, excluding bool and NaN."""
    if isinstance(value, bool) or not isinstance(value, Real):
        return False
    try:
        return value == value  # rejects NaN
    except Exception:  # pragma: no cover - defensive
        return False


def _net(route, good_value, loss):
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is less than or equal to ``ceiling``.
    Among eligible routes the highest net value wins; ties go to the lower
    ``cost``, then to the alphabetically smaller name. Returns a dict with
    ``chosen``, ``net``, ``eligible`` and ``ineligible``. Never mutates its
    arguments and does not raise for malformed routes.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (net, cost, name) for eligible routes with a net value

    for index, route in enumerate(routes):
        if not isinstance(route, dict):
            ineligible[f"<route {index}>"] = "route is not a dict"
            continue

        name = route.get("name")
        key = name if isinstance(name, str) else f"<route {index}>"

        # Net value, when the route carries every input it needs.
        has_inputs = all(k in route for k in ("p_good", "p_harm", "cost"))
        inputs_ok = has_inputs and all(
            _is_number(route[k]) for k in ("p_good", "p_harm", "cost")
        )
        route_net = None
        if inputs_ok:
            route_net = _net(route, good_value, loss)
            net[key] = round(route_net, 2)

        # Eligibility: bound must be present and within the ceiling.
        if "bound" not in route:
            ineligible[key] = "missing key 'bound'; route is not eligible"
            continue
        bound = route["bound"]
        if not _is_number(bound):
            ineligible[key] = "bound is not a number"
            continue
        if not bound <= ceiling:
            ineligible[key] = f"bound {bound} exceeds ceiling {ceiling}"
            continue

        if not isinstance(name, str):
            ineligible[key] = "name is not a string"
            continue
        if not inputs_ok:
            ineligible[key] = "p_good, p_harm and cost must all be numbers"
            continue

        eligible.append(name)
        candidates.append((route_net, route["cost"], name))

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
