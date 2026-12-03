"""M2 - What a clean trial proves, and what the whole cohort costs."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after
    ``n`` independent trials with zero events: ``1 - alpha ** (1 / n)``.

    For ``n <= 0`` (no evidence at all) the bound is ``1.0``.
    """
    if n <= 0:
        return 1.0
    return 1.0 - alpha ** (1.0 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials ``n`` such that
    ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if isinstance(bound, bool) or not isinstance(bound, (int, float)):
        raise ValueError("bound must be a number strictly between 0 and 1")
    if not (0 < bound < 1):
        raise ValueError("bound must be strictly between 0 and 1")
    if not (0 < alpha < 1):
        raise ValueError("alpha must be strictly between 0 and 1")

    # zero_event_upper(n) <= bound  <=>  n >= ln(alpha) / ln(1 - bound)
    # (both logarithms are negative). Start from that closed form, then
    # correct for floating-point rounding by checking the definition itself.
    n = max(1, math.ceil(math.log(alpha) / math.log1p(-bound)))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return int(n)


def cpa(episodes):
    """Cost per accepted outcome.

    Total cost of *all* episodes (failed and abandoned included) divided by
    the number of accepted episodes. Each episode is a dict
    ``{"cost": number, "accepted": bool}``. Returns ``None`` when the list is
    empty or no episode is accepted. The input is not modified.
    """
    total = 0.0
    accepted = 0
    for episode in episodes:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return float(total) / accepted
