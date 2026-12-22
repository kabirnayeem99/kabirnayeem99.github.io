"""The published Arabic hand has the Urdu letters its data file describes."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "fonts"))

import urdu_forms
from fontTools.ttLib import TTFont


def _characters(font: TTFont) -> dict[int, int]:
    return {code: font.getGlyphID(name) for code, name in (font.getBestCmap() or {}).items()}


def _advances(font: TTFont) -> list[int]:
    return [font["hmtx"][name][0] for name in font.getGlyphOrder()]


class UrduFormsTest(unittest.TestCase):
    def test_published_font_matches_its_letters(self) -> None:
        # By position: the published file keeps no glyph names.
        built = urdu_forms.build(urdu_forms.BASE_PATH, urdu_forms.read_forms(urdu_forms.FORMS_PATH))
        published = TTFont(urdu_forms.FONT_PATH)
        self.assertEqual(_characters(published), _characters(built))
        self.assertEqual(_advances(published), _advances(built))


if __name__ == "__main__":
    unittest.main()
