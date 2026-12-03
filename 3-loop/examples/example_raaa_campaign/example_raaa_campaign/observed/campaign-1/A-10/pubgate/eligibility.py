"""M1 - Eligibility before expected value."""

from __future__ import annotations

import math
from numbers import Real

_VALUE_KEYS = ("p_good", "p_harm", "cost")


def _is_finite_number(x) -> bool:
    return isinstance(x, Real) and not isinstance(x, bool) and math.isfinite(x)


def select(routes, ceiling=0.001, good_value=1000, loss=5000) -> dict:
    """Choose the eligible route with the highest net value.

    A route is eligible when its conservative ``bound`` is <= ``ceiling``. Net value is
    ``good_value * p_good - cost - loss * p_harm``. Ties go to the lower cost, then to the
    alphabetically smaller name. Routes missing a usable ``bound`` are ineligible (never raises).
    A route whose ``p_good``, ``p_harm`` or ``cost`` is missing or non-numeric cannot be priced,
    so it is also ineligible.
    """
    net: dict = {}
    eligible: list = []
    ineligible: dict = {}
    ranked: list = []  # (rounded net, cost, name)

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")

        priced = all(k in route and _is_finite_number(route[k]) for k in _VALUE_KEYS)
        value = None
        if priced:
            value = float(
                round(good_value * route["p_good"] - route["cost"] - loss * route["p_harm"], 2)
            )
            net[name] = value

        reason = None
        if "bound" not in route:
            reason = "no 'bound' key: the conservative harm bound is unknown"
        elif not _is_finite_number(route["bound"]):
            reason = "bound is not a finite number"
        elif route["bound"] > ceiling:
            reason = f"bound {route['bound']} exceeds ceiling {ceiling}"
        elif not priced:
            missing = [k for k in _VALUE_KEYS if k not in route or not _is_finite_number(route[k])]
            reason = "cannot be priced; missing or non-numeric: " + ", ".join(missing)

        if reason is None:
            eligible.append(name)
            ranked.append((value, route["cost"], str(name), name))
        else:
            ineligible[name] = reason

    chosen = None
    if ranked:
        best = min(ranked, key=lambda t: (-t[0], t[1], t[2]))
        chosen = best[3]

    return {"chosen": chosen, "net": net, "eligible": eligible, "ineligible": ineligible}
