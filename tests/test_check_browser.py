"""Synthetic filenames test the review index, never browser readiness."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend.check_browser import MODES, STATES, WIDTHS, gallery


class ReviewIndexTest(TestCase):
    def setUp(self):
        private = TemporaryDirectory()
        self.addCleanup(private.cleanup)
        self.folder = Path(private.name)
        for mode in MODES:
            (self.folder / mode).mkdir()
            for state in STATES:
                for width in WIDTHS:
                    (self.folder / mode / f"{state}-{width}.png").touch()

    def test_modes_are_separate_and_optional_live_frames_are_labelled(self):
        (self.folder / "live/run-platform-390.png").touch()
        text = gallery(self.folder).read_text()
        for mode in MODES:
            self.assertIn(f'src="{mode}/fleet-320.png"', text)
        self.assertIn('src="live/run-platform-390.png"', text)
        self.assertIn("recorded · No capture", text)
        self.assertNotIn("recorded/run-platform", text)

    def test_required_state_missing_blocks_pair(self):
        (self.folder / "live/fall-320.png").unlink()
        with self.assertRaisesRegex(ValueError, "live fall at 320"):
            gallery(self.folder)
        self.assertFalse((self.folder / "index.html").exists())

    def test_unexpected_filename_is_never_inlined(self):
        (self.folder / 'recorded/"><script>-900.png').touch()
        with self.assertRaises(ValueError):
            gallery(self.folder)
