"""M2 - what the whole cohort costs.

cpa(episodes) is the cost per accepted outcome: the total cost of all episodes
(failed and abandoned ones included) divided by the number of accepted episodes.
"""


def cpa(episodes):
    """Cost per accepted outcome, or None when no episode is accepted."""
    if not isinstance(episodes, (list, tuple)):
        return None

    total = 0.0
    accepted = 0
    for episode in episodes:
        if not isinstance(episode, dict):
            continue
        cost = episode.get("cost")
        if isinstance(cost, (int, float)) and not isinstance(cost, bool):
            total += cost
        if episode.get("accepted") is True:
            accepted += 1

    if accepted == 0:
        return None
    return total / accepted
