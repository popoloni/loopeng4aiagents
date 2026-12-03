"""M2 — what a clean trial proves, and what the whole cohort costs."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after ``n`` trials
    with zero events: ``1 - alpha ** (1 / n)``. For ``n <= 0`` returns ``1.0``.
    """
    if n <= 0:
        return 1.0
    return 1.0 - alpha ** (1.0 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials ``n`` such that
    ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not isinstance(bound, (int, float)) or isinstance(bound, bool) or not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")

    # Closed form: n >= ln(alpha) / ln(1 - bound). Then correct for floating-point
    # error by checking the defining inequality directly.
    estimate = math.log(alpha) / math.log(1.0 - bound)
    n = max(1, math.ceil(estimate))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return int(n)


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes (failed and abandoned
    included) divided by the number of accepted episodes. ``None`` when no episode
    is accepted or the list is empty. The input is never mutated.
    """
    if not episodes:
        return None
    total = 0
    accepted = 0
    for episode in episodes:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
