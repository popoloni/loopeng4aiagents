"""Confidence bounds from event-free trials (SPEC M2, AC-2.1 and AC-2.2)."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after ``n`` trials with zero events.

    Equals ``1 - alpha ** (1 / n)``. For ``n <= 0`` returns ``1.0``.
    """
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials ``n`` with ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not isinstance(bound, (int, float)) or isinstance(bound, bool) or not (0 < bound < 1):
        raise ValueError("bound must be a number strictly between 0 and 1")
    if not (0 < alpha < 1):
        raise ValueError("alpha must be strictly between 0 and 1")

    # Closed-form estimate: n >= ln(alpha) / ln(1 - bound).
    estimate = math.log(alpha) / math.log(1 - bound)
    n = max(1, math.ceil(estimate))
    # Correct for floating-point error so the result is exactly the smallest valid n.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n
