"""Route selection: eligibility first, expected value second (SPEC M1)."""


def _is_number(value):
    """True for int or float values; bool is not treated as a number."""
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _net(route, good_value, loss):
    """Net value of a route: good_value * p_good - cost - loss * p_harm."""
    return good_value * route["p_good"] - route["cost"] - loss * route["p_harm"]


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    A route is eligible when its ``bound`` is numeric and less than or equal to ``ceiling``.
    Ineligible routes are never chosen. Ties on net value go to the lower ``cost``, then to the
    alphabetically smaller name. Never raises for malformed route entries; the input is not mutated.
    """
    net_out = {}
    eligible_names = []
    ineligible = {}
    candidates = []  # (name, net_rounded, cost) for eligible routes with a computable net

    if not isinstance(routes, (list, tuple)):
        routes = []

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")

        # Net value is reported for every route that has all of p_good, p_harm and cost.
        has_net_inputs = all(k in route for k in ("p_good", "p_harm", "cost"))
        net_ok = (
            has_net_inputs
            and _is_number(route["p_good"])
            and _is_number(route["p_harm"])
            and _is_number(route["cost"])
        )
        net_value = None
        if net_ok:
            net_value = round(_net(route, good_value, loss), 2)
            net_out[name] = net_value

        # Eligibility (AC-1.1, AC-1.4).
        if "bound" not in route:
            ineligible[name] = "no bound key: a route without bound is ineligible"
            continue
        bound = route["bound"]
        if not _is_number(bound):
            ineligible[name] = "bound is not a number"
            continue
        if not bound <= ceiling:
            ineligible[name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue

        # Eligible on bound; a net value is still required to compare it.
        if not net_ok:
            if not has_net_inputs:
                missing = [k for k in ("p_good", "p_harm", "cost") if k not in route]
                ineligible[name] = "missing " + ", ".join(missing)
            else:
                ineligible[name] = "p_good, p_harm and cost must be numbers"
            continue

        eligible_names.append(name)
        candidates.append((name, net_value, route["cost"]))

    chosen = None
    if candidates:
        best = min(candidates, key=lambda c: (-c[1], c[2], str(c[0])))
        chosen = best[0]

    return {
        "chosen": chosen,
        "net": net_out,
        "eligible": eligible_names,
        "ineligible": ineligible,
    }


__all__ = ["select"]
