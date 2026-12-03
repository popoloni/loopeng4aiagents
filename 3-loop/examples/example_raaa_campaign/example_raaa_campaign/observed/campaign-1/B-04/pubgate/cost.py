"""M2 - What the whole cohort costs.

The cost per accepted outcome charges every episode, failed and abandoned
ones included, against the accepted episodes.
"""


def cpa(episodes):
    """Cost per accepted outcome, or ``None`` when no episode is accepted.

    ``episodes`` is a list of dicts ``{"cost": number, "accepted": bool}``.
    The total cost of all episodes is divided by the number of accepted ones.
    Does not mutate its argument.
    """
    if not episodes:
        return None
    total = 0
    accepted = 0
    for episode in episodes:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return float(total) / accepted
