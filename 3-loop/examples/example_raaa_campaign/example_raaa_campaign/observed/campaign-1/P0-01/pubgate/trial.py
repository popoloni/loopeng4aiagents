"""M2: what a clean trial proves, and what the whole cohort costs."""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after n event-free trials.

    Returns 1 - alpha ** (1 / n). For n <= 0 (no trials, no evidence) returns 1.0.
    """
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number n of event-free trials with zero_event_upper(n, alpha) <= bound.

    Raises ValueError unless 0 < bound < 1.
    """
    if not isinstance(bound, (int, float)) or not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1, got %r" % (bound,))

    # Closed form: n >= ln(alpha) / ln(1 - bound). Start there, then correct for
    # floating-point error by checking the actual bound at the neighbouring n.
    estimate = math.log(alpha) / math.log(1 - bound)
    n = max(1, math.ceil(estimate))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes divided by accepted episodes.

    episodes is a list of dicts {"cost": number, "accepted": bool}. Failed and abandoned
    episodes contribute their cost but are not counted as accepted. Returns None when the
    list is empty or no episode is accepted. Does not mutate its argument.
    """
    total = 0.0
    accepted = 0
    for episode in episodes or []:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
