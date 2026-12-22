"""Check native reference queue plumbing without a native MuJoCo installation."""
from collections import deque
from types import SimpleNamespace
from unittest import TestCase
from backend.reference import step_targets


class DelayTest(TestCase):
    def test_command_delay_is_in_physics_steps(self):
        for lag in range(9):
            with self.subTest(lag=lag):
                applied = []
                data = SimpleNamespace(ctrl=[0])
                queue = deque([0] for _ in range(lag))
                capture = SimpleNamespace(mj_step=lambda _, d, log=applied: log.append(d.ctrl[0]))
                for target in (1, 2, 3):
                    step_targets(capture, None, data, queue, [target])
                self.assertEqual(applied, ([0]*lag + [1]*4 + [2]*4 + [3]*4)[:12])
