"""Cost per accepted outcome over a cohort of episodes (SPEC M2, AC-2.3)."""


def cpa(episodes):
    """Total cost of all episodes divided by the number of accepted ones.

    ``episodes`` is a list of dicts ``{"cost": number, "accepted": bool}``. Failed and abandoned
    episodes contribute their cost to the total. Returns ``None`` when no episode is accepted
    or the list is empty. Does not mutate its argument.
    """
    total = 0.0
    accepted = 0
    for episode in episodes:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return total / accepted
