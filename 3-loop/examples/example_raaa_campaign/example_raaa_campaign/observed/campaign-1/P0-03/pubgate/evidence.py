"""M2 — what a clean trial proves, and what the whole cohort costs."""

import math


def _is_real(x):
    """True for int, float and bool values (bool counts as int, per the amount rule)."""
    return isinstance(x, (int, float))


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after n event-free trials.

    Returns 1 - alpha ** (1 / n); returns 1.0 when n <= 0.
    """
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest n >= 1 of event-free trials with zero_event_upper(n, alpha) <= bound.

    Raises ValueError unless 0 < bound < 1.
    """
    if not _is_real(bound) or not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")

    # Closed-form estimate: alpha ** (1/n) >= 1 - bound  <=>  n >= ln(alpha) / ln(1 - bound).
    estimate = math.log(alpha) / math.log(1 - bound)
    n = max(1, math.ceil(estimate))

    # Correct for floating-point rounding so the result matches zero_event_upper exactly.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return int(n)


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes divided by accepted episodes.

    Failed and abandoned episodes contribute cost but not acceptances. Returns None when
    the list is empty or no episode is accepted.
    """
    total = 0
    accepted = 0
    for episode in episodes or []:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return float(total) / accepted
