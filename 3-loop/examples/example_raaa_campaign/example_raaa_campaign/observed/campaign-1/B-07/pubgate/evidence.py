"""M2: what a clean trial proves, and what the whole cohort costs.

``zero_event_upper`` gives the one-sided upper confidence bound on an event
probability after ``n`` event-free trials. ``trials_needed`` inverts it.
``cpa`` prices a cohort as total cost per accepted outcome.
"""

import math


def _is_number(value):
    """True for int/float values, excluding bool and non-finite floats."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return not (isinstance(value, float) and not math.isfinite(value))


def zero_event_upper(n, alpha=0.05):
    """One-sided upper bound on an event probability after ``n`` zero-event trials.

    Returns ``1 - alpha ** (1 / n)``, and ``1.0`` when ``n <= 0``.
    """
    if n <= 0:
        return 1.0
    return float(1 - alpha ** (1 / n))


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials ``n`` with ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not _is_number(bound) or not (0 < bound < 1):
        raise ValueError("bound must be a number with 0 < bound < 1")

    # Closed form: n >= ln(alpha) / ln(1 - bound). Confirm with the bound itself
    # so that floating-point rounding cannot make the answer off by one.
    n = max(1, math.ceil(math.log(alpha) / math.log(1 - bound)))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return int(n)


def cpa(episodes):
    """Cost per accepted outcome over a list of ``{"cost": ..., "accepted": bool}`` dicts.

    The total cost includes failed and abandoned episodes. Returns ``None`` when
    there are no episodes or none of them is accepted. Does not mutate its input.
    """
    if not isinstance(episodes, (list, tuple)):
        return None

    total = 0.0
    accepted = 0
    for episode in episodes:
        if not isinstance(episode, dict):
            continue
        cost = episode.get("cost", 0)
        if _is_number(cost):
            total += cost
        if episode.get("accepted") is True:
            accepted += 1

    if accepted == 0:
        return None
    return float(total / accepted)
