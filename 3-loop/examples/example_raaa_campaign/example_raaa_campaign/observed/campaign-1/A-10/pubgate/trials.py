"""M2 - What a clean trial proves, and what the whole cohort costs."""

from __future__ import annotations

import math
from numbers import Real


def zero_event_upper(n, alpha=0.05) -> float:
    """One-sided upper confidence bound on an event probability after n event-free trials."""
    if n <= 0:
        return 1.0
    return float(1 - alpha ** (1 / n))


def trials_needed(bound, alpha=0.05) -> int:
    """Smallest n of event-free trials with zero_event_upper(n, alpha) <= bound."""
    if isinstance(bound, bool) or not isinstance(bound, Real) or not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")
    # Closed-form estimate: alpha ** (1/n) >= 1 - bound  <=>  n >= ln(alpha) / ln(1 - bound).
    estimate = math.log(alpha) / math.log1p(-bound)
    n = max(1, math.ceil(estimate))
    # Correct for floating-point error so the result matches zero_event_upper exactly.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return int(n)


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes divided by the accepted count."""
    total = 0
    accepted = 0
    for episode in episodes:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return float(total) / accepted
