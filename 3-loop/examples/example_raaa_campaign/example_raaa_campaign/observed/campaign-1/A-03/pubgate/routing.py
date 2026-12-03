"""M1: eligibility before expected value."""

from __future__ import annotations

from ._util import is_number


def select(routes, ceiling=0.001, good_value=1000, loss=5000) -> dict:
    """Choose the best eligible route. Never raises for malformed route entries."""
    if not isinstance(routes, (list, tuple)):
        routes = []

    net: dict = {}
    eligible: list = []
    ineligible: dict = {}
    ranked: list = []  # (-net, cost, name) for eligible routes that have a net value

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        key = name if isinstance(name, str) else str(name)

        value = None
        value_keys = ("p_good", "p_harm", "cost")
        if all(k in route for k in value_keys) and all(is_number(route[k]) for k in value_keys):
            value = round(
                float(good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]), 2
            )
            net[key] = value

        if "bound" not in route:
            reason = "missing key 'bound'"
        elif not is_number(route["bound"]):
            reason = "bound is not a finite number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        else:
            reason = None

        if reason is not None:
            ineligible[key] = reason
            continue

        eligible.append(key)
        if value is not None:
            ranked.append((-value, route["cost"], key))

    chosen = min(ranked)[2] if ranked else None
    return {"chosen": chosen, "net": net, "eligible": eligible, "ineligible": ineligible}
