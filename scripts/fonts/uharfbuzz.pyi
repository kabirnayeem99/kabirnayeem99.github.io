# The parts of uharfbuzz (a compiled module that ships no stubs) that watermark_svgs.py,
# salam_svg.py and the tests use.

class Face:
    upem: int
    def __init__(self, blob: bytes) -> None: ...

class Font:
    face: Face
    def __init__(self, face: Face) -> None: ...

class GlyphInfo:
    codepoint: int

class GlyphPosition:
    x_advance: int
    x_offset: int
    y_offset: int

class Buffer:
    language: str
    glyph_infos: list[GlyphInfo]
    glyph_positions: list[GlyphPosition]
    def add_str(self, text: str) -> None: ...
    def guess_segment_properties(self) -> None: ...

def shape(font: Font, buffer: Buffer, features: dict[str, bool]) -> None: ...
