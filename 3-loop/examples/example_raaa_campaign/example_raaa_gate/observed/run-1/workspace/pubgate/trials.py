"""Trial arithmetic and cohort cost (M2).

``zero_event_upper``: one-sided upper confidence bound on an event
probability after n event-free trials, ``1 - alpha ** (1 / n)``.
``trials_needed``: smallest n whose bound is <= the target bound.
``cpa``: cost per accepted outcome over all episodes.
"""

import math


def zero_event_upper(n, alpha=0.05):
    """Upper bound on an event probability after ``n`` trials with zero events."""
    if n <= 0:
        return 1.0
    return float(1 - alpha ** (1 / n))


def trials_needed(bound, alpha=0.05):
    """Smallest n >= 1 with ``zero_event_upper(n, alpha) <= bound``."""
    if (
        isinstance(bound, bool)
        or not isinstance(bound, (int, float))
        or not math.isfinite(bound)
        or not (0 < bound < 1)
    ):
        raise ValueError("bound must satisfy 0 < bound < 1")
    # 1 - alpha**(1/n) <= bound  <=>  n >= ln(alpha) / ln(1 - bound)
    n = max(1, math.ceil(math.log(alpha) / math.log(1 - bound)))
    # Correct for floating-point rounding at the boundary.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return int(n)


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones.

    Returns None when the list is empty or no episode is accepted.
    """
    if not isinstance(episodes, (list, tuple)):
        return None
    total = 0.0
    accepted = 0
    for ep in episodes:
        if not isinstance(ep, dict):
            continue
        total += float(ep.get("cost", 0))
        if ep.get("accepted") is True:
            accepted += 1
    if accepted == 0:
        return None
    return float(total / accepted)
