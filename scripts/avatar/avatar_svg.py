#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Draw the site's avatar: the kufi, the hair, the beard and the thawb.

Takes scripts/avatar/base.svg (the first drawing), hides the parts that were redrawn and puts
the pen strokes of scripts/avatar/strokes.toml in their place, then writes
astro/public/assets/images/avatar-sketch.svg.

To change the drawing, edit strokes.toml and run from the repo root:

    scripts/avatar/avatar_svg.py

Then, in astro/, run `npm run og:card` (the link-preview card shows the avatar) and
`npm run test:visual:update`.

Progress goes to stderr. Exit status: 0 done, 1 failed, 2 usage error.
"""

from __future__ import annotations

import argparse
import math
import sys
import tomllib
from dataclasses import dataclass, replace
from itertools import pairwise
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Sequence

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
BASE_PATH = HERE / "base.svg"
STROKES_PATH = HERE / "strokes.toml"
OUT_PATH = REPO_ROOT / "astro/public/assets/images/avatar-sketch.svg"

INK = "#3b3a36"
WIDTH, HEIGHT = 1942, 1560
BASE_HEIGHT = 1426  # base.svg stops here; the thawb goes on below it
BASE_VIEW_BOX = f'viewBox="0 0 {WIDTH}.000000 {BASE_HEIGHT}.000000"'

# The beard is drawn in the units of an older drawing, 1200 wide with a margin of 20.
BEARD_TRANSFORM = f"scale({WIDTH / 1200:.5f}) translate(-20 -20)"
BEARD_AXIS_X2 = 1236  # twice the x of the line the beard is mirrored in
JAW_Y = 672  # below this the beard is shortened, a "lift" stroke more than the others
JAW_SCALE, LIFT_SCALE = 0.76, 0.86

BUTTON_RADIUS = 13

Point = tuple[float, float]


@dataclass(frozen=True)
class Stroke:
    """A pen line: `width` wide, its ends narrowed to `head` and `tail` of that."""

    points: list[Point]
    width: float
    head: float
    tail: float
    tags: frozenset[str] = frozenset()


@dataclass(frozen=True)
class Nib:
    """How a stroke becomes an outline: steps between points, and how long its ends taper."""

    steps: int
    tail_length: float
    head_length: float = 0.3


BEARD_NIB = Nib(steps=9, tail_length=0.4)
HAIR_NIB = Nib(steps=6, tail_length=0.55)
THAWB_NIB = Nib(steps=8, tail_length=0.55)


@dataclass(frozen=True)
class Side:
    """How the hair on one side of the head waves and flares."""

    wave: float  # how far a wave swings
    wavelength: float
    phase: float
    outward: int  # -1 to the left, 1 to the right
    flare: float  # how far out the ends reach
    flare_top: float  # where the flare starts
    bump: float  # extra swell half-way down
    root_x: float  # hair near this x stays by the head
    end_y: float  # the outline stops here; the locks carry it on


LEFT = Side(13, 128, 2.6, -1, 48, 610, 20, 575, 985)
RIGHT = Side(11, 124, 0.5, 1, 43, 650, 17, 1350, 975)
OUTLINE_HEAD = 0.5
OUTLINE_TAIL = 0.92
FLARE_BOTTOM = 1010


class DrawingError(Exception):
    """strokes.toml or base.svg is not what this script expects."""


def parse_points(text: str) -> list[Point]:
    """Read "x,y x,y ..."."""
    points: list[Point] = []
    for pair in text.split():
        x, comma, y = pair.partition(",")
        if not comma:
            message = f"not a point: {pair!r}"
            raise DrawingError(message)
        points.append((float(x), float(y)))
    return points


def parse_stroke(text: str) -> Stroke:
    """Read "[TAG ...] WIDTH HEAD TAIL : x,y x,y ..."."""
    pen, colon, points = text.partition(":")
    *tags, width, head, tail = pen.split()
    if not colon or not {"mirror", "lift"}.issuperset(tags):
        message = f"not a stroke: {text!r}"
        raise DrawingError(message)
    return Stroke(parse_points(points), float(width), float(head), float(tail), frozenset(tags))


class Drawing:
    """The strokes file, read with its types checked."""

    def __init__(self, path: Path) -> None:
        """Read the file."""
        self._sections = tomllib.loads(path.read_text(encoding="utf-8"))

    def _value(self, section: str, key: str) -> object:
        try:
            return self._sections[section][key]
        except KeyError as error:
            message = f"{STROKES_PATH.name}: no {key!r} in [{section}]"
            raise DrawingError(message) from error

    def text(self, section: str, key: str) -> str:
        """Return a string."""
        value = self._value(section, key)
        if not isinstance(value, str):
            message = f"{STROKES_PATH.name}: {section}.{key} is not a string"
            raise DrawingError(message)
        return value

    def texts(self, section: str, key: str) -> list[str]:
        """Return a list of strings."""
        value = self._value(section, key)
        if not isinstance(value, list):
            message = f"{STROKES_PATH.name}: {section}.{key} is not a list"
            raise DrawingError(message)
        return [str(item) for item in value]

    def points(self, section: str, key: str) -> list[Point]:
        """Return a run of points."""
        return parse_points(self.text(section, key))

    def strokes(self, section: str, key: str) -> list[Stroke]:
        """Return a list of strokes."""
        return [parse_stroke(text) for text in self.texts(section, key)]


def clamp(value: float) -> float:
    """Keep a value within 0 to 1."""
    return max(0, min(1, value))


def curve(points: Sequence[Point], steps: int) -> list[Point]:
    """Return a smooth line (Catmull-Rom) through the points, `steps` points for each gap."""
    last = len(points) - 1

    def blend(a: float, b: float, c: float, d: float, u: float) -> float:
        return 0.5 * (
            2 * b
            + (c - a) * u
            + (2 * a - 5 * b + 4 * c - d) * u * u
            + (-a + 3 * b - 3 * c + d) * u**3
        )

    line: list[Point] = []
    for i in range(last):
        before, start = points[max(0, i - 1)], points[i]
        end, after = points[i + 1], points[min(last, i + 2)]
        for step in range(steps):
            u = step / steps
            line.append(
                (
                    blend(before[0], start[0], end[0], after[0], u),
                    blend(before[1], start[1], end[1], after[1], u),
                )
            )
    return [*line, points[-1]]


def direction(line: Sequence[Point], i: int) -> Point:
    """Return the unit vector along the line at its point i."""
    x0, y0 = line[max(0, i - 1)]
    x1, y1 = line[min(len(line) - 1, i + 1)]
    length = math.hypot(x1 - x0, y1 - y0) or 1
    return (x1 - x0) / length, (y1 - y0) / length


def closed_path(points: Sequence[Point], digits: int) -> str:
    """Return a filled shape's path data: its first point, then the step to each next one.

    Steps are shorter to write than places. They are taken between the rounded points, so the
    rounding does not add up along the way.
    """
    unit = 10**digits
    grid = [(round(x * unit), round(y * unit)) for x, y in points]
    steps = [(x1 - x0, y1 - y0) for (x0, y0), (x1, y1) in pairwise(grid)]

    def number(value: int) -> str:
        text = f"{value / unit:g}"
        return text.replace("0.", ".", 1) if abs(value) < unit else text

    def pair(x: int, y: int) -> str:
        return f"{number(x)}{'' if y < 0 else ' '}{number(y)}"

    line = " ".join(pair(*step) for step in steps if step != (0, 0))
    return f"M{pair(*grid[0])}l{line.replace(' -', '-')}Z"


def ink(stroke: Stroke, nib: Nib) -> str:
    """Return the outline of a pen stroke, as path data."""
    line = curve(stroke.points, nib.steps)
    left: list[Point] = []
    right: list[Point] = []
    for i, (x, y) in enumerate(line):
        t = i / (len(line) - 1)
        head = stroke.head + (1 - stroke.head) * t / nib.head_length
        tail = stroke.tail + (1 - stroke.tail) * (1 - t) / nib.tail_length
        half = stroke.width * min(1, head, tail) / 2
        dx, dy = direction(line, i)
        left.append((x - dy * half, y + dx * half))
        right.append((x + dy * half, y - dx * half))
    return closed_path(left + right[::-1], 1)


def ink_all(strokes: Sequence[Stroke], nib: Nib) -> str:
    """Return the outlines of several strokes, as one path's data."""
    return "".join(ink(stroke, nib) for stroke in strokes)


def strip(points: Sequence[Point], left: float, right: float) -> str:
    """Return a band along the points, reaching `left` and `right` of them, as path data."""
    line = curve(points, 4)
    one: list[Point] = []
    other: list[Point] = []
    for i, (x, y) in enumerate(line):
        dx, dy = direction(line, i)
        one.append((x + dy * left, y - dx * left))
        other.append((x - dy * right, y + dx * right))
    return closed_path(one + other[::-1], 0)


def place_beard(stroke: Stroke) -> Stroke:
    """Apply a beard stroke's tags, and shorten the beard below the jaw."""

    def place(point: Point) -> Point:
        x, y = point
        if "mirror" in stroke.tags:
            x = BEARD_AXIS_X2 - x
        if "lift" in stroke.tags:
            y = JAW_Y + (y - JAW_Y) * LIFT_SCALE
        return x, (y if y < JAW_Y else JAW_Y + (y - JAW_Y) * JAW_SCALE)

    return replace(stroke, points=[place(point) for point in stroke.points])


def wave(stroke: Stroke, side: Side, index: int) -> Stroke:
    """Wave a hair stroke from below the ear, less towards its end; neighbours lag a little."""

    def shift(y: float) -> float:
        swing = side.wave * clamp((y - 715) / 110) * (1 - 0.65 * clamp((y - 985) / 60))
        lag = 0.22 * (index % 3 - 1)
        return swing * math.sin(2 * math.pi * (y - 715) / side.wavelength + side.phase + lag)

    return replace(stroke, points=[(x + shift(y), y) for x, y in curve(stroke.points, 4)])


def flare(stroke: Stroke, side: Side) -> Stroke:
    """Spread a hair stroke outwards the further down it goes."""

    def spread(point: Point) -> Point:
        x, y = point
        down = clamp((y - side.flare_top) / (FLARE_BOTTOM - side.flare_top))
        swell = side.bump / side.flare * math.pow(math.sin(math.pi * down), 1.2)
        away = clamp(abs(x - side.root_x) / 120)
        out = side.flare * (math.pow(down, 1.4) + swell) * away
        return x + side.outward * out, y + 0.33 * side.flare * down**2 * away

    return replace(stroke, points=[spread(point) for point in stroke.points])


def hair(strokes: Sequence[Stroke], ends: Sequence[Stroke], side: Side) -> list[Stroke]:
    """Return one side's hair: waved, flared, and ending in its locks."""
    outline, *rest = [flare(wave(stroke, side, i), side) for i, stroke in enumerate(strokes)]
    kept: list[Point] = []
    for point in outline.points:
        if point[1] > side.end_y:
            break
        kept.append(point)
    outline = replace(outline, points=kept, head=OUTLINE_HEAD, tail=OUTLINE_TAIL)
    first, *others = ends
    first = replace(first, points=[*kept[-2:], *first.points])
    return [outline, *rest, first, *others]


def hidden_shapes(drawing: Drawing) -> list[str]:
    """Return the parts of the base drawing that the new hair, kufi and thawb replace."""
    return [
        *drawing.texts("hair", "hide"),
        strip(drawing.points("kufi", "rim")[6:34], 11, 14),
        strip(drawing.points("kufi", "band_left")[1:], 7, 4),
        strip(drawing.points("kufi", "band_right")[1:], 4, 7),
        strip(drawing.points("kufi", "edge_left"), 14, 26),
        *drawing.texts("kufi", "hide"),
        strip(drawing.points("kufi", "edge_right"), 12, 20),
        *(strip(parse_points(text), -26, -26) for text in drawing.texts("thawb", "hide")),
    ]


def button(centre: Point) -> str:
    """Return a button: a ring and its stitch."""
    x, y = (f"{value:.0f}" for value in centre)
    return (
        f'<ellipse cx="{x}" cy="{y}" rx="{BUTTON_RADIUS}" ry="{BUTTON_RADIUS - 1}" '
        f'fill="none" stroke="{INK}" stroke-width="7"/>'
        f'<circle cx="{x}" cy="{y}" r="2.8" fill="{INK}"/>'
    )


def draw(base: str, drawing: Drawing) -> str:
    """Return the avatar's SVG."""
    start, end = base.find("<g transform"), base.rfind("</svg>")
    if BASE_VIEW_BOX not in base or start < 0 or end < 0:
        message = f"{BASE_PATH.name} is not the drawing this script was written for"
        raise DrawingError(message)
    opening = base[:start].replace(BASE_VIEW_BOX, f'viewBox="0 0 {WIDTH} {HEIGHT}"')

    kufi_edge, *temples = drawing.strokes("kufi", "strokes")
    head = [
        *hair(drawing.strokes("hair", "left"), drawing.strokes("hair", "left_ends"), LEFT),
        *hair(drawing.strokes("hair", "right"), drawing.strokes("hair", "right_ends"), RIGHT),
        kufi_edge,
        Stroke(drawing.points("kufi", "rim"), 15, 0.7, 0.7),
        Stroke(drawing.points("kufi", "band_left"), 8, 0.8, 0.5),
        Stroke(drawing.points("kufi", "band_right"), 8, 0.7, 0.5),
        *temples,
        *drawing.strokes("thawb", "shoulders"),
    ]
    beard = [place_beard(stroke) for stroke in drawing.strokes("beard", "strokes")]
    thawb = drawing.strokes("thawb", "strokes")

    page = f"M0 0H{WIDTH}V{BASE_HEIGHT}H0Z"
    holes = "".join(f'<path d="{shape}"/>' for shape in hidden_shapes(drawing))
    return "".join(
        [
            opening,
            f'<defs><clipPath id="k"><path clip-rule="evenodd" transform="{BEARD_TRANSFORM}" ',
            f'd="M0 0H1300V1000H0Z{drawing.text("beard", "hide")}"/></clipPath>',
            '<mask id="h" maskUnits="userSpaceOnUse" x="0" y="0" ',
            f'width="{WIDTH}" height="{BASE_HEIGHT}"><path fill="#fff" d="{page}"/>{holes}</mask>',
            '</defs><g mask="url(#h)"><g clip-path="url(#k)">',
            base[start:end].rstrip(),
            f'</g></g><path transform="{BEARD_TRANSFORM}" fill="{INK}" ',
            f'd="{ink_all(beard, BEARD_NIB)}"/>',
            f'<path fill="{INK}" d="{ink_all(head, HAIR_NIB)}"/>',
            f'<path fill="{INK}" d="{ink_all(thawb, THAWB_NIB)}"/>',
            *(button(centre) for centre in drawing.points("thawb", "buttons")),
            "</svg>\n",
        ]
    )


def main(argv: list[str] | None = None) -> int:
    """Run the command line; return the exit status."""
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        allow_abbrev=False,
    )
    parser.parse_args(argv)

    try:
        svg = draw(BASE_PATH.read_text(encoding="utf-8"), Drawing(STROKES_PATH))
    except (DrawingError, ValueError) as error:
        sys.stderr.write(f"avatar_svg: {error}\n")
        return 1
    OUT_PATH.write_text(svg, encoding="utf-8")
    sys.stderr.write(f"{OUT_PATH.relative_to(REPO_ROOT)}: {len(svg)} bytes\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
