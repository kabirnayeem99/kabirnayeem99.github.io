#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "fonttools>=4.50",
#   "brotli>=1.1",
#   "skia-pathops>=0.8",
#   "uharfbuzz>=0.39",
#   "typing-extensions>=4.12",
# ]
# ///
"""Give the Arabic part of the site's hand plain Urdu letters.

Takes scripts/fonts/hand-arabic-base.woff2, draws the letters of
scripts/fonts/urdu_forms.toml with one pen and writes
astro/public/assets/fonts/hand-arabic.woff2. The new letters are used only in text marked
lang="ur"; Arabic text keeps the letters it had, and gains the alef wasla it lacked.

To change a letter, edit urdu_forms.toml and run from the repo root:

    scripts/fonts/urdu_forms.py

Then run watermark_svgs.py and salam_svg.py, which draw words with this font, and
`npm run test:visual:update` in astro/.

Progress goes to stderr. Exit status: 0 done, 1 failed, 2 usage error.
"""

from __future__ import annotations

import argparse
import copy
import re
import sys
import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Literal

import pathops
from fontTools.otlLib import builder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables.otBase import BaseTable
from watermark_svgs import FONT_PATH, REPO_ROOT

if TYPE_CHECKING:
    from collections.abc import Iterator, Sequence

    from fontTools.ttLib.tables._g_l_y_f import Glyph

HERE = Path(__file__).resolve().parent
BASE_PATH = HERE / "hand-arabic-base.woff2"
FORMS_PATH = HERE / "urdu_forms.toml"

PEN_WIDTH = 60
MITER_LIMIT = 4
CURVE_ERROR = 0.8  # how far a quadratic outline may stray from the cubic one, in font units
MARK_SIZE = 260  # a contour smaller than this both ways is a dot, a hamza or a small tah
MARK_GAP = 20  # the least room between a letter and its harakat

# The base font's lookups for each form of a letter.
ISOLATED, FINAL, INITIAL, MEDIAL = 43, 57, 42, 46

MARK_TO_BASE = 4  # the GPOS lookup type that places harakat on letters

ALEF_WASLA = 0x0671
YEH_BARREE = "uni06D2"
HEH = "uni06C1"

# Letters with a new isolated and a new final form.
LETTERS = {
    "uni06BA": "ur.noonghunna",
    "uni0646": "ur.noon",
    "uni06CC": "ur.yeh",
    "uni0649": "ur.yeh",
    "uni0626": "ur.yehhamza",
    "uni0628": "ur.beh",
    "uni067E": "ur.peh",
    "uni062A": "ur.teh",
    "uni062B": "ur.theh",
    "uni0679": "ur.tteh",
    "uni0644": "ur.lam",
    "uni0641": "ur.feh",
    "uni0642": "ur.qaf",
    "uni0633": "ur.seen",
    "uni0634": "ur.sheen",
    "uni0635": "ur.sad",
    "uni0636": "ur.dad",
    HEH: "ur.heh",
    "uni06C2": "ur.hehhamza",
    "uni06C3": "ur.tehmarbuta",
    "uni0629": "ur.tehmarbuta",
    "uni06D5": "ur.heh",
    "uni06C0": "ur.hehhamza",
    YEH_BARREE: "ur.yehbarree",
    "uni06D3": "ur.yehbarreehamza",
}
# Letters whose isolated form was fine.
FINAL_ONLY = {"uni062F": "ur.dal.fina", "uni0630": "ur.thal.fina", "uni0688": "ur.ddal.fina"}

# Initial kaf and gaf: the raised arm leans over the space before the word, so it gets room.
KAF_FORMS = (
    *(202, 203, 204, 244, 245, 246, 540, 542, 544, 546, 548),
    *(550, 552, 554, 556, 557, 559, 654),
)
KAF_OVERHANG = 120  # how far the arm may lean out before room is added

LayoutTag = Literal["GSUB", "GPOS"]
Contour = list[tuple[str, tuple[tuple[float, float], ...]]]


class FormsError(Exception):
    """urdu_forms.toml or the base font is not what this script expects."""


@dataclass(frozen=True)
class Form:
    """One letter shape, as urdu_forms.toml describes it."""

    name: str
    advance: int
    strokes: list[str]
    like: str
    outline: str | None
    marks: tuple[str, int, int] | None


def read_forms(path: Path) -> list[Form]:
    """Read the letter shapes."""
    forms: list[Form] = []
    for entry in tomllib.loads(path.read_text(encoding="utf-8"))["glyph"]:
        marks = entry.get("marks")
        outline = entry.get("outline")
        forms.append(
            Form(
                name=str(entry["name"]),
                advance=int(entry["advance"]),
                strokes=[str(stroke) for stroke in entry["strokes"]],
                like=str(entry["like"]),
                outline=None if outline is None else str(outline),
                marks=None
                if marks is None
                else (str(marks["of"]), int(marks["x"]), int(marks["y"])),
            )
        )
    return forms


def contours(font: TTFont, name: str) -> list[Contour]:
    """Return a glyph's outline, one list of pen calls for each contour."""
    glyphs = font.getGlyphSet()
    pen = DecomposingRecordingPen(glyphs)
    glyphs[name].draw(pen)
    found: list[Contour] = []
    current: Contour = []
    for operator, operands in pen.value:
        current.append((operator, operands))
        if operator in {"closePath", "endPath"}:
            found.append(current)
            current = []
    return found


def replay(contour: Contour, pen: BoundsPen | TransformPen) -> None:
    """Draw a contour with another pen."""
    for operator, operands in contour:
        getattr(pen, operator)(*operands)


def bounds(contour: Contour) -> tuple[float, float, float, float]:
    """Return a contour's box: x and y of its lower left, then of its upper right."""
    pen = BoundsPen(None)
    replay(contour, pen)
    if pen.bounds is None:
        message = "an empty contour"
        raise FormsError(message)
    x_min, y_min, x_max, y_max = (float(n) for n in pen.bounds)
    return x_min, y_min, x_max, y_max


def marks_of(font: TTFont, name: str, x: int, y: int) -> list[tuple[Contour, float, float]]:
    """Return a glyph's dots, hamza or tah, with the shift that centres them on (x, y)."""
    small: list[Contour] = []
    boxes: list[tuple[float, float, float, float]] = []
    for contour in contours(font, name):
        box = bounds(contour)
        if box[2] - box[0] < MARK_SIZE and box[3] - box[1] < MARK_SIZE:
            small.append(contour)
            boxes.append(box)
    if not small:
        message = f"{name} has no marks to take"
        raise FormsError(message)
    middle_x = (min(box[0] for box in boxes) + max(box[2] for box in boxes)) / 2
    middle_y = (min(box[1] for box in boxes) + max(box[3] for box in boxes)) / 2
    return [(contour, x - middle_x, y - middle_y) for contour in small]


def pen_line(stroke: str) -> pathops.Path:
    """Return the outline of a pen drawn along "M x y C ... L ..." ("@N": N units wide)."""
    line, _, width = stroke.partition("@")
    path = pathops.Path()
    pen = path.getPen()
    for command, numbers in re.findall(r"([MCL])([^MCL]*)", line):
        values = [int(number) for number in numbers.split()]
        points = list(zip(values[::2], values[1::2], strict=True))
        if command == "M":
            pen.moveTo(points[0])
            points = points[1:]
        if command == "C":
            for i in range(0, len(points), 3):
                pen.curveTo(*points[i : i + 3])
        else:
            for point in points:
                pen.lineTo(point)
    pen.endPath()
    path.stroke(
        int(width or PEN_WIDTH),
        pathops.LineCap.ROUND_CAP,
        pathops.LineJoin.ROUND_JOIN,
        MITER_LIMIT,
    )
    path.convertConicsToQuads()
    path.simplify(fix_winding=True)
    return path


def draw_form(font: TTFont, form: Form) -> Glyph:
    """Return a form's glyph: its strokes, and what it borrows, merged into one outline."""
    whole = pathops.Path()
    for stroke in form.strokes:
        pen_line(stroke).draw(whole.getPen())
    borrowed: list[tuple[Contour, float, float]] = []
    if form.outline is not None:
        borrowed += [(contour, 0, 0) for contour in contours(font, form.outline)]
    if form.marks is not None:
        borrowed += marks_of(font, *form.marks)
    for contour, dx, dy in borrowed:
        replay(contour, TransformPen(whole.getPen(), (1, 0, 0, 1, dx, dy)))
    whole.simplify(fix_winding=True, clockwise=True)
    pen = TTGlyphPen(None)
    whole.draw(Cu2QuPen(pen, CURVE_ERROR, reverse_direction=False))
    return pen.glyph()


def subtables(font: TTFont, tag: LayoutTag) -> Iterator[tuple[int, BaseTable]]:
    """Yield each subtable of a layout table with its lookup's index, out of any wrapper."""
    for index, lookup in enumerate(font[tag].table.LookupList.Lookup):
        for subtable in lookup.SubTable:
            inner = getattr(subtable, "ExtSubTable", subtable)
            if isinstance(inner, BaseTable):
                yield index, inner


def substitution(font: TTFont, index: int) -> BaseTable:
    """Return the (only) subtable of a substitution lookup of the base font."""
    for found, subtable in subtables(font, "GSUB"):
        if found == index:
            return subtable
    message = f"the base font has no lookup {index}"
    raise FormsError(message)


def substitutes(font: TTFont, index: int) -> dict[str, str]:
    """Return what a substitution lookup of the base font turns each glyph into."""
    subtable = substitution(font, index)
    if hasattr(subtable, "mapping"):
        return {str(glyph): str(form) for glyph, form in subtable.mapping.items()}
    return {str(glyph): str(forms[0]) for glyph, forms in subtable.alternates.items()}


def add_glyphs(font: TTFont, forms: Sequence[Form]) -> None:
    """Put the new letters in the font, each taking harakat where the letter it is like does."""
    glyphs = {form.name: draw_form(font, form) for form in forms}
    font.setGlyphOrder([*font.getGlyphOrder(), *glyphs])
    outlines, metrics = font["glyf"], font["hmtx"]
    classes = font["GDEF"].table.GlyphClassDef.classDefs
    for form in forms:
        glyph = glyphs[form.name]
        outlines.glyphs[form.name] = glyph
        glyph.recalcBounds(outlines)
        metrics[form.name] = (form.advance, glyph.xMin)
        classes[form.name] = 1  # a base letter
    outlines.glyphOrder = font.getGlyphOrder()
    font["maxp"].numGlyphs = len(font.getGlyphOrder())

    for _, table in subtables(font, "GPOS"):
        if table.LookupType != MARK_TO_BASE:
            continue
        for form in forms:
            if form.like in table.BaseCoverage.glyphs:
                anchor_marks(table, form, glyphs[form.name])


def anchor_marks(table: BaseTable, form: Form, glyph: Glyph) -> None:
    """Give a new letter the mark positions of the one it is like, moved clear of its ink."""
    index = table.BaseCoverage.glyphs.index(form.like)
    record = copy.deepcopy(table.BaseArray.BaseRecord[index])
    for anchor in record.BaseAnchor:
        if anchor is None:
            continue
        anchor.XCoordinate = (glyph.xMin + glyph.xMax) // 2
        if anchor.YCoordinate > 0:
            anchor.YCoordinate = max(anchor.YCoordinate, glyph.yMax + MARK_GAP)
        else:
            anchor.YCoordinate = min(anchor.YCoordinate, glyph.yMin - MARK_GAP)
    table.BaseCoverage.glyphs.append(form.name)
    table.BaseArray.BaseRecord.append(record)
    table.BaseArray.BaseCount = len(table.BaseArray.BaseRecord)


def add_lookup(font: TTFont, tag: LayoutTag, subtable: object) -> int:
    """Append a lookup of one subtable to a layout table; return its index."""
    lookups = font[tag].table.LookupList
    lookups.Lookup.append(builder.buildLookup([subtable]))
    lookups.LookupCount = len(lookups.Lookup)
    return len(lookups.Lookup) - 1


def join_urdu_letters(font: TTFont) -> None:
    """Use the new letters in Urdu text, and the alef wasla in both languages."""
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[ALEF_WASLA] = "ar.alefwasla"
    substitution(font, FINAL).alternates["ar.alefwasla"] = ["ar.alefwasla.fina"]

    heh_yeh = {
        ("ur.heh.init", "ur.yehbarree.fina"): "ur.heh_yehbarree",
        ("ur.heh.medi", "ur.yehbarree.fina"): "ur.heh_yehbarree.fina",
    }
    ligature = add_lookup(font, "GSUB", builder.buildLigatureSubstSubtable(heh_yeh))
    finals = {letter: f"{form}.fina" for letter, form in LETTERS.items()} | FINAL_ONLY
    replaced = {}
    for feature, index, new in (
        ("isol", ISOLATED, LETTERS),
        ("fina", FINAL, finals),
        ("init", INITIAL, {HEH: "ur.heh.init"}),
        ("medi", MEDIAL, {HEH: "ur.heh.medi"}),
    ):
        mapping = substitutes(font, index) | new
        subtable = builder.buildSingleSubstSubtable(mapping)
        replaced[feature] = (index, add_lookup(font, "GSUB", subtable))

    gsub = font["GSUB"].table
    features = gsub.FeatureList.FeatureRecord
    for language in (system.LangSys for system in urdu_systems(font)):
        indexes = []
        for feature_index in language.FeatureIndex:
            record = features[feature_index]
            if record.FeatureTag != "rlig" and record.FeatureTag not in replaced:
                indexes.append(feature_index)
                continue
            record = copy.deepcopy(record)
            lookups = record.Feature.LookupListIndex
            if record.FeatureTag == "rlig":
                lookups = [*sorted(lookups), ligature]
            else:
                old, new_index = replaced[record.FeatureTag]
                lookups = sorted(new_index if lookup == old else lookup for lookup in lookups)
            record.Feature.LookupListIndex = lookups
            record.Feature.LookupCount = len(lookups)
            features.append(record)
            indexes.append(len(features) - 1)
        language.FeatureIndex = indexes
        language.FeatureCount = len(indexes)
    gsub.FeatureList.FeatureCount = len(features)


def urdu_systems(font: TTFont) -> list[BaseTable]:
    """Return the substitution table's Urdu settings (LangSysRecords)."""
    return [
        language
        for script in font["GSUB"].table.ScriptList.ScriptRecord
        if script.ScriptTag == "arab"
        for language in script.Script.LangSysRecord
        if language.LangSysTag == "URD "
    ]


def make_room_for_kaf(font: TTFont) -> None:
    """In Urdu, widen an initial kaf or gaf whose arm would cross the space before the word."""
    order = font.getGlyphOrder()
    room = {}
    for index in KAF_FORMS:
        name = order[index]
        glyph = font["glyf"][name]
        glyph.recalcBounds(font["glyf"])
        over = glyph.xMax - font["hmtx"][name][0] - KAF_OVERHANG
        if over > 0:
            room[name] = builder.buildValue({"XAdvance": over})
    gpos = font["GPOS"].table
    (subtable,) = builder.buildSinglePos(room, font.getReverseGlyphMap())

    record = copy.deepcopy(gpos.FeatureList.FeatureRecord[0])
    record.FeatureTag = "dist"
    record.Feature.FeatureParams = None
    record.Feature.LookupListIndex = [add_lookup(font, "GPOS", subtable)]
    record.Feature.LookupCount = 1
    gpos.FeatureList.FeatureRecord.append(record)
    gpos.FeatureList.FeatureCount = len(gpos.FeatureList.FeatureRecord)

    for script in gpos.ScriptList.ScriptRecord:
        if script.ScriptTag != "arab":
            continue
        default = script.Script.DefaultLangSys
        urdu = copy.deepcopy(urdu_systems(font)[0])
        urdu.LangSys.ReqFeatureIndex = default.ReqFeatureIndex
        urdu.LangSys.FeatureIndex = [*default.FeatureIndex, gpos.FeatureList.FeatureCount - 1]
        urdu.LangSys.FeatureCount = len(urdu.LangSys.FeatureIndex)
        script.Script.LangSysRecord = [urdu]
        script.Script.LangSysCount = 1


def build(base: Path, forms: Sequence[Form]) -> TTFont:
    """Return the base font with the Urdu letters added."""
    font = TTFont(base, recalcTimestamp=False)  # the same input gives the same file
    add_glyphs(font, forms)
    join_urdu_letters(font)
    make_room_for_kaf(font)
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
    except (FormsError, KeyError, ValueError) as error:
        sys.stderr.write(f"urdu_forms: {error}\n")
        return 1
    size = FONT_PATH.stat().st_size
    sys.stderr.write(f"{FONT_PATH.relative_to(REPO_ROOT)}: {len(forms)} letters, {size} bytes\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
