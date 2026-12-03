"""M2 - what a clean trial proves, and what the whole cohort costs.

``zero_event_upper`` is the one-sided upper confidence bound on an event
probability after ``n`` independent event-free trials. ``trials_needed``
inverts it. ``cpa`` is the cost per accepted outcome over a list of episodes.
No input is mutated.
"""

import math


def zero_event_upper(n, alpha=0.05):
    """Upper bound ``1 - alpha ** (1 / n)`` after ``n`` trials with zero events.

    For ``n <= 0`` there is no evidence at all, so the bound is ``1.0``.
    """
    if n <= 0:
        return 1.0
    return 1.0 - alpha ** (1.0 / n)


def _is_real(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and not (
        isinstance(x, float) and math.isnan(x)
    )


def trials_needed(bound, alpha=0.05):
    """Smallest ``n`` of event-free trials with ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not _is_real(bound) or not (0 < bound < 1):
        raise ValueError("bound must be a number with 0 < bound < 1")

    # Closed form: alpha ** (1/n) >= 1 - bound  <=>  n >= ln(alpha) / ln(1 - bound).
    estimate = math.log(alpha) / math.log1p(-bound)
    n = max(1, math.ceil(estimate))

    # Correct for floating-point error at the boundary, using the public bound
    # itself as the single source of truth.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return int(n)


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes / accepted episodes.

    ``episodes`` is a list of ``{"cost": number, "accepted": bool}``. Failed and
    abandoned episodes contribute cost but no accepted outcome. Returns ``None``
    when the list is empty or no episode is accepted.
    """
    if not episodes:
        return None
    total = 0.0
    accepted = 0
    for ep in episodes:
        total += ep["cost"]
        if ep["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return float(total) / accepted
