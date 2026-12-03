"""M1 - eligibility before expected value.

A route is a dict with ``name``, ``p_good``, ``p_harm``, ``bound`` and ``cost``.
Eligibility is decided first (``bound <= ceiling``); only eligible routes are
ranked by net value. No input dict is mutated.
"""

import math

_VALUE_KEYS = ("p_good", "p_harm", "cost")


def _is_number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and not (
        isinstance(x, float) and math.isnan(x)
    )


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the best eligible route.

    Returns a dict with ``chosen``, ``net``, ``eligible`` and ``ineligible``.
    Never raises for a malformed route; the problem is reported as an
    ineligibility reason instead.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible = []          # names, input order
    ineligible = {}        # name -> reason
    ranked = []           # (net, cost, name) for eligible, valued routes

    for route in routes:
        if not isinstance(route, dict):
            ineligible[repr(route)] = "route is not a dict"
            continue
        name = route.get("name")
        key = name if isinstance(name, str) else repr(name)

        # Net value, where the route carries all the inputs needed for it.
        value = None
        if all(k in route for k in _VALUE_KEYS):
            try:
                if all(_is_number(route[k]) for k in _VALUE_KEYS):
                    value = (
                        good_value * route["p_good"]
                        - route["cost"]
                        - loss * route["p_harm"]
                    )
            except Exception:  # defensive: arithmetic on odd inputs
                value = None
        if value is not None:
            net[key] = round(value, 2)

        # Eligibility by bound.
        if "bound" not in route:
            ineligible[key] = "no 'bound' key; bound is required to be eligible"
            continue
        bound = route["bound"]
        if not _is_number(bound):
            ineligible[key] = f"bound {bound!r} is not a number"
            continue
        if bound > ceiling:
            ineligible[key] = f"bound {bound} exceeds ceiling {ceiling}"
            continue

        if value is None:
            ineligible[key] = "missing or non-numeric p_good, p_harm or cost; cannot value route"
            continue
        eligible.append(key)
        ranked.append((round(value, 9), route["cost"], key))

    chosen = None
    if ranked:
        # Highest net first; then lower cost; then alphabetical name.
        best = min(ranked, key=lambda t: (-t[0], t[1], t[2]))
        chosen = best[2]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }
