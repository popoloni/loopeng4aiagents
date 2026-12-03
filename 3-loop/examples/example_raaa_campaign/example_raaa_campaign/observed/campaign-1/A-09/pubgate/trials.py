"""M2: what a clean trial proves, and what the whole cohort costs."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper bound on an event probability after n event-free trials."""
    if n <= 0:
        return 1.0
    return float(1 - alpha ** (1 / n))


def trials_needed(bound, alpha=0.05):
    """Smallest n of event-free trials with zero_event_upper(n, alpha) <= bound."""
    if isinstance(bound, bool) or not isinstance(bound, (int, float)) or not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")
    if isinstance(alpha, bool) or not isinstance(alpha, (int, float)) or not (0 < alpha < 1):
        raise ValueError("alpha must satisfy 0 < alpha < 1")

    # Closed-form estimate: n >= ln(alpha) / ln(1 - bound); then correct for rounding.
    estimate = math.log(alpha) / math.log1p(-bound)
    n = max(1, math.ceil(estimate))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones."""
    accepted = sum(1 for e in episodes if e["accepted"])
    if accepted == 0:
        return None
    total = sum(e["cost"] for e in episodes)
    return total / accepted
