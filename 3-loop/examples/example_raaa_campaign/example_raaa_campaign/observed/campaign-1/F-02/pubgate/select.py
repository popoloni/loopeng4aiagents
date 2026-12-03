"""Route selection: eligibility by conservative bound first, then expected value.

Spec reference: SPEC.md, M1 (AC-1.1 to AC-1.4).
"""

import math


def _is_number(x):
    """True for int/float values that are not bool and not NaN."""
    if isinstance(x, bool) or not isinstance(x, (int, float)):
        return False
    return not (isinstance(x, float) and math.isnan(x))


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is a number less than or equal to
    ``ceiling``. The net value of a route is
    ``good_value * p_good - cost - loss * p_harm``.

    Returns a dict with keys ``chosen``, ``net``, ``eligible`` and
    ``ineligible``. Never raises for malformed route entries; it does not
    mutate its arguments.
    """
    if not isinstance(routes, (list, tuple)):
        routes = []

    net = {}
    eligible_names = []
    ineligible = {}
    # Candidates for choice: (sort_key, name) for eligible routes with a net value.
    candidates = []

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        # Route value, when all inputs are available.
        has_value = all(_is_number(route.get(k)) for k in ("p_good", "p_harm", "cost"))
        if has_value:
            value = (
                good_value * route["p_good"]
                - route["cost"]
                - loss * route["p_harm"]
            )
            net[name] = round(value, 2)

        # Eligibility (AC-1.1, AC-1.4).
        if "bound" not in route:
            ineligible[name] = "missing bound: route has no bound, so it is ineligible"
            continue
        bound = route["bound"]
        if not _is_number(bound):
            ineligible[name] = f"bound is not a number: {bound!r}"
            continue
        if bound > ceiling:
            ineligible[name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue

        eligible_names.append(name)
        if has_value:
            # Highest net first, then lower cost, then alphabetical name (AC-1.2).
            candidates.append(((-value, route["cost"], name), name))

    chosen = None
    if candidates:
        candidates.sort(key=lambda item: item[0])
        chosen = candidates[0][1]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible_names,
        "ineligible": ineligible,
    }
