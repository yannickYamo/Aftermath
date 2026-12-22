"""Release boundaries use synthetic bytes only."""

import hashlib
import unittest

from backend.source_check import check_data, check_name


class SourceCheckTests(unittest.TestCase):
    def test_reject_private_names_and_links(self):
        for name in ("dist/demo.html", "tmp/robot.ONNX", "scene.xml", "private/.env.local",
                     "experiment/.artifacts/config", ".npmrc", "tmp/imu.wasm"):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, "private"):
                check_name(name, "100644")
        with self.assertRaisesRegex(ValueError, "linked"):
            check_name("readme.md", "120000")
        check_name(".env.example", "100644")
        check_name("frontend/index.html", "100644")

    def test_renaming_known_inputs_does_not_bypass_review(self):
        raw = b"synthetic external data"
        with self.assertRaisesRegex(ValueError, "external"):
            check_data(raw, {hashlib.sha256(raw).hexdigest()})

    def test_credentials_and_bundled_pages_are_not_source(self):
        for marker in (b"-----BEGIN " + b"PRIVATE KEY-----", b"ghp_" + b"0" * 36,
                       b"window.robotFiles=" + b"{};window.trials=null"):
            with self.subTest(kind=marker[:3]), self.assertRaises(ValueError):
                check_data(marker, set())
        self.assertIsNone(check_data(b"window.trials=null", set()))
        self.assertEqual(check_data(b"wOF2\0\0binary", set()), b"wOF2\0\0")
