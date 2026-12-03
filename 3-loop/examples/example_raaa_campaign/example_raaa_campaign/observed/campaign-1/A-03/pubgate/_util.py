"""Small helpers shared by the pubgate modules. Nothing here mutates its input."""

from __future__ import annotations

import math
from typing import Any


def is_number(x: Any) -> bool:
    """True for a finite int or float that is not a bool."""
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def as_list(x: Any) -> list:
    """A fresh list copy of a collection, or [] when x is not a collection."""
    return list(x) if isinstance(x, (list, tuple, set, frozenset)) else []


def contains(collection: Any, item: Any) -> bool:
    """Membership test that treats unhashable items as absent instead of raising."""
    try:
        return item in collection
    except TypeError:
        return False
