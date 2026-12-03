"""Cost per accepted outcome: what the whole cohort of work costs.

Spec reference: SPEC.md, M2 (AC-2.3).
"""


def cpa(episodes):
    """Cost per accepted outcome.

    ``episodes`` is a list of dicts ``{"cost": number, "accepted": bool}``.
    The total cost of all episodes (failed and abandoned ones included) is
    divided by the number of accepted episodes. Returns ``None`` when the list
    is empty or no episode is accepted. Does not mutate its argument.
    """
    total = 0.0
    accepted = 0
    for episode in episodes:
        total += episode["cost"]
        if episode["accepted"]:
            accepted += 1
    if accepted == 0:
        return None
    return float(total) / accepted
