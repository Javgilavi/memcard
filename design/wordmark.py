"""Outlines the "memcard" wordmark from a font file, for logo.tsx.

    pip install fonttools brotli
    python design/wordmark.py Outfit-SemiBold.woff2

Prints the viewBox, then the SVG path (font units, y pointing down).
Variable fonts are pinned to weight 600 first.
"""

import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

TEXT = "memcard"
WEIGHT = 600
TRACKING = -0.03  # em

font = TTFont(sys.argv[1])
if "fvar" in font:
    from fontTools.varLib.instancer import instantiateVariableFont

    font = instantiateVariableFont(font, {"wght": WEIGHT})
glyphs = font.getGlyphSet()
cmap = font.getBestCmap()
track = TRACKING * font["head"].unitsPerEm

path = SVGPathPen(glyphs)
bounds = BoundsPen(glyphs)
x = 0
for char in TEXT:
    glyph = glyphs[cmap[ord(char)]]
    glyph.draw(TransformPen(path, (1, 0, 0, -1, x, 0)))
    glyph.draw(TransformPen(bounds, (1, 0, 0, -1, x, 0)))
    x += glyph.width + track

x_min, y_min, x_max, y_max = (round(v) for v in bounds.bounds)
print(f"{x_min} {y_min} {x_max - x_min} {y_max - y_min}")
print(path.getCommands())
