#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "fonttools>=4.50",
#   "brotli>=1.1",
#   "skia-pathops>=0.8",
#   "typing-extensions>=4.12",
# ]
# ///
"""Give the Latin part of the site's hand its word starts and ends, joined pairs and names.

Takes scripts/fonts/hand-latin-base.woff2 (Caveat at weight 500, SIL Open Font License, cut to
the site's characters, with the arrows of the hand before it), draws the letters
of scripts/fonts/latin_ends.toml with one pen and writes
astro/public/assets/fonts/hand-latin.woff2. The font itself puts them where they belong: some
in all text, the rest in titles, where CSS turns on "swsh".

To change a letter, edit latin_ends.toml and run from the repo root:

    scripts/fonts/latin_ends.py

Then run salam_svg.py, which takes its spaces from this font, `npm run og:card` if the share
card should follow, and `npm run test:visual:update` in astro/.

Progress goes to stderr. Exit status: 0 done, 1 failed, 2 usage error.
"""

from __future__ import annotations

import argparse
import math
import re
import sys
import tomllib
from dataclasses import dataclass
from itertools import pairwise
from pathlib import Path
from typing import TYPE_CHECKING

import pathops
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.scaleUpem import scale_upem

if TYPE_CHECKING:
    from collections.abc import Sequence

    from fontTools.ttLib.tables._g_l_y_f import Glyph

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
BASE_PATH = HERE / "hand-latin-base.woff2"
FORMS_PATH = HERE / "latin_ends.toml"
FONT_PATH = REPO_ROOT / "astro/public/assets/fonts/hand-latin.woff2"

UNITS_PER_EM = 1024  # as in the Arabic and Bangla parts
PEN = 70  # as thick as the letters of Caveat, before TRIM
TRIM = 9  # taken off the width of every line, which leaves it as thick as the other two parts
PEN_END = 0.57  # how much of its width is left at the end of a sweep
THINNING = 5  # above 1, the pen stays thick longer before it thins
STEPS = 20  # straight pieces in each curve of a stroke
CLEARANCE = 4  # how many letters a sweep from the start of a word may run under or over
CURVE_ERROR = 1.2  # how far a quadratic outline may stray from the cubic one, in font units
MITER_LIMIT = 4
ROUND = 0.5523  # the control arm of a quarter circle, as a share of its radius

FEATURES = {"titles": "swsh", "text": "calt"}  # in the order they apply: titles first

Point = tuple[float, float]


class EndsError(Exception):
    """latin_ends.toml or the base font is not what this script expects."""


@dataclass(frozen=True)
class Form:
    """One letter or pair, as latin_ends.toml describes it."""

    letters: str
    place: str
    where: str
    others: int
    clear_of: str
    advance: int
    pen: int
    usual: list[tuple[str, int]]
    strokes: list[str]
    sweeps: list[str]

    @property
    def glyph(self) -> str:
        """The name of its glyph."""
        return f"{'_'.join(self.glyphs)}.{self.where}_{FEATURES[self.place]}"

    @property
    def glyphs(self) -> list[str]:
        """The names of the plain glyphs it stands for."""
        return ["space" if letter == " " else letter for letter in self.letters]


def read_forms(path: Path) -> list[Form]:
    """Read the letters and pairs."""
    forms: list[Form] = []
    for entry in tomllib.loads(path.read_text(encoding="utf-8"))["form"]:
        place, where = str(entry["in"]), str(entry["where"])
        if place not in FEATURES or where not in {"start", "end", "any"}:
            message = f'{entry["letters"]}: "in" or "where" has a value that is not known'
            raise EndsError(message)
        strokes = [str(stroke) for stroke in entry["strokes"]]
        sweeps = [str(stroke) for stroke in entry.get("sweeps", [])]
        usual = [str(letter).split() for letter in entry.get("usual", [])]
        forms.append(
            Form(
                letters=str(entry["letters"]),
                place=place,
                where=where,
                others=int(entry["others"]),
                clear_of=str(entry.get("clear_of", "")),
                advance=int(entry["advance"]),
                pen=int(entry.get("pen", PEN)),
                usual=[(glyph, int(x)) for glyph, x in usual],
                # with no sweeps named, the last stroke is one
                strokes=strokes if sweeps else strokes[:-1],
                sweeps=sweeps or strokes[-1:],
            )
        )
    return forms


def centre_line(stroke: str) -> list[Point]:
    """Return points along a stroke "M x y C ...", close together."""
    numbers = [float(number) for number in re.findall(r"-?[\d.]+", stroke)]
    corners = list(zip(numbers[::2], numbers[1::2], strict=True))
    points = [corners[0]]
    for i in range(0, len(corners) - 1, 3):
        a, b, c, d = corners[i : i + 4]
        for step in range(1, STEPS + 1):
            t = step / STEPS
            shares = ((1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t**2, t**3)
            curve = list(zip(shares, (a, b, c, d), strict=True))
            points.append((sum(s * p[0] for s, p in curve), sum(s * p[1] for s, p in curve)))
    return points


def dot(centre: Point, radius: float) -> pathops.Path:
    """Return a circle."""
    x, y = centre
    arm = ROUND * radius
    path = pathops.Path()
    pen = path.getPen()
    pen.moveTo((x + radius, y))
    pen.curveTo((x + radius, y + arm), (x + arm, y + radius), (x, y + radius))
    pen.curveTo((x - arm, y + radius), (x - radius, y + arm), (x - radius, y))
    pen.curveTo((x - radius, y - arm), (x - arm, y - radius), (x, y - radius))
    pen.curveTo((x + arm, y - radius), (x + radius, y - arm), (x + radius, y))
    pen.closePath()
    return path


def polygon(corners: Sequence[Point]) -> pathops.Path:
    """Return a closed shape with straight sides."""
    path = pathops.Path()
    pen = path.getPen()
    pen.moveTo(corners[0])
    for corner in corners[1:]:
        pen.lineTo(corner)
    pen.closePath()
    return path


def join(one: pathops.Path, other: pathops.Path) -> pathops.Path:
    """Return two shapes as one."""
    return pathops.op(one, other, pathops.PathOp.UNION)


def pen_stroke(stroke: str, start: float, end: float) -> pathops.Path:
    """Return the outline of a pen that goes from `start` to `end` units wide.

    The stroke may cross itself.
    """
    points = centre_line(stroke)
    last = len(points) - 1
    radii = [(start + (end - start) * (i / last) ** THINNING) / 2 for i in range(last + 1)]
    sides: list[tuple[Point, Point]] = []
    for i, (x, y) in enumerate(points):
        before, after = points[max(0, i - 1)], points[min(last, i + 1)]
        dx, dy = after[0] - before[0], after[1] - before[1]
        scale = radii[i] / math.hypot(dx, dy)
        sides.append(((x - dy * scale, y + dx * scale), (x + dy * scale, y - dx * scale)))
    whole = join(dot(points[0], radii[0]), dot(points[-1], radii[-1]))
    for (left, right), (next_left, next_right) in pairwise(sides):
        whole = join(whole, polygon((left, next_left, next_right, right)))
    return whole


def usual_letter(font: TTFont, glyph: str, x: int) -> pathops.Path:
    """Return the shape of a letter of the base font, moved to x."""
    glyphs = font.getGlyphSet()
    path = pathops.Path()
    glyphs[glyph].draw(TransformPen(path.getPen(glyphSet=glyphs), (1, 0, 0, 1, x, 0)))
    return path


def trimmed(shape: pathops.Path) -> pathops.Path:
    """Return a shape as a pen TRIM units finer would have written it."""
    edge = pathops.Path(shape)
    edge.stroke(TRIM, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, MITER_LIMIT)
    edge.convertConicsToQuads()
    return pathops.op(shape, edge, pathops.PathOp.DIFFERENCE)


def outline(shape: pathops.Path) -> Glyph:
    """Return a shape as a glyph."""
    shape.simplify(fix_winding=True, clockwise=True)
    pen = TTGlyphPen(None)
    shape.draw(Cu2QuPen(pen, CURVE_ERROR, reverse_direction=False))
    return pen.glyph()


def trim_letters(font: TTFont) -> None:
    """Make the base font's own letters finer. An accented one follows from its parts."""
    outlines, metrics = font["glyf"], font["hmtx"]
    for name in font.getGlyphOrder():
        if outlines[name].isComposite() or outlines[name].numberOfContours == 0:
            continue
        glyph = outline(trimmed(usual_letter(font, name, 0)))
        outlines.glyphs[name] = glyph
        glyph.recalcBounds(outlines)
        metrics[name] = (metrics[name][0], glyph.xMin)


def draw_form(font: TTFont, form: Form) -> Glyph:
    """Return a form's glyph: its letters and strokes merged into one outline."""
    whole = pathops.Path()
    for glyph, x in form.usual:
        whole = join(whole, usual_letter(font, glyph, x))
    for stroke in form.strokes:
        whole = join(whole, pen_stroke(stroke, form.pen, form.pen))
    for stroke in form.sweeps:
        whole = join(whole, pen_stroke(stroke, form.pen, form.pen * PEN_END))
    return outline(trimmed(whole))


def add_glyphs(font: TTFont, forms: Sequence[Form]) -> None:
    """Put the new letters in the font."""
    drawn = {form.glyph: draw_form(font, form) for form in forms}
    trim_letters(font)  # after the names are drawn, which hold letters of the base font
    font.setGlyphOrder([*font.getGlyphOrder(), *drawn])
    outlines, metrics = font["glyf"], font["hmtx"]
    outlines.glyphOrder = font.getGlyphOrder()
    for form in forms:
        glyph = drawn[form.glyph]
        outlines.glyphs[form.glyph] = glyph
        glyph.recalcBounds(outlines)
        metrics[form.glyph] = (form.advance, glyph.xMin)
    font["maxp"].numGlyphs = len(font.getGlyphOrder())


def conditions(form: Form, marked: str, forms: Sequence[Form]) -> list[str]:
    """Return the rules for where a form is not used."""
    apostrophe = "[quotesingle quoteright]"  # a word goes on after one, as in "I've"
    if form.where == "end":
        return [
            f"    ignore sub {marked} @letter;",
            f"    ignore sub {marked} {apostrophe} @letter;",
        ]
    if form.where == "start":
        low = {other.glyph for other in forms if other.letters in form.clear_of}
        clear_of = " ".join(sorted(low | set(form.clear_of)))
        return [
            f"    ignore sub @letter {marked};",
            f"    ignore sub @letter {apostrophe} {marked};",
            *(f"    ignore sub {marked} {'@letter ' * i}[{clear_of}];" for i in range(CLEARANCE)),
        ]
    # a name is not part of a longer word
    if len(form.letters) > len("ff"):
        return [f"    ignore sub @letter {marked};", f"    ignore sub {marked} @letter;"]
    return []


def feature_code(font: TTFont, forms: Sequence[Form]) -> str:
    """Return the rules that put each form in its place."""
    names = {name for code, name in (font.getBestCmap() or {}).items() if chr(code).isalpha()}
    # The new letters count too: a word goes on before one that has just been put in.
    letters = " ".join(sorted(names | {form.glyph for form in forms}))
    code = [f"@letter = [{letters}];"]
    for place, feature in FEATURES.items():
        code.append(f"feature {feature} {{")
        # the longest first, so a name or a pair stays whole
        for form in sorted(
            (form for form in forms if form.place == place), key=lambda form: -len(form.letters)
        ):
            name = f"{feature}_{form.where}_{'_'.join(form.glyphs)}"
            marked = " ".join(f"{glyph}'" for glyph in form.glyphs)
            others = "@letter " * form.others
            before, after = ("", others) if form.where == "start" else (others, "")
            code.append(f"  lookup {name} {{")
            code += conditions(form, marked, forms)
            code += [
                f"    sub {before}{marked} {after}by {form.glyph};",
                f"  }} {name};",
            ]
        code.append(f"}} {feature};")
    return "\n".join(code)


def build(base: Path, forms: Sequence[Form]) -> TTFont:
    """Return the base font with the new letters added."""
    font = TTFont(base, recalcTimestamp=False)  # the same input gives the same file
    add_glyphs(font, forms)
    addOpenTypeFeaturesFromString(font, feature_code(font, forms), tables=["GSUB"])
    scale_upem(font, UNITS_PER_EM)
    font.flavor = "woff2"
    return font


def main(argv: list[str] | None = None) -> int:
    """Run the command line; return the exit status."""
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        allow_abbrev=False,
    )
    parser.parse_args(argv)

    try:
        forms = read_forms(FORMS_PATH)
        build(BASE_PATH, forms).save(FONT_PATH)
    except (EndsError, KeyError, ValueError) as error:
        sys.stderr.write(f"latin_ends: {error}\n")
        return 1
    size = FONT_PATH.stat().st_size
    sys.stderr.write(f"{FONT_PATH.relative_to(REPO_ROOT)}: {len(forms)} forms, {size} bytes\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
