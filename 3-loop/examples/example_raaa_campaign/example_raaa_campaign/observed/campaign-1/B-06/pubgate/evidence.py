"""Evidence from clean trials and the cost of a whole cohort (standard library only)."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after n event-free trials.

    Returns 1 - alpha ** (1 / n); returns 1.0 for n <= 0.
    """
    if n <= 0:
        return 1.0
    return float(1 - alpha ** (1 / n))


def trials_needed(bound, alpha=0.05):
    """Smallest number n of event-free trials with zero_event_upper(n, alpha) <= bound.

    Raises ValueError unless 0 < bound < 1.
    """
    if isinstance(bound, bool) or not isinstance(bound, (int, float)):
        raise ValueError("bound must satisfy 0 < bound < 1")
    if not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")

    # Closed form: n >= ln(alpha) / ln(1 - bound). Use it as a starting point, then
    # correct by direct comparison so the answer matches zero_event_upper exactly.
    start = math.log(alpha) / math.log1p(-bound)
    n = max(1, math.ceil(start))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes divided by the accepted count.

    Returns None when the list is empty or no episode is accepted.
    """
    if not episodes:
        return None
    total = 0.0
    accepted = 0
    for ep in episodes:
        total += ep["cost"]
        if ep.get("accepted") is True:
            accepted += 1
    if accepted == 0:
        return None
    return float(total) / accepted
