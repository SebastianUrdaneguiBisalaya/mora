"""Regenerate from the editor assets with fonttools 4.60.1 and brotli 1.1.0."""
from pathlib import Path
from shutil import copyfile

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

folder = Path(__file__).resolve().parent
for slug, family in [("dm-sans", "DM Sans"), ("manrope", "Manrope"),
                     ("source-serif-4", "Source Serif 4")]:
    package = folder.parents[2] / "node_modules/@fontsource-variable" / slug
    copyfile(package / "LICENSE", folder / f"{slug}.LICENSE")
    for weight in (400, 500, 600, 700):
        font = TTFont(package / f"files/{slug}-latin-wght-normal.woff2",
                      recalcTimestamp=False)
        font.flavor = None
        instantiateVariableFont(font, {"wght": weight}, inplace=True)
        # Match the CSS alias in usvg and give each PDF subset a distinct name.
        for entry in font["name"].names:
            if entry.nameID in (1, 16):
                entry.string = (family + " Variable").encode(entry.getEncoding())
            if entry.nameID in (4, 6):
                entry.string = f"Mora-{slug}-{weight}".encode(entry.getEncoding())
        font.save(folder / f"{slug}-{weight}.ttf")
