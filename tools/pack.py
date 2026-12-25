"""Turn raw PixelLab downloads into the pictures in assets/. Needs Pillow (pip install pillow).

    python tools/pack.py <folder with raw downloads> [output folder, default assets/]

Name each file after its asset, for example:
    soul.png + soul.json    a character's spritesheet and its data (both are in PixelLab's spritesheet zip)
    tiles.png + tiles.json  a top-down tileset and its metadata
    tower.png               anything else: only the empty border is cut off

Existing pictures with the same name are overwritten. The sheet format is described in HANDOFF.md.
"""
import json
import sys
from pathlib import Path
from PIL import Image

FEET = 4  # empty pixels below the feet
WALK = 8  # walk frames per direction


def character(name, im, sheet):
    dirs = ["south", "south-east", "east", "north-east", "north"] if name == "hero" else ["south", "east", "north"]
    cw, ch = sheet["cell_size"]["width"], sheet["cell_size"]["height"]
    cell = lambda row, col: im.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))
    still = sheet["rows"][0]["directions"]
    walks = {r["direction"]: r for r in sheet["rows"][1:] if r["animation"] == "walk"}
    rows = []
    for d in dirs:
        idle, walk = cell(0, still.index(d)), walks.get(d)
        if walk:
            n = walk["frame_count"]
            cols = [i * n // WALK for i in range(WALK)] if n < WALK else range(n - WALK, n)
            rows.append([idle] + [cell(walk["row"], c) for c in cols])
        else:
            print(f"  {name}: no walk facing {d}, using the still picture")
            rows.append([idle] * (WALK + 1))
    # One ground line and one cell size for the whole sheet, so nothing jumps between frames
    feet = rows[0][0].getbbox()[3]
    boxes = [f.getbbox() for r in rows for f in r]
    half = int(max(max(cw / 2 - b[0], b[2] - cw / 2) for b in boxes)) + 1
    top = min(b[1] for b in boxes)
    w, h = half * 2, feet - top + FEET
    out = Image.new("RGBA", (w * (WALK + 1), h * len(rows)))
    for y, r in enumerate(rows):
        for x, f in enumerate(r):
            out.paste(f.crop((cw // 2 - half, top, cw // 2 + half, feet + FEET)), (x * w, y * h))
    return out


def tileset(im, tiles):
    out, seen = Image.new("RGBA", (16 * 32, 32)), set()
    for t in tiles:
        i = sum(v for k, v in (("NW", 8), ("NE", 4), ("SW", 2), ("SE", 1)) if t["corners"][k] == "upper")
        x, y = t["bounding_box"]["x"], t["bounding_box"]["y"]
        out.paste(im.crop((x, y, x + 32, y + 32)), (i * 32, 0))
        seen.add(i)
    assert seen == set(range(16)), f"tileset is incomplete, found only {sorted(seen)}"
    return out


if len(sys.argv) not in (2, 3):
    sys.exit(__doc__)
raw = Path(sys.argv[1])
target = Path(sys.argv[2]) if len(sys.argv) == 3 else Path(__file__).parent.parent / "assets"
pictures = sorted(raw.glob("*.png"))
if not pictures:
    sys.exit(f"No .png files in {raw}")
for png in pictures:
    im, info = Image.open(png).convert("RGBA"), png.with_suffix(".json")
    data = json.loads(info.read_text(encoding="utf-8")) if info.exists() else {}
    if "spritesheet" in data:
        out = character(png.stem, im, data["spritesheet"])
    elif "tileset_data" in data:
        out = tileset(im, data["tileset_data"]["tiles"])
    else:
        out = im.crop(im.getbbox())
    out.save(target / png.name)
    print(png.name, out.size)
