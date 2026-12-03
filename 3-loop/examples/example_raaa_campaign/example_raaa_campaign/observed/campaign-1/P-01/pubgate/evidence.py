"""M2: what a clean trial proves, and what the whole cohort costs.

``zero_event_upper`` gives the one-sided upper confidence bound on an event
probability after ``n`` event-free trials. ``trials_needed`` inverts it.
``cpa`` prices a cohort of episodes per accepted outcome.
"""

import math


def _is_real(value):
    """True for finite int/float values; bool is not a number here."""
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def zero_event_upper(n, alpha=0.05):
    """One-sided upper bound on the event probability after ``n`` zero-event trials.

    Returns ``1 - alpha ** (1 / n)``, and ``1.0`` when ``n <= 0``.
    """
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest ``n`` of event-free trials with ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not _is_real(bound) or not (0 < bound < 1):
        raise ValueError("bound must be a number with 0 < bound < 1")
    if not _is_real(alpha) or not (0 < alpha < 1):
        raise ValueError("alpha must be a number with 0 < alpha < 1")

    # Closed form: 1 - alpha**(1/n) <= bound  <=>  n >= ln(alpha) / ln(1 - bound).
    estimate = math.log(alpha) / math.log1p(-bound)
    n = max(1, math.ceil(estimate))

    # Correct for floating-point rounding by checking the defining inequality.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome over all episodes.

    Total cost of every episode (failed and abandoned ones included) divided by
    the number of accepted episodes. Returns ``None`` when no episode is accepted
    or the list is empty. Does not mutate its argument.
    """
    if not isinstance(episodes, (list, tuple)) or not episodes:
        return None

    total = 0.0
    accepted = 0
    for episode in episodes:
        if not isinstance(episode, dict):
            continue
        cost = episode.get("cost", 0)
        if _is_real(cost):
            total += cost
        if episode.get("accepted") is True:
            accepted += 1

    if accepted == 0:
        return None
    return total / accepted
