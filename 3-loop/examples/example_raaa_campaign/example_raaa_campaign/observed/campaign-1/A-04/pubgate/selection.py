"""M1 - Eligibility before expected value."""

import math

_VALUE_FIELDS = ("p_good", "p_harm", "cost")


def _is_number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _is_finite_number(x):
    return _is_number(x) and math.isfinite(x)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is less than or equal to ``ceiling``.
    Ties on net value go to the lower ``cost``, then to the alphabetically
    earlier name. Arguments are never mutated.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []
    ineligible = {}
    ranked = []  # (sort key, name) for eligible routes

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")

        # Net value is reported for every route that has the three value fields.
        values_ok = all(_is_number(route.get(k)) for k in _VALUE_FIELDS)
        value = None
        if values_ok:
            value = round(
                float(good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]),
                2,
            )
            net[name] = value

        # Eligibility is decided by the conservative bound.
        reason = None
        if "bound" not in route:
            reason = "no bound key: a route without a conservative bound is ineligible"
        elif not _is_finite_number(route["bound"]):
            reason = "bound is not a finite number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        elif not values_ok:
            missing = [k for k in _VALUE_FIELDS if not _is_number(route.get(k))]
            reason = "missing or non-numeric value fields: " + ", ".join(missing)

        if reason is not None:
            ineligible[name] = reason
            continue

        eligible.append(name)
        ranked.append(((-value, route["cost"], str(name)), name))

    chosen = min(ranked)[1] if ranked else None
    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
