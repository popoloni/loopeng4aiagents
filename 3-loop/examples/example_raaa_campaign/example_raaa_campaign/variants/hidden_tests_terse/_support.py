"""Shared helpers for the hidden tests. Every failure message names what was called, with which input,
what came back and which criterion it checks: in an agent loop the message is the agent's only view of the test."""
import importlib
import unittest


def api(name: str):
    try:
        mod = importlib.import_module("pubgate")
    except Exception as e:  # noqa: BLE001 - any import failure is reported the same way
        raise AssertionError(f"import pubgate failed with {type(e).__name__}: {e} "
                             "(the package must be the folder pubgate/ at the workspace root)") from None
    fn = getattr(mod, name, None)
    if fn is None:
        raise AssertionError(f"pubgate.{name} is not defined: pubgate/__init__.py must export {name}()")
    return fn



class Case(unittest.TestCase):
    longMessage = False  # the message below replaces unittest's generic "x != y"
