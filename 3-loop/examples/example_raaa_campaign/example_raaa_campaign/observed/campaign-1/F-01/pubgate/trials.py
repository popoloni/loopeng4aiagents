"""M2: what a clean trial proves, and what the whole cohort costs.

``zero_event_upper`` is the one-sided upper confidence bound on an event
probability after ``n`` independent trials with no events. ``trials_needed``
inverts it. ``cpa`` prices a cohort as total cost over accepted outcomes.
Nothing here mutates its arguments.
"""

import math


def zero_event_upper(n, alpha=0.05):
    """Return ``1 - alpha ** (1 / n)``, or 1.0 when ``n <= 0``."""
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest ``n`` of event-free trials with ``zero_event_upper(n, alpha) <= bound``."""
    if isinstance(bound, bool) or not isinstance(bound, (int, float)) or not (0 < bound < 1):
        raise ValueError("bound must be a number with 0 < bound < 1")

    # zero_event_upper(n) <= bound  <=>  n >= ln(alpha) / ln(1 - bound)
    estimate = math.log(alpha) / math.log(1 - bound)
    n = max(1, math.ceil(estimate))

    # Guard against floating-point error at the boundary.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones.

    Returns ``None`` when the list is empty or no episode is accepted.
    """
    if not episodes:
        return None
    total = 0
    accepted = 0
    for episode in episodes:
        total += episode.get("cost", 0)
        if episode.get("accepted") is True:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
