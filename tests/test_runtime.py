"""Runtime verification arithmetic and lock checks. No native dependency."""
import hashlib
import math
from pathlib import Path
import tempfile
import unittest

from backend.verify_runtime import checked, errors


class RuntimeTest(unittest.TestCase):
    def setUp(self):
        self.pose = [0.] * 35
        self.pose[3] = 1.
        self.velocity = [0.] * 34
        self.reference = {"qpos": self.pose.copy(), "qvel": self.velocity.copy()}

    def test_quaternion_sign_does_not_imply_drift(self):
        self.pose[3] = -1.
        self.assertFalse(any(errors(self.pose, self.velocity, self.reference).values()))

    def test_separate_angular_and_linear_errors(self):
        self.pose[:2] = [3., 4.]
        self.pose[3:5] = [math.cos(0.3), math.sin(0.3)]
        self.pose[7] = -0.7
        self.velocity[:4] = [0., 5., 12., -1.]
        self.velocity[20] = -2.
        result = errors(self.pose, self.velocity, self.reference)
        self.assertAlmostEqual(result["trunkOrientationRad"], 0.6)
        self.assertEqual(result["trunkPositionM"], 5.)
        self.assertEqual(result["hingePositionRad"], 0.7)
        self.assertEqual(result["trunkVelocityMps"], 13.)
        self.assertEqual(result["angularVelocityRadPerS"], 2.)

    def test_invalid_native_state_fails_closed(self):
        with self.assertRaisesRegex(ValueError, "size"):
            errors(self.pose[:-1], self.velocity, self.reference)
        self.velocity[1] = math.nan
        with self.assertRaisesRegex(ValueError, "Nonfinite"):
            errors(self.pose, self.velocity, self.reference)

    def test_locked_binary_tamper(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory, "binary")
            digest = hashlib.sha256(b"a").hexdigest()
            path.write_bytes(b"a")
            self.assertEqual(checked(path, digest), b"a")
            path.write_bytes(b"b")
            with self.assertRaisesRegex(ValueError, "Digest"):
                checked(path, digest)


if __name__ == "__main__":
    unittest.main()
