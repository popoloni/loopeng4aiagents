"""M2 - what a clean trial proves.

zero_event_upper(n, alpha) is the one-sided upper confidence bound on an event
probability after n independent trials with zero events: 1 - alpha ** (1 / n).

trials_needed(bound, alpha) is the smallest n of event-free trials whose
zero-event upper bound is at most `bound`.
"""

import math


def zero_event_upper(n, alpha=0.05):
    """One-sided upper bound on the event probability after n clean trials."""
    if n <= 0:
        return 1.0
    return 1 - alpha ** (1 / n)


def trials_needed(bound, alpha=0.05):
    """Smallest n with zero_event_upper(n, alpha) <= bound; needs 0 < bound < 1."""
    if isinstance(bound, bool) or not isinstance(bound, (int, float)):
        raise ValueError("bound must be a number strictly between 0 and 1")
    if not (0 < bound < 1):
        raise ValueError("bound must be strictly between 0 and 1")

    # Closed form: n >= ln(alpha) / ln(1 - bound). Start there, then correct
    # for floating-point error by checking the defining inequality directly.
    raw = math.log(alpha) / math.log(1 - bound)
    n = max(1, math.ceil(raw))
    while n > 1 and zero_event_upper(n - 1, alpha) <= bound:
        n -= 1
    while zero_event_upper(n, alpha) > bound:
        n += 1
    return n
