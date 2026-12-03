"""M2: what a clean trial proves, and what the cohort costs."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper bound on an event probability after n event-free trials."""
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest n of event-free trials with zero_event_upper(n, alpha) <= bound."""
    if isinstance(bound, bool) or not isinstance(bound, (int, float)) or not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")
    if not (0 < alpha < 1):
        raise ValueError("alpha must satisfy 0 < alpha < 1")

    if zero_event_upper(1, alpha) <= bound:
        return 1
    # Closed-form estimate, then exact search on zero_event_upper itself.
    hi = max(2, math.ceil(math.log(alpha) / math.log1p(-bound)))
    while zero_event_upper(hi, alpha) > bound:
        hi *= 2
    lo = 1  # zero_event_upper(lo) > bound is known to hold
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if zero_event_upper(mid, alpha) <= bound:
            hi = mid
        else:
            lo = mid
    return hi


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones."""
    episodes = list(episodes)
    if not episodes:
        return None
    total = sum(episode["cost"] for episode in episodes)
    accepted = sum(1 for episode in episodes if episode["accepted"])
    if accepted == 0:
        return None
    return total / accepted
