"""M2 - what a clean trial proves, and what the whole cohort costs."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after
    ``n`` independent trials with zero events: ``1 - alpha ** (1 / n)``.

    For ``n <= 0`` (no trials) the bound is ``1.0``.
    """
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number ``n`` of event-free trials with
    ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``. Also raises for an
    ``alpha`` outside ``(0, 1)``, for which no finite ``n`` exists.
    """
    if isinstance(bound, bool) or not isinstance(bound, (int, float)):
        raise ValueError("bound must be a number strictly between 0 and 1")
    if not (0 < bound < 1):
        raise ValueError("bound must be strictly between 0 and 1")
    if isinstance(alpha, bool) or not isinstance(alpha, (int, float)):
        raise ValueError("alpha must be a number strictly between 0 and 1")
    if not (0 < alpha < 1):
        raise ValueError("alpha must be strictly between 0 and 1")

    # Closed-form estimate: alpha ** (1/n) >= 1 - bound
    #   <=> n >= ln(alpha) / ln(1 - bound)
    estimate = math.log(alpha) / math.log1p(-bound)
    n = max(1, math.ceil(estimate))

    # Correct for floating-point error so the result matches
    # zero_event_upper exactly.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return int(n)


def cpa(episodes):
    """Cost per accepted outcome.

    ``episodes`` is a list of ``{"cost": number, "accepted": bool}``. The
    total cost of all episodes (failed and abandoned included) is divided by
    the number of accepted episodes. Returns ``None`` when the list is empty
    or no episode is accepted. Never mutates its argument.
    """
    if not isinstance(episodes, (list, tuple)) or not episodes:
        return None

    total = 0.0
    accepted = 0
    for episode in episodes:
        if not isinstance(episode, dict):
            continue
        cost = episode.get("cost", 0)
        if isinstance(cost, (int, float)) and not isinstance(cost, bool):
            total += cost
        if episode.get("accepted") is True:
            accepted += 1

    if accepted == 0:
        return None
    return float(total / accepted)
