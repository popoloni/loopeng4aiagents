"""M2 - What the whole cohort costs: cost per accepted outcome."""


def cpa(episodes):
    """Cost per accepted outcome.

    ``episodes`` is a list of dicts ``{"cost": number, "accepted": bool}``. The total
    cost of all episodes (failed and abandoned ones included) is divided by the number
    of accepted episodes. Returns ``None`` when the list is empty or no episode is
    accepted. The argument is not mutated.
    """
    total = 0.0
    accepted = 0
    for episode in episodes or []:
        if not isinstance(episode, dict):
            continue
        cost = episode.get("cost")
        if isinstance(cost, (int, float)) and not isinstance(cost, bool):
            total += cost
        if episode.get("accepted"):
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
