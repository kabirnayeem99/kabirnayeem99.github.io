"""The Latin hand puts its word starts, ends, pairs and names where its data file says."""

import io
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "fonts"))

import latin_ends
import uharfbuzz as hb
from fontTools.ttLib import TTFont


def _build() -> TTFont:
    return latin_ends.build(latin_ends.BASE_PATH, latin_ends.read_forms(latin_ends.FORMS_PATH))


def _formed(font: TTFont, text: str, *, title: bool = False) -> list[str]:
    """Shape a text; return the new letters used in it."""
    names = font.getGlyphOrder()
    font.flavor = None
    data = io.BytesIO()
    font.save(data)
    buffer = hb.Buffer()
    buffer.add_str(text)
    buffer.guess_segment_properties()
    hb.shape(hb.Font(hb.Face(data.getvalue())), buffer, {"swsh": title})
    return [name for info in buffer.glyph_infos if "." in (name := names[info.codepoint])]


class LatinEndsTest(unittest.TestCase):
    def test_published_font_is_up_to_date(self) -> None:
        built, published = _build(), TTFont(latin_ends.FONT_PATH)
        self.assertEqual(published.getBestCmap(), built.getBestCmap())
        self.assertEqual(published["hmtx"].metrics, built["hmtx"].metrics)

    def test_endings_only_end_a_word(self) -> None:
        font = _build()
        self.assertEqual(_formed(font, "my long eyes"), ["y.end_calt", "g.end_calt"])
        self.assertEqual(_formed(font, "y"), [])

    def test_titles_have_more_and_wider_endings(self) -> None:
        font = _build()
        self.assertEqual(_formed(font, "worked", title=True), ["d.end_swsh"])
        self.assertEqual(_formed(font, "by library", title=True), ["y.end_calt", "y.end_swsh"])
        self.assertEqual(_formed(font, "I've", title=True), ["e.end_swsh"])

    def test_starts_keep_clear_of_the_letters_after_them(self) -> None:
        font = _build()
        self.assertEqual(
            _formed(font, "June has great quotes"),
            [
                "J.start_calt",
                "h.start_calt",
                "g.start_calt",
                "q.start_calt",
            ],
        )
        self.assertEqual(_formed(font, "gray jumps he"), ["y.end_calt"])

    def test_names_are_written_in_one_go(self) -> None:
        font = _build()
        whole = "N_a_i_m_u_l_space_K_a_b_i_r.any_calt"
        self.assertEqual(_formed(font, "Naimul Kabir"), [whole])
        signature = whole.replace("calt", "swsh")
        self.assertEqual(_formed(font, "Naimul Kabir", title=True), [signature])
        self.assertEqual(
            _formed(font, "Naimul, Kabir, Nayeem"),
            ["N_a_i_m_u_l.any_calt", "K_a_b_i_r.any_calt", "N_a_y_e_e_m.any_calt"],
        )

    def test_pairs_are_written_in_one_go(self) -> None:
        self.assertEqual(_formed(_build(), "letter coffee"), ["t_t.any_calt", "f_f.any_calt"])


if __name__ == "__main__":
    unittest.main()
