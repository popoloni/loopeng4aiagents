"""What a clean trial proves, and what the whole cohort costs (M2)."""

import math


def _is_number(x):
    """True for a finite int or float; bool, str and None are not numbers here."""
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after n event-free trials.

    Computes ``1 - alpha ** (1 / n)``. Uses ``-expm1(log(alpha) / n)``, which is the same
    value but keeps precision when n is large. For ``n <= 0`` returns ``1.0``.
    """
    if n <= 0:
        return 1.0
    return -math.expm1(math.log(alpha) / n)


def trials_needed(bound, alpha=0.05):
    """Smallest number n of event-free trials with ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if not _is_number(bound) or not (0 < bound < 1):
        raise ValueError(f"bound must satisfy 0 < bound < 1, got {bound!r}")

    # Closed-form starting point: need ln(alpha) / n <= ln(1 - bound), so n >= ln(alpha) / ln(1 - bound).
    n = max(1, math.ceil(math.log(alpha) / math.log1p(-bound)))
    # Correct for floating-point error at the boundary, using the defining formula itself.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n


def cpa(episodes):
    """Cost per accepted outcome: total cost of all episodes divided by the accepted count.

    ``episodes`` is a list of dicts ``{"cost": number, "accepted": bool}``. Failed and
    abandoned episodes count toward the cost. Returns ``None`` when the list is empty or
    no episode is accepted. Does not mutate its argument.
    """
    total = 0.0
    accepted = 0
    for ep in episodes or []:
        if not isinstance(ep, dict):
            continue
        cost = ep.get("cost", 0)
        if _is_number(cost):
            total += cost
        if bool(ep.get("accepted", False)):
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
