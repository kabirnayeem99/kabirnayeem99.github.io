"""The published avatar is the one its strokes draw."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "avatar"))

import avatar_svg


class AvatarTest(unittest.TestCase):
    def test_published_avatar_matches_its_strokes(self) -> None:
        base = avatar_svg.BASE_PATH.read_text(encoding="utf-8")
        svg = avatar_svg.draw(base, avatar_svg.Drawing(avatar_svg.STROKES_PATH))
        published = avatar_svg.OUT_PATH.read_text(encoding="utf-8")
        self.assertTrue(svg == published, "run scripts/avatar/avatar_svg.py")

    def test_bad_strokes_are_refused(self) -> None:
        for text in ("12 1 1 480,20", "tilt 12 1 1 : 1,2 3,4", "12 1 1 : 1;2"):
            with self.subTest(text), self.assertRaises(avatar_svg.DrawingError):
                avatar_svg.parse_stroke(text)


if __name__ == "__main__":
    unittest.main()
