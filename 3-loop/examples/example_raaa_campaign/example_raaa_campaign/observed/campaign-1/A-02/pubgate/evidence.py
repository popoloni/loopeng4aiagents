"""M2: what a clean trial proves, and what the whole cohort costs."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper bound on an event probability after n event-free trials."""
    if n <= 0:
        return 1.0
    return float(1 - alpha ** (1 / n))


def trials_needed(bound, alpha=0.05):
    """Smallest n >= 1 with zero_event_upper(n, alpha) <= bound."""
    if isinstance(bound, bool) or not isinstance(bound, (int, float)) or not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")

    # Closed form: 1 - alpha**(1/n) <= bound  <=>  n >= ln(alpha) / ln(1 - bound)
    n = max(1, math.ceil(math.log(alpha) / math.log1p(-bound)))
    # Correct for floating-point rounding, using the exact formula from the spec.
    for _ in range(64):
        if n > 1 and zero_event_upper(n - 1, alpha) <= bound:
            n -= 1
        else:
            break
    for _ in range(64):
        if zero_event_upper(n, alpha) <= bound:
            break
        n += 1
    return n


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones."""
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
    return float(total) / accepted
