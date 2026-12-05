"""Tileable, locally authored garden soil with partly decomposed leaf litter."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

rng = np.random.default_rng(43897)
size = 512
palette = np.array([90., 73., 51.])
colour = np.ones((size, size, 3)) * palette
for frequency, weight in [(6, 15), (17, 10), (54, 8), (173, 4), (512, 6)]:
    lattice = rng.normal(0, .72, (frequency, frequency))
    node = np.pad(lattice, ((3, 3), (3, 3)), mode="wrap")
    field = Image.fromarray(node.astype("float32")).resize((size, size), Image.Resampling.BICUBIC,
                                                           box=(3, 3, frequency+3, frequency+3))
    colour += np.asarray(field)[:, :, None] * np.array([1., .93, .78]) * weight
tile = Image.fromarray(np.uint8(np.clip(colour, 0, 255)))
draw = ImageDraw.Draw(tile)
for i in range(1900):
    x,y=rng.random(2)*size
    t=rng.uniform(0,6.283); c,s=np.cos(t),np.sin(t)
    length = rng.uniform(1.5,9.5) if i < 1750 else rng.uniform(8,25)
    width = rng.uniform(.35,2.55)
    shade=rng.uniform(-21,36)
    leaf = tuple(int(v) for v in np.clip(palette+[shade+6,shade*.76,shade*.53],0,255))
    for dx in (0,-size,size):
        for dy in (0,-size,size):
            xx=x+dx; yy=y+dy
            if xx < -length or xx > size+length or yy < -length or yy > size+length: continue
            points=[(xx-length*c*.5,yy-length*s*.5),(xx+width*s,yy-width*c),
                    (xx+length*c*.5,yy+length*s*.5),(xx-width*s,yy+width*c)]
            draw.polygon(points, fill=leaf)
            if length > 12: draw.line((points[0],(xx,yy)), fill=tuple(max(0,v-11) for v in leaf),width=1)
out=Path(__file__).resolve().parents[1]/'src/campus/surfaces/plaza-soil.webp'
tile.save(out,quality=91,method=6)
