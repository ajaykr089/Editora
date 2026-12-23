"""Puts the frames that scenes.mjs took together as a GIF. Needs Pillow.

python3 gif.py frames.json out.gif      frames.json: [[file, milliseconds], ...]
"""
import json
import sys
from collections import Counter

from PIL import Image, ImageChops

frames = [(Image.open(name).convert("RGB"), ms) for name, ms in json.load(open(sys.argv[1]))]

# A frame like the one before it only makes that one last longer.
kept = []
for image, ms in frames:
    if kept and ImageChops.difference(kept[-1][0], image).getbbox() is None:
        kept[-1][1] += ms
    else:
        kept.append([image, ms])

# One palette for the whole film, so colours do not flicker and only what changes is stored. The interface's own flat
# colours (swatches, buttons) get exact entries first: averaging them away turned greens into reds.
flat = Counter()
for image, _ in kept:
    for count, colour in image.getcolors(maxcolors=1 << 24):
        if count >= 60 and max(colour) - min(colour) > 24:
            flat[colour] = max(flat[colour], count)
exact = [colour for colour, _ in flat.most_common(120)]
sample = [image for image, _ in kept[:: max(1, len(kept) // 8)]]
sheet = Image.new("RGB", (sample[0].width, sample[0].height * len(sample)))
for i, image in enumerate(sample):
    sheet.paste(image, (0, i * image.height))
rest = 256 - len(exact)
mixed = sheet.quantize(colors=rest, method=Image.Quantize.MEDIANCUT).getpalette()[: rest * 3]
palette = Image.new("P", (1, 1))
palette.putpalette([part for colour in exact for part in colour] + mixed)
film = [image.quantize(palette=palette, dither=Image.Dither.NONE) for image, _ in kept]
film[0].save(sys.argv[2], save_all=True, append_images=film[1:], duration=[ms for _, ms in kept], loop=0, optimize=False, disposal=1)
