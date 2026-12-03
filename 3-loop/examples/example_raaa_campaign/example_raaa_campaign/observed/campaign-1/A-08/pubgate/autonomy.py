"""M1 and M2: route selection, clean-trial bounds and cost per accepted outcome."""

import math


def _is_num(x):
    """True for finite real numbers; bools are not numbers here."""
    return (
        isinstance(x, (int, float))
        and not isinstance(x, bool)
        and math.isfinite(x)
    )


def select(routes, ceiling=0.001, good_value=1000, loss=5000):
    """Choose a route among the eligible ones (AC-1.1 to AC-1.4).

    Eligibility depends only on ``bound``. A route that is eligible but lacks
    ``p_good``, ``p_harm`` or ``cost`` has no net value, so it is listed as
    eligible but can never be chosen. Entries that are not dicts, or that have
    no str ``name``, cannot be reported and are skipped.
    """
    net = {}
    eligible = []
    ineligible = {}
    candidates = []  # (rounded net, cost, name) for routes that can be scored

    if not isinstance(routes, (list, tuple)):
        routes = []

    for route in routes:
        if not isinstance(route, dict):
            continue
        name = route.get("name")
        if not isinstance(name, str):
            continue

        scored = all(_is_num(route.get(k)) for k in ("p_good", "p_harm", "cost"))
        value = None
        if scored:
            value = round(
                good_value * route["p_good"] - route["cost"] - loss * route["p_harm"],
                2,
            )
            net[name] = value

        if "bound" not in route:
            ineligible[name] = "no bound given; bound is required to judge eligibility"
            continue
        bound = route["bound"]
        if not _is_num(bound):
            ineligible[name] = f"bound {bound!r} is not a number"
            continue
        if bound > ceiling:
            ineligible[name] = f"bound {bound} exceeds ceiling {ceiling}"
            continue

        eligible.append(name)
        if scored:
            candidates.append((value, route["cost"], name))

    chosen = None
    if candidates:
        # Highest net value, then lower cost, then alphabetical name.
        best = min(candidates, key=lambda c: (-c[0], c[1], c[2]))
        chosen = best[2]

    return {
        "chosen": chosen,
        "net": net,
        "eligible": eligible,
        "ineligible": ineligible,
    }


def zero_event_upper(n, alpha=0.05):
    """One-sided upper bound on an event probability after n event-free trials."""
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def _zero_event_upper_exact(n, alpha):
    # Same quantity as zero_event_upper, computed without cancellation for tiny bounds.
    return -math.expm1(math.log(alpha) / n)


def trials_needed(bound, alpha=0.05):
    """Smallest n of event-free trials with zero_event_upper(n, alpha) <= bound."""
    if not _is_num(bound) or not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")
    if not _is_num(alpha) or not (0 < alpha < 1):
        raise ValueError("alpha must satisfy 0 < alpha < 1")

    # alpha ** (1/n) >= 1 - bound  <=>  n >= ln(alpha) / ln(1 - bound)
    estimate = math.log(alpha) / math.log1p(-bound)
    n = max(1, math.ceil(estimate))
    # Correct any rounding in the estimate against the defining inequality.
    while n > 1 and _zero_event_upper_exact(n - 1, alpha) <= bound:
        n -= 1
    while _zero_event_upper_exact(n, alpha) > bound:
        n += 1
    return int(n)


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones."""
    total = 0
    accepted = 0
    for episode in episodes or []:
        total += episode["cost"]
        if episode.get("accepted"):
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
