"""Trial bounds and cohort cost (SPEC M2)."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after n event-free trials.

    Equals ``1 - alpha ** (1 / n)``. Returns 1.0 for ``n <= 0``.
    """
    if n <= 0:
        return 1.0
    return 1.0 - alpha ** (1.0 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials n with ``zero_event_upper(n, alpha) <= bound``.

    Raises ValueError unless ``0 < bound < 1``.
    """
    if isinstance(bound, bool) or not isinstance(bound, (int, float)) or not (0 < bound < 1):
        raise ValueError("bound must be a number with 0 < bound < 1")
    # zero_event_upper(n) <= bound  <=>  n >= ln(alpha) / ln(1 - bound)
    n = max(1, math.ceil(math.log(alpha) / math.log(1.0 - bound)))
    # Correct for floating-point rounding at the boundary.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes divided by the accepted count.

    Returns None when the list is empty or no episode is accepted. Does not mutate the input.
    """
    if not episodes:
        return None
    total = 0.0
    accepted = 0
    for ep in episodes:
        total += ep["cost"]
        if ep["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted


__all__ = ["zero_event_upper", "trials_needed", "cpa"]
