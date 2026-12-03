"""What a clean trial proves, and what the whole cohort costs (M2)."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after
    ``n`` independent trials with zero events: ``1 - alpha ** (1 / n)``.

    For ``n <= 0`` (no trials) the bound is 1.0.
    """
    if n <= 0:
        return 1.0
    return 1.0 - alpha ** (1.0 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials ``n`` whose zero-event upper
    bound is at most ``bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")

    # Closed form: 1 - alpha**(1/n) <= bound  <=>  n >= ln(alpha) / ln(1 - bound).
    n = max(1, math.ceil(math.log(alpha) / math.log(1.0 - bound)))

    # Guard against floating-point rounding at the boundary.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome.

    ``episodes`` is a list of ``{"cost": number, "accepted": bool}``. The
    total cost of all episodes (failed and abandoned included) is divided by
    the number of accepted episodes. Returns ``None`` when the list is empty
    or no episode is accepted. Does not mutate its argument.
    """
    total = 0.0
    accepted = 0
    for ep in episodes:
        total += ep["cost"]
        if ep["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
