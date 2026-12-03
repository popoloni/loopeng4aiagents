"""M2 - What a clean trial proves.

After ``n`` independent trials with zero events, the one-sided upper confidence
bound on the event probability is ``1 - alpha ** (1 / n)``.
"""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper bound on an event probability after n event-free trials.

    Returns ``1 - alpha ** (1 / n)``; returns ``1.0`` for ``n <= 0``.
    """
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest n of event-free trials with ``zero_event_upper(n, alpha) <= bound``.

    Raises ``ValueError`` unless ``0 < bound < 1``.
    """
    if isinstance(bound, bool) or not isinstance(bound, (int, float)):
        raise ValueError("bound must be a number strictly between 0 and 1")
    if not (0 < bound < 1):
        raise ValueError("bound must satisfy 0 < bound < 1")

    # Closed-form starting point: n >= ln(alpha) / ln(1 - bound).
    estimate = math.log(alpha) / math.log(1 - bound)
    n = max(1, math.ceil(estimate))
    # Correct for floating-point error so the result agrees with zero_event_upper.
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n
