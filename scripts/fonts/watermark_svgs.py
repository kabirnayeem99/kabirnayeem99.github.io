#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools>=4.50", "brotli>=1.1", "uharfbuzz>=0.39"]
# ///
"""Draw each page's Urdu watermark word as an SVG path, in the site's one hand.

Shapes every word with HarfBuzz (Arabic script needs real shaping), takes the glyph
outlines from astro/public/assets/fonts/hand-arabic.woff2 (the site's hand, its Arabic
part) and writes one SVG per page to astro/public/assets/images/watermark/. A page then
loads a couple of kB of path instead of a font cut down to the words, and has nothing to
swap in (and shift) once loaded.

Prints the matching CSS rules for astro/src/styles/shared/watermark.css on stdout: each
word's box in em and its offset from the baseline, so it lands where the text would.

Run from the repo root after changing a word:

    scripts/fonts/watermark_svgs.py

Progress goes to stderr. Exit status: 0 done, 1 failed, 2 usage error.
"""

from __future__ import annotations

import argparse
import io
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

REPO_ROOT = Path(__file__).resolve().parents[2]
ASTRO = REPO_ROOT / "astro"
FONT_PATH = ASTRO / "public/assets/fonts/hand-arabic.woff2"
OUT_DIR = ASTRO / "public/assets/images/watermark"

# body[data-page-id] -> the word behind that page
WORDS = {
    "index": "سلام",
    "reading": "مطالعہ",
    "work": "روزگار",
    "project": "تخلیقات",
    "blog": "قلم",
    "stats": "حساب",
}
# The baseline sits this far above the bottom edge of the window, in em: the word's
# descenders run off the page.
BASELINE_ABOVE_EDGE = 0.03
PAD = 4  # font units around the ink, so antialiasing is never cut


def _round(value: float) -> str:
    return f"{value:.0f}"


def open_font(path: Path) -> tuple[TTFont, hb.Font]:
    """Load a woff2 font for its outlines and for HarfBuzz to shape with."""
    font = TTFont(path)
    font.flavor = None
    raw = io.BytesIO()
    font.save(raw)
    return font, hb.Font(hb.Face(raw.getvalue()))


def draw_word(font: TTFont, shaper: hb.Font, word: str) -> tuple[str, tuple[int, int, int, int]]:
    """Return the word's SVG and its viewBox (font units, y down)."""
    glyphs = font.getGlyphSet()
    order = font.getGlyphOrder()
    buffer = hb.Buffer()
    buffer.add_str(word)
    buffer.guess_segment_properties()
    buffer.language = "ur"  # the font's Urdu forms, as on a page marked lang="ur"
    hb.shape(shaper, buffer, {})

    pen = SVGPathPen(glyphs, ntos=_round)
    bounds = BoundsPen(glyphs)
    x = 0
    for info, pos in zip(buffer.glyph_infos, buffer.glyph_positions, strict=True):
        glyph = glyphs[order[info.codepoint]]
        flip = (1, 0, 0, -1, x + pos.x_offset, -pos.y_offset)
        glyph.draw(TransformPen(pen, flip))
        glyph.draw(TransformPen(bounds, flip))
        x += pos.x_advance
    if bounds.bounds is None:
        sys.exit(f"watermark_svgs: no outline for {word!r}")
    x_min, y_min, x_max, y_max = (float(n) for n in bounds.bounds)
    x_min, x_max = min(x_min, 0), max(x_max, x)
    view_box = (
        round(x_min) - PAD,
        round(y_min) - PAD,
        round(x_max - x_min) + 2 * PAD,
        round(y_max - y_min) + 2 * PAD,
    )
    box = " ".join(str(n) for n in view_box)
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}">'
        f'<path d="{pen.getCommands()}"/></svg>\n'
    )
    return svg, view_box


def main(argv: list[str] | None = None) -> int:
    """Run the command line; return the exit status."""
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        allow_abbrev=False,
    )
    parser.parse_args(argv)

    font, shaper = open_font(FONT_PATH)
    upm = shaper.face.upem

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    rules = []
    for page, word in WORDS.items():
        svg, (_left, top, width, height) = draw_word(font, shaper, word)
        target = OUT_DIR / f"{page}.svg"
        target.write_text(svg, encoding="utf-8")
        sys.stderr.write(f"{target.relative_to(REPO_ROOT)}: {len(svg)} bytes\n")
        below_baseline = (top + height) / upm
        rules.append(
            f'  body[data-page-id="{page}"]::before {{\n'
            f'    --wm: url("../images/watermark/{page}.svg");\n'
            f"    inline-size: {width / upm:.3f}em;\n"
            f"    block-size: {height / upm:.3f}em;\n"
            f"    bottom: {BASELINE_ABOVE_EDGE - below_baseline:.3f}em;\n"
            "  }\n"
        )
    sys.stdout.write("\n".join(rules))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
