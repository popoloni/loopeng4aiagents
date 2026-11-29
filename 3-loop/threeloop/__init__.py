"""Generic three-loop controller (v2) for spec-driven builds by coding agents.

L1 execution : a headless coding agent edits a workspace.
L2 progress  : the controller runs hidden tests after every attempt, retries with actionable feedback,
               keeps the best verified state, switches once to a repair strategy, and escalates.
L3 learning  : after every accepted milestone a "dream" curates a memory store for the next one;
               a spec-consistency check deletes contradicting lines before the memory is used.
"""
__version__ = "2.0.0"
