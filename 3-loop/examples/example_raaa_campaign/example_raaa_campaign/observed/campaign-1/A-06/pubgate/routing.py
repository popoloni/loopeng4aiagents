"""M1: eligibility before expected value."""


def _is_num(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return value == value  # rejects NaN


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose the eligible route with the highest net value.

    Eligibility is decided by ``bound`` alone (``bound <= ceiling``). A route
    without a usable p_good/p_harm/cost has no net value, so it is listed as
    eligible when its bound qualifies but cannot be chosen.
    """
    net = {}
    eligible = []
    ineligible = {}
    scored = []  # (net, cost, name) for eligible routes that have a net value

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        has_net = all(key in route and _is_num(route[key])
                      for key in ("p_good", "p_harm", "cost"))
        if has_net:
            value = float(round(good_value * route["p_good"] - route["cost"]
                                - loss * route["p_harm"], 2))
            net[name] = value

        if "bound" not in route:
            ineligible[name] = "missing key 'bound'"
            continue
        bound = route["bound"]
        if not _is_num(bound):
            ineligible[name] = "bound is not a number"
            continue
        if bound > ceiling:
            ineligible[name] = "bound {} exceeds ceiling {}".format(bound, ceiling)
            continue

        eligible.append(name)
        if has_net:
            scored.append((net[name], route["cost"], name))

    chosen = None
    if scored:
        chosen = min(scored, key=lambda t: (-t[0], t[1], t[2]))[2]
    return {"chosen": chosen, "net": net, "eligible": eligible, "ineligible": ineligible}
