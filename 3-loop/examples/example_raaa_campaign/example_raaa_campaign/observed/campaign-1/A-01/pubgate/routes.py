"""M1: eligibility before expected value."""

import math


def _is_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is <= ``ceiling``. Ties on net value go to
    the lower ``cost``, then to the alphabetically smaller name. Arguments are not mutated.
    """
    eligible = []
    ineligible = {}
    net = {}
    raw = {}
    candidates = []

    items = routes if isinstance(routes, list) else []
    for route in items:
        if not isinstance(route, dict):
            continue
        name = route.get("name")

        # Net value, when all of its inputs are present and usable.
        if all(_is_num(route.get(k)) for k in ("p_good", "p_harm", "cost")):
            value = good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]
            if math.isfinite(value):
                net[name] = float(round(value, 2))
                raw[name] = value

        # Eligibility, decided by the conservative bound alone.
        if "bound" not in route:
            ineligible[name] = (
                "no bound key: the conservative harm bound is unknown, "
                "so the route cannot be shown to be within the ceiling"
            )
            continue
        bound = route["bound"]
        if not _is_num(bound):
            ineligible[name] = f"bound {bound!r} is not a finite number"
            continue
        if bound > ceiling:
            ineligible[name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue

        eligible.append(name)
        if name in raw:
            candidates.append((name, raw[name], route["cost"]))

    chosen = None
    if candidates:
        best = min(candidates, key=lambda c: (-c[1], c[2], str(c[0])))
        chosen = best[0]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
