"""Synthetic packages exercise the release boundary without a model download."""

import base64
import gzip
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from backend.delivery import main, stage, verify
from backend.serve import COMPRESSIBLE, PUBLIC


def block(raw):
    return {hashlib.sha256(raw).hexdigest(): base64.b64encode(gzip.compress(raw, mtime=0)).decode()}


class DeliveryTest(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.build = self.root / "build"
        self.dest = self.root / "release"
        (self.build / "episodes").mkdir(parents=True)
        for name in PUBLIC:
            (self.build / name).write_bytes(name.encode())
        inline = block(b"inline")
        both = {**inline, **block(b"deferred")}
        self.episode = "episodes/" + "b" * 64 + ".json"
        self.recordings = {
            "samples": {"a" * 64: list(inline), "b" * 64: list(both)},
            "runs": {"initial": {"id": "a" * 64}, "other": {"id": "b" * 64}},
            "blocks": inline,
            "onDemand": True,
        }
        (self.build / self.episode).write_text(json.dumps(both))
        self.emit_demo()

    def emit_demo(self):
        script = ";window.trials=" + json.dumps(self.recordings) + ";"
        (self.build / "demo.html").write_text(script)
        for name in COMPRESSIBLE:
            encoded = gzip.compress((self.build / name).read_bytes(), mtime=0)
            (self.build / (name + ".gz")).write_bytes(encoded)

    def test_only_required_routes_are_staged_and_repeated_manifests_match(self):
        (self.build / "notes.md").write_text("internal")
        (self.build / "episodes" / ("c" * 64 + ".json")).write_text("stale")
        first = stage(self.build, self.dest)
        self.assertEqual(first, stage(self.build, self.root / "other"))
        self.assertEqual(first, verify(self.dest))
        files = set(json.loads(first)["files"])
        self.assertEqual(files, set(PUBLIC) | {n + ".gz" for n in COMPRESSIBLE} | {self.episode})
        with self.assertRaises(FileExistsError):
            stage(self.build, self.dest)

    def test_invalid_gzip_representation_prevents_receipt(self):
        (self.build / "live.html.gz").write_bytes(gzip.compress(b"obsolete"))
        with self.assertRaisesRegex(ValueError, "Stale gzip"):
            stage(self.build, self.dest)
        self.assertFalse((self.dest / "manifest.json").exists())

    def test_incomplete_or_corrupt_episode_is_rejected(self):
        path = self.build / self.episode
        payload = json.loads(path.read_bytes())
        path.write_text("{}")
        with self.assertRaisesRegex(ValueError, "inventory"):
            stage(self.build, self.dest)
        payload[next(iter(payload))] = next(iter(block(b"edited").values()))
        path.write_text(json.dumps(payload))
        with self.assertRaisesRegex(ValueError, "digest"):
            stage(self.build, self.dest)
        path.unlink()
        with self.assertRaises(FileNotFoundError):
            stage(self.build, self.dest)

    def test_invalid_sample_cannot_select_an_arbitrary_file(self):
        self.recordings["samples"]["../notes"] = self.recordings["samples"].pop("b" * 64)
        self.recordings["runs"]["other"]["id"] = "../notes"
        self.emit_demo()
        with self.assertRaisesRegex(ValueError, "identity"):
            stage(self.build, self.dest)

    def test_serve_assets_must_be_regular_files(self):
        worker = self.build / "worker.js"
        worker.unlink()
        worker.symlink_to("index.html")
        with self.assertRaises(OSError):
            stage(self.build, self.dest)

    def test_verifier_rejects_additional_assets_and_same_length_changes(self):
        stage(self.build, self.dest)
        dist = self.dest / "dist"
        extra = dist / "episodes" / ("c" * 64 + ".json")
        extra.write_text("old")
        with self.assertRaisesRegex(ValueError, "Unexpected staged"):
            verify(self.dest)
        extra.unlink()
        (dist / "worker.js").write_bytes(b"worker.py")
        with self.assertRaisesRegex(ValueError, "manifest mismatch"):
            verify(self.dest)

    def test_container_checks_its_own_package_before_binding(self):
        stage(self.build, self.dest)
        entrypoint = self.dest / "backend" / "delivery.py"
        with (
            patch("backend.delivery.__file__", str(entrypoint)),
            patch("sys.argv", ["delivery", "serve"]),
            patch("builtins.print"),
            patch("backend.serve.main") as serve,
        ):
            main()
            serve.assert_called_once_with(["--container"])
            serve.reset_mock()
            (self.dest / "manifest.json").write_bytes(b"{}")
            with self.assertRaisesRegex(ValueError, "manifest mismatch"):
                main()
            serve.assert_not_called()
