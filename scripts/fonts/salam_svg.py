#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools>=4.50", "brotli>=1.1", "uharfbuzz>=0.39", "typing-extensions>=4.12"]
# ///
"""Draw the home page's Arabic salam as an SVG path, in the site's one hand.

The English home page opens with the salam on a line of its own, in Arabic. Set as text it
waits for hand-arabic.woff2, which that page does not preload, and swaps in late. Drawn as a
path inlined in the HTML, it is there from the first paint.

Finds the summary_card paragraphs in astro/src/data/site-content/pages/index.json that are
only an Arabic span, shapes their text with HarfBuzz (the glyph outlines of
astro/public/assets/fonts/hand-arabic.woff2, the spaces from hand-latin.woff2, as the
browser takes them through unicode-range) and writes astro/src/assets/images/salam.svg.

The SVG's box is as wide as the words' advance and a little inside the text's line box, its
ink allowed to run over (overflow: visible). With the vertical-align this prints on stdout
(for .salam in astro/src/styles/pages/home.css) its ink sits on the baseline where the text's
did, and the line stays exactly as tall as the text's (the browser rounds the font's ascent
and descent to whole pixels, so a box exactly the line's could stick out by a fraction).

Run from the repo root after changing the salam:

    scripts/fonts/salam_svg.py

Progress goes to stderr. Exit status: 0 done, 1 failed, 2 usage error.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
from typing import TYPE_CHECKING

import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.pens.transformPen import TransformPen
from typing_extensions import override
from watermark_svgs import ASTRO, FONT_PATH, REPO_ROOT, open_font

if TYPE_CHECKING:
    from fontTools.ttLib import TTFont

LATIN_FONT_PATH = ASTRO / "public/assets/fonts/hand-latin.woff2"
CONTENT_PATH = ASTRO / "src/data/site-content/pages/index.json"
OUT_PATH = ASTRO / "src/assets/images/salam.svg"

# fonts.css: every part of the hand is set at size-adjust: 112%
SIZE_ADJUST = 1.12
# home.css: the hero paragraphs' line-height (.hero-text .summary-card p)
LINE_HEIGHT = 1.4
# How far inside the text's line box the SVG's box keeps (font units, about 1.5px here), more
# than the browser's rounding of the font's ascent and descent can move that line box.
INSET = 60
# The Arabic pen is finer than the Latin beside it (58 units against 66), and text gets a hairline
# of its own ink that a drawing does not (--ink-gain): this much ink round the path makes up both.
INK = 24
LONE_ARABIC = re.compile(r'<span lang="ar" dir="rtl">([^<]+)</span>')


class SalamError(Exception):
    """The salam could not be drawn."""


class RelativePathPen(BasePen):
    """Write SVG path data in whole font units with relative commands, the shortest form.

    Each point is rounded where it lands and the steps taken between rounded points, so the
    rounding never adds up along a contour.
    """

    def __init__(self, glyph_set: object) -> None:
        """Start an empty path."""
        super().__init__(glyph_set)
        self._parts: list[str] = []
        self._command = ""
        self._at = (0, 0)
        self._start = (0, 0)

    def _step(self, command: str, *points: tuple[float, float]) -> None:
        # every point of a segment is relative to where the segment starts
        x0, y0 = self._at
        rounded = [(round(x), round(y)) for x, y in points]
        self._at = rounded[-1]
        text = ""
        for number in (n for x, y in rounded for n in (x - x0, y - y0)):
            text += f"{number}" if not text or number < 0 else f" {number}"
        # a command repeated needs no letter, but a number then needs a space before it
        if command == self._command:
            text = text if text.startswith("-") else f" {text}"
        else:
            text = command + text
        self._command = command
        self._parts.append(text)

    @override
    def _moveTo(self, pt: tuple[float, float]) -> None:
        self._step("m", pt)
        self._command = "l"  # numbers straight after an m are lines
        self._start = self._at

    @override
    def _lineTo(self, pt: tuple[float, float]) -> None:
        self._step("l", pt)

    @override
    def _qCurveToOne(self, pt1: tuple[float, float], pt2: tuple[float, float]) -> None:
        self._step("q", pt1, pt2)

    @override
    def _curveToOne(
        self, pt1: tuple[float, float], pt2: tuple[float, float], pt3: tuple[float, float]
    ) -> None:
        self._step("c", pt1, pt2, pt3)

    @override
    def _closePath(self) -> None:
        self._parts.append("z")
        self._command = "z"
        self._at = self._start

    def commands(self) -> str:
        """Return the path data."""
        return "".join(self._parts)


def salam_text() -> str:
    """Return the one Arabic line the home pages open with."""
    content = json.loads(CONTENT_PATH.read_text(encoding="utf-8"))
    found = {
        str(match.group(1))
        for locale in content["locales"].values()
        for paragraph in locale["summary_card"]
        if (match := LONE_ARABIC.fullmatch(paragraph))
    }
    if len(found) != 1:
        msg = f"expected one lone Arabic summary_card paragraph, found {sorted(found)}"
        raise SalamError(msg)
    return found.pop()


def draw_line(text: str, font: TTFont, shaper: hb.Font, space: int) -> tuple[str, int]:
    """Return the path data of an RTL line (font units, y down) and its advance."""
    glyphs = font.getGlyphSet()
    order = font.getGlyphOrder()
    pen = RelativePathPen(glyphs)
    x = 0
    # The spaces are Latin, so the browser shapes each word on its own; right to left, the
    # last word is drawn first.
    for index, word in enumerate(reversed(text.split(" "))):
        if index > 0:
            x += space
        buffer = hb.Buffer()
        buffer.add_str(word)
        buffer.guess_segment_properties()
        hb.shape(shaper, buffer, {})
        for info, pos in zip(buffer.glyph_infos, buffer.glyph_positions, strict=True):
            flip = (1, 0, 0, -1, x + pos.x_offset, -pos.y_offset)
            glyphs[order[info.codepoint]].draw(TransformPen(pen, flip))
            x += pos.x_advance
    return pen.commands(), x


def build() -> str:
    """Write the SVG; return the CSS rule that places it."""
    text = salam_text()
    font, shaper = open_font(FONT_PATH)
    latin, latin_shaper = open_font(LATIN_FONT_PATH)
    upm = shaper.face.upem
    if latin_shaper.face.upem != upm:
        msg = "hand-latin and hand-arabic have different units per em"
        raise SalamError(msg)
    cmap = latin.getBestCmap()
    if cmap is None or ord(" ") not in cmap:
        msg = "hand-latin has no space"
        raise SalamError(msg)
    space = latin["hmtx"][cmap[ord(" ")]][0]
    path, advance = draw_line(text, font, shaper, space)

    # The text's line box, in font units, y down from the baseline: the content area
    # (ascent + descent) with the half-leading added (or taken) on both sides.
    ascent, descent = font["hhea"].ascent, -font["hhea"].descent
    line_box = round(LINE_HEIGHT / SIZE_ADJUST * upm)
    top = -ascent - (line_box - ascent - descent) // 2 + INSET
    line = line_box - 2 * INSET
    em = SIZE_ADJUST / upm
    label = html.escape(text, quote=True)
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" class="salam" role="img" lang="ar" dir="rtl"'
        f' aria-label="{label}" viewBox="0 {top} {advance} {line}"'
        f' width="{advance * em:.3f}em" height="{line * em:.5f}em" fill="currentColor"'
        f' stroke="currentColor" stroke-width="{INK}" stroke-linejoin="round">'
        f'<path d="{path}"/></svg>\n'
    )
    OUT_PATH.write_text(svg, encoding="utf-8")
    sys.stderr.write(f"{OUT_PATH.relative_to(REPO_ROOT)}: {len(svg.encode())} bytes\n")
    return f"  .salam {{\n    vertical-align: {-(top + line) * em:.5f}em;\n  }}\n"


def main(argv: list[str] | None = None) -> int:
    """Run the command line; return the exit status."""
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        allow_abbrev=False,
    )
    parser.parse_args(argv)
    try:
        rule = build()
    except (OSError, SalamError) as error:
        sys.stderr.write(f"salam_svg: {error}\n")
        return 1
    sys.stdout.write(rule)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
