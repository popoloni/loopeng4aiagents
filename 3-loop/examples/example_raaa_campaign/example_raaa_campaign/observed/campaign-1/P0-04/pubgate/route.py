"""M1: eligibility before expected value."""

from numbers import Real

_NET_KEYS = ("p_good", "p_harm", "cost")


def _is_number(x):
    return isinstance(x, Real) and not isinstance(x, complex)


def _net_value(route, good_value, loss):
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is at most ``ceiling``. Routes that
    cannot be valued (missing or non-numeric inputs) are never chosen. This
    function does not mutate its arguments and never raises for bad route data.
    """
    result = {"chosen": None, "net": {}, "eligible": [], "ineligible": {}}
    if not isinstance(routes, (list, tuple)):
        return result

    candidates = []  # (net, cost, name) for eligible routes
    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        valued = all(k in route for k in _NET_KEYS) and all(
            _is_number(route[k]) for k in _NET_KEYS
        )
        net = None
        if valued:
            net = _net_value(route, good_value, loss)
            result["net"][name] = round(net, 2)

        if "bound" not in route:
            reason = "missing bound"
        elif not _is_number(route["bound"]):
            reason = "bound is not a number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        elif not valued:
            missing = [k for k in _NET_KEYS if k not in route or not _is_number(route[k])]
            reason = "cannot value route: invalid or missing " + ", ".join(missing)
        else:
            reason = None

        if reason is not None:
            result["ineligible"][name] = reason
        else:
            result["eligible"].append(name)
            candidates.append((round(net, 9), route["cost"], name))

    if candidates:
        # highest net first, then lowest cost, then alphabetical name
        best = min(candidates, key=lambda c: (-c[0], c[1], c[2]))
        result["chosen"] = best[2]
    return result
