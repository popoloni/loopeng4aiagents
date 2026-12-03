"""M2: what a clean trial proves, and what the whole cohort costs."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper bound on an event probability after n event-free trials."""
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest n of event-free trials with zero_event_upper(n, alpha) <= bound."""
    if not (isinstance(bound, (int, float)) and not isinstance(bound, bool) and 0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")
    if not (0 < alpha < 1):
        raise ValueError("alpha must satisfy 0 < alpha < 1")

    # Closed-form estimate, then correct for floating-point error so the result is
    # exactly the smallest n for which the bound holds.
    n = max(1, math.ceil(math.log(alpha) / math.log1p(-bound)))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones, or None."""
    if not episodes:
        return None
    total = 0
    accepted = 0
    for episode in episodes:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
