"""Audit a real delayed episode once the local simulation artifacts exist."""
from copy import deepcopy
from importlib.util import find_spec
import json
from pathlib import Path
from unittest import TestCase, skipUnless

ROOT = Path(__file__).resolve().parents[1]
TRIALS = ROOT / ".artifacts/trials.json"


@skipUnless(find_spec("numpy") and TRIALS.exists(), "Requires NumPy and npm run build")
class SensorReconstruction(TestCase):
    @classmethod
    def setUpClass(cls):
        from backend.signals import contract
        cls.reference = json.loads(TRIALS.read_bytes())["delay"]["original"]
        cls.contract = contract(ROOT)

    def test_rejects_changed_signals(self):
        from backend.signals import check_signals
        check_signals(self.reference, *self.contract)
        for key, index in (("qpos", 7), ("qvel", 6), ("obs", 48),
                           ("sensed", 3), ("ctrl", 1), ("action", 4)):
            with self.subTest(key=key):
                trace = deepcopy(self.reference)
                trace["rows"][120][key][index] += 0.012
                with self.assertRaises(AssertionError):
                    check_signals(trace, *self.contract)

    def test_rejects_wrong_lag_despite_unchanged_actions(self):
        from backend.signals import check_signals
        trace = deepcopy(self.reference)
        trace["identity"]["lagTicks"] -= 1
        with self.assertRaises(AssertionError):
            check_signals(trace, *self.contract)
