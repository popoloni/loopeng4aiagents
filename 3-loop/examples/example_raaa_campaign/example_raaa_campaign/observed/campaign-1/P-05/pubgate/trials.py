"""M2: what a clean trial proves, and what the whole cohort costs."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after
    ``n`` independent trials with zero events: ``1 - alpha ** (1 / n)``.

    For ``n <= 0`` (no evidence at all) returns ``1.0``.
    """
    if n <= 0:
        return 1.0
    return 1.0 - alpha ** (1.0 / n)


def _is_real(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials ``n`` such that
    ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not _is_real(bound) or not (0 < bound < 1):
        raise ValueError("bound must be a number with 0 < bound < 1")
    if not _is_real(alpha) or not (0 < alpha < 1):
        raise ValueError("alpha must be a number with 0 < alpha < 1")

    # Closed form: n >= ln(alpha) / ln(1 - bound). Start there, then nudge
    # by direct checks so floating-point rounding cannot change the answer.
    estimate = math.log(alpha) / math.log(1.0 - bound)
    n = max(1, math.ceil(estimate))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes (failed and
    abandoned ones included) divided by the number of accepted episodes.

    ``episodes`` is a list of dicts ``{"cost": number, "accepted": bool}``.
    Returns ``None`` when the list is empty or no episode is accepted.
    Never mutates its argument.
    """
    if not isinstance(episodes, (list, tuple)):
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
