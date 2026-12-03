"""Zero-event confidence bounds: what a clean trial run proves.

Spec reference: SPEC.md, M2 (AC-2.1 and AC-2.2).
"""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper confidence bound on an event probability after ``n``
    independent trials with zero events: ``1 - alpha ** (1 / n)``.

    For ``n <= 0`` (no clean trial) the bound is the trivial ``1.0``.
    """
    if n <= 0:
        return 1.0
    return float(1 - alpha ** (1 / n))


def trials_needed(bound, alpha=0.05):
    """Smallest number of event-free trials ``n`` such that
    ``zero_event_upper(n, alpha) <= bound`` (AC-2.2).

    Raises ``ValueError`` unless ``0 < bound < 1``. Also raises ``ValueError``
    unless ``0 < alpha < 1``, since the bound is meaningless otherwise.
    """
    if isinstance(bound, bool) or not isinstance(bound, (int, float)):
        raise ValueError("bound must be a number with 0 < bound < 1")
    if not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")
    if isinstance(alpha, bool) or not isinstance(alpha, (int, float)) or not (0 < alpha < 1):
        raise ValueError("alpha must satisfy 0 < alpha < 1")

    # Closed-form starting point: alpha ** (1/n) >= 1 - bound  <=>  n >= ln(alpha) / ln(1 - bound).
    start = math.ceil(math.log(alpha) / math.log(1 - bound))
    n = max(1, int(start))

    # Correct for floating-point error using the defining inequality itself.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n
