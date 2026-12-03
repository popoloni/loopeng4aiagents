"""M2: what a clean trial proves, and what the whole cohort costs."""

from __future__ import annotations

import math

from ._util import is_number


def zero_event_upper(n, alpha=0.05) -> float:
    """One-sided upper bound on an event probability after n event-free trials."""
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05) -> int:
    """Smallest n of event-free trials with zero_event_upper(n, alpha) <= bound."""
    if not (is_number(bound) and 0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")
    # Closed-form estimate: alpha ** (1/n) >= 1 - bound  <=>  n >= ln(alpha) / ln(1 - bound).
    estimate = math.log(alpha) / math.log1p(-bound)
    n = max(1, math.ceil(estimate))
    # Correct for floating-point error so the result matches the definition exactly.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones, or None."""
    accepted = 0
    total = 0
    for episode in episodes or []:
        total += episode["cost"]
        if bool(episode["accepted"]):
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
