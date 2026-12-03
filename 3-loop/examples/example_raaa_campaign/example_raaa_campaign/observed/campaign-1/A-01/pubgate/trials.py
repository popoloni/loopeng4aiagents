"""M2: what a clean trial proves, and what the whole cohort costs."""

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
    n = max(1, math.ceil(math.log(alpha) / math.log1p(-bound)))
    # Correct any floating-point error so the result matches zero_event_upper exactly.
    while zero_event_upper(n, alpha) > bound:
        n += 1
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    return n


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones, or None."""
    if not episodes:
        return None
    total = 0
    accepted = 0
    for episode in episodes:
        total += episode["cost"]
        if episode.get("accepted"):
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
