"""Project configuration (threeloop.json): one file that adapts the controller to a project.

Paths in the file are relative to the file's folder. Unknown keys are rejected so that a typo
cannot silently disable a safeguard.
"""
from __future__ import annotations

import copy
import json
from dataclasses import dataclass
from pathlib import Path

from .util import DEFAULT_IGNORE, digest, tree_hash

DREAM_INSTRUCTIONS = (
    "Focus on lessons that would let a coding agent implement the NEXT milestones of this same spec in this "
    "same codebase with fewer failed attempts: where things live in the code (files, functions, entry points), "
    "mistakes that made the verifier fail and how they were fixed, spec details that were easy to misread, and "
    "checks the agent ran that caught problems. Ignore one-off chatter and details of a single test that will "
    "not recur. Keep every entry short, general and actionable."
)

DEFAULTS = {
    "project": "project",
    "context": "the software project",
    "spec": "SPEC.md",
    "spec_extra": [],
    "seed": None,
    "workspace_ignore": list(DEFAULT_IGNORE),
    "milestones": {
        "heading": r"^(#{2,4})\s+(M\d+)\s*(?:—|–|-|:)\s*(.+?)\s*$",
        "criterion": r"^\s*[-*]\s+\*\*(AC-[\w.]+)\*\*",
    },
    "verify": {
        "tests": "hidden_tests",
        "command": ["{python}", "{unittest_runner}", "--tests", "{tests}", "--out", "{report}"],
        "report": "junit",
        "milestone_from": r"(?i)(?:^|[^a-z0-9])(m\d+)(?:[^a-z0-9]|$)",
        "timeout_s": 600,
        "in_place": False,
        "env": {},
    },
    "agent": {
        "command": "claude",
        "model": "haiku",
        "tools": "Read,Write,Edit,Glob,Grep,Bash",
        "allowed_bash": ["Bash(python3:*)", "Bash(ls:*)", "Bash(mkdir:*)"],
        "permission_mode": "acceptEdits",
        "per_call_budget_usd": 0.5,
        "per_call_timeout_s": 900,
        "rules": [],
    },
    "budget": {"total_usd": 5.0, "max_attempts_per_milestone": 4},
    "progress": {
        "repeat_limit": 2,
        "plateau_limit": 2,
        "strategy_switches": 1,
        "feedback_detail_lines": 12,
        "max_feedback_items": 20,
    },
    "memory": {
        "enabled": True,
        "command": None,
        "model": "haiku",
        "dream_budget_usd": 0.5,
        "max_store_chars": 50000,
        "target_store_chars": 8000,
        "max_store_files": 6,
        "spec_check": True,
        "check_budget_usd": 0.3,
        "forbidden": [],
        "instructions": DREAM_INSTRUCTIONS,
    },
}


def _merge(base: dict, over: dict, where: str = "") -> dict:
    out = copy.deepcopy(base)
    for k, v in over.items():
        if k.startswith("_"):  # comments such as "_note" are allowed and ignored
            continue
        if k not in base:
            raise ValueError(f"unknown configuration key: {where}{k}")
        if isinstance(base[k], dict) and isinstance(v, dict):
            out[k] = _merge(base[k], v, f"{where}{k}.")
        else:
            out[k] = v
    return out


@dataclass
class Config:
    path: Path
    raw: dict

    @property
    def base(self) -> Path:
        return self.path.parent

    def p(self, rel: str | None) -> Path | None:
        return (self.base / rel).resolve() if rel else None

    @property
    def spec(self) -> Path:
        return self.p(self.raw["spec"])

    @property
    def spec_files(self) -> list[Path]:
        return [self.spec] + [self.p(x) for x in self.raw["spec_extra"]]

    @property
    def tests(self) -> Path:
        return self.p(self.raw["verify"]["tests"])

    @property
    def seed(self) -> Path | None:
        return self.p(self.raw["seed"])

    @property
    def ignore(self) -> tuple[str, ...]:
        return tuple(self.raw["workspace_ignore"])

    def __getitem__(self, key):
        return self.raw[key]

    def frozen(self) -> dict:
        """What must not change while a run is in progress."""
        return {"spec": tree_hash(*self.spec_files), "tests": tree_hash(self.tests), "config": digest(self.raw)}


def load(path: Path, overrides: dict | None = None) -> Config:
    path = Path(path).resolve()
    raw = _merge(DEFAULTS, json.loads(path.read_text(encoding="utf-8")))
    if overrides:
        raw = _merge(raw, overrides)
    cfg = Config(path, raw)
    for label, p in (("spec", cfg.spec), ("verify.tests", cfg.tests)):
        if not p.exists():
            raise ValueError(f"{label} not found: {p}")
    for p in cfg.spec_files:
        if not p.exists():
            raise ValueError(f"spec file not found: {p}")
    if cfg.seed and not cfg.seed.is_dir():
        raise ValueError(f"seed must be a folder: {cfg.seed}")
    if raw["verify"]["report"] not in ("junit", "json"):
        raise ValueError("verify.report must be 'junit' or 'json'")
    return cfg
