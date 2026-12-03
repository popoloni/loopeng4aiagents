"""M2 - what a clean trial proves, and what the whole cohort costs."""

import math


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after ``n``
    independent trials with zero events: ``1 - alpha ** (1 / n)``.

    For ``n <= 0`` (no trials) the bound is 1.0.
    """
    if n <= 0:
        return 1.0
    return float(1 - alpha ** (1 / n))


def trials_needed(bound, alpha=0.05):
    """Smallest number ``n`` of event-free trials such that
    ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not _is_number(bound) or math.isnan(bound) or not (0 < bound < 1):
        raise ValueError("bound must be a number with 0 < bound < 1")

    # Closed-form starting point: 1 - alpha**(1/n) <= bound
    # <=> n >= ln(alpha) / ln(1 - bound).
    n = max(1, math.ceil(math.log(alpha) / math.log(1 - bound)))
    # Correct for floating-point error so that the result is exact.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome.

    Total cost of all episodes (failed and abandoned included) divided by the
    number of accepted episodes. ``None`` when no episode is accepted or the
    list is empty. ``episodes`` is never mutated.
    """
    total = 0.0
    accepted = 0
    for episode in episodes or []:
        if not isinstance(episode, dict):
            continue
        cost = episode.get("cost")
        if _is_number(cost):
            total += cost
        if episode.get("accepted") is True:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
