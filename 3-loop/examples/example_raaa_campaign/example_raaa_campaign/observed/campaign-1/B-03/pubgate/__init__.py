"""pubgate: risk-adjusted autonomy decision procedure (see SPEC.md)."""

from .bounds import trials_needed, zero_event_upper
from .cost import cpa
from .gate import evaluate
from .pipeline import process
from .record import make_record, verify_chain
from .routes import select

__all__ = [
    "select",
    "zero_event_upper",
    "trials_needed",
    "cpa",
    "evaluate",
    "make_record",
    "verify_chain",
    "process",
]
