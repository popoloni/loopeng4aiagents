"""pubgate: risk-adjusted autonomy decision procedure (data-publication example)."""

from .eligibility import select
from .trials import trials_needed, zero_event_upper
from .cost import cpa
from .gate import evaluate
from .record import make_record, verify_chain
from .pipeline import process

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
