"""Rebuild the forecourt's cutout atlases and tiled bark. Supply an optional cache directory.
Sources: ambientCG Leaf Set 005 / Foliage 003, Poly Haven Chinese Hackberry Bark / Brown Mud Leaves 01 (CC0).
"""
import hashlib
import io
import math
import random
import sys
import tempfile
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageOps
from scipy.ndimage import distance_transform_edt

OUT = Path(__file__).resolve().parents[1] / "src/campus/surfaces"
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / "imu-landscape-src"
CACHE.mkdir(exist_ok=True, parents=True)


def source(name, url, digest):
    path = CACHE / name
    if not path.exists():
        req = Request(url, headers={"User-Agent": "IMU campus educational visualization"})
        with urlopen(req, timeout=90) as response:
            path.write_bytes(response.read())
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Unexpected source bytes in " + str(path))
    return data


def masked(name, digest):
    data = source(name + ".zip", "https://ambientcg.com/get?file=" + name + "_1K-JPG.zip", digest)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        def read(channel):
            return Image.open(io.BytesIO(z.read(name + "_1K-JPG_" + channel + ".jpg")))
        image = read("Color").convert("RGBA")
        image.putalpha(read("Opacity").convert("L").point(lambda p: max(0, min(255, (p-22)*255/205))))
    return image


def save_cutout(image, name):
    # Extend edge colours through transparent pixels to preserve green mip edges.
    a = np.asarray(image).copy()
    empty = a[:, :, 3] < 8
    iy, ix = distance_transform_edt(empty, return_distances=False, return_indices=True)
    a[:, :, :3][empty] = a[iy[empty], ix[empty], :3]
    Image.fromarray(a).save(OUT / name, lossless=True, exact=True, method=6)


leaves = masked("LeafSet005", "ac5ceba2e80cae4b829e02dbc61eac0fdf1b538e804b3f73bf9493375ee72d86")
sources = [leaves.crop(box) for box in [(455,50,687,412), (770,35,1007,432)]]
size = 512
atlas = Image.new("RGBA", (size*2, size*2))


def leaf_on(image, root, angle, length, width, rng, brightness):
    # Rotate the scanned leaf around its actual base, preserving the stem attachment.
    leaf = rng.choice(sources).resize((max(2, round(width)), max(3, round(length))), Image.Resampling.LANCZOS)
    if rng.random() < .48:
        leaf = ImageOps.mirror(leaf)
    leaf = ImageEnhance.Brightness(leaf).enhance(brightness)
    pad = math.ceil(max(width, length)*1.1)
    tile = Image.new("RGBA", (2*pad, 2*pad))
    tile.alpha_composite(leaf, (pad - leaf.width//2, pad - leaf.height + 2))
    tile = tile.rotate(-math.degrees(angle), Image.Resampling.BICUBIC)
    image.alpha_composite(tile, (round(root[0])-pad, round(root[1])-pad))


for k in range(4):
    rng = random.Random(518 + k*581)
    img = Image.new("RGBA", (size, size))
    d = ImageDraw.Draw(img)
    line = []
    lean = rng.uniform(-59, 53)
    for i in range(25):
        t = i/24
        line.append((256 + lean*t + 18*math.sin(math.pi*t*1.5+k)*t, 500 - t*451))
    for i in range(24):
        d.line(line[i:i+2], fill=(103,100,61,255), width=round(1+3.6*(1-i/24)))
    for i in range(3,24,2):
        t = i/24
        side = (-1)**(i//2)
        x,y = line[i]
        angle = side*rng.uniform(.69,1.28) + lean/400
        length = (110 + 42*math.sin(t*math.pi) - t*43)*rng.uniform(.85,1.18)
        end = (x+math.sin(angle)*length, y-math.cos(angle)*length)
        d.line([(x,y),end], fill=(115,122,72,255), width=2 if t<.7 else 1)
        for q in range(1,rng.choice([4,5,6])):
            v = q/5
            start = (x+(end[0]-x)*v, y+(end[1]-y)*v)
            tilt = angle + (-1)**q * rng.uniform(.44,.99)
            length_leaf = rng.uniform(45,73)*(1-.16*t)
            leaf_on(img,start,tilt,length_leaf,length_leaf*rng.uniform(.39,.68),rng,rng.uniform(.79,1.23))
        leaf_on(img,end,angle+rng.uniform(-.29,.4),48,27,rng,1)
    leaf_on(img,line[-1],lean/150,39,21,rng,1.10)
    atlas.alpha_composite(img, (k%2*size,k//2*size))
save_cutout(atlas,"garden-leaf-sprays.webp")

# Distant branches collapse below a pixel. A crown lobe keeps irregular sky
# holes even when seen edge-on, using the same scanned leaves as the near tree.
rng=random.Random(89131)
clump=Image.new("RGBA",(512,512))
sprigs=[atlas.crop((i%2*512,i//2*512,(i%2+1)*512,(i//2+1)*512)) for i in range(4)]
for turn in range(235):
    angle=rng.uniform(-math.pi,math.pi)
    radius=math.sqrt(rng.random())*(147+18*math.sin(angle*3+.7)+10*math.sin(angle*7))
    x=256+math.sin(angle)*radius
    y=270-math.cos(angle)*radius*.92
    length=round(rng.uniform(57,100)*(1-.14*radius/160))
    blade=rng.choice(sprigs).resize((length,length),Image.Resampling.LANCZOS)
    blade=ImageEnhance.Brightness(blade).enhance(rng.uniform(.76,1.19)*(.94-.20*(y-256)/170))
    patch=Image.new("RGBA",(2*length,2*length))
    patch.alpha_composite(blade,(length//2,2))
    patch=patch.rotate(-math.degrees(angle+rng.uniform(-.9,.9)),Image.Resampling.BICUBIC)
    clump.alpha_composite(patch,(round(x)-length,round(y)-length))
save_cutout(clump,"garden-canopy.webp")

grass = masked("Foliage003","f31f8e3b57f4d967fc2fadf5fb9cf9ff7841554c6911caaa3d077cdfc392907e")
ground = Image.new("RGBA",(512,512))
for i in range(2):
    # Three tips of differently bent grass share the ground point.
    tile=Image.new("RGBA",(256,256)); rng=random.Random(701+i)
    for j in range(3):
        col=[1,2,3][(j+i)%3]
        blade=grass.crop((col*256,100,(col+1)*256,850))
        blade=blade.crop(blade.getbbox()).resize((95,227-j*21),Image.Resampling.LANCZOS)
        if j%2: blade=ImageOps.mirror(blade)
        tile.alpha_composite(blade,(j*34+37,249-blade.height))
    ground.alpha_composite(tile,(i*256,0))
for i in range(2):
    rng=random.Random(106+97*i)
    tile=Image.new("RGBA",(256,256))
    for j in range(10):
        ang=j*2.4+rng.uniform(-.24,.24)
        length=rng.uniform(62,116)
        leaf_on(tile,(128,128),ang,length,length*rng.uniform(.25,.52),rng,rng.uniform(.78,1.12))
    ground.alpha_composite(tile,(i*256,256))
save_cutout(ground, "garden-herbs.webp")

for asset, target, name, channel, digest in [
    ("chinese_hackberry_bark","bark","Diffuse","diff","dea0ece8e153a614331f51291eefdee71b8f5948395eecb40ffcd9aa67016913"),
    ("chinese_hackberry_bark","bark","nor_gl","nor_gl","ae3f3ebb2fc36dd7eb714e78657c3f1bf1e7a67a921675cda2fd808c00fc0706"),
    ("brown_mud_leaves_01","earth","brown_mud_leaves_01_diff","diff","c598c555f13cd5328409fd5e2a45496a26e319e52299e3959042f1449c2f1b06"),
    ("brown_mud_leaves_01","earth","brown_mud_leaves_01_nor_gl","nor_gl","8dd5166ddcc293cefd331d491ce6b9162bc9202ddd999ac1e4141697560d38e0")
]:
    url=f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{asset}_{channel}_1k.jpg"
    tex=Image.open(io.BytesIO(source(name+".jpg",url,digest))).convert("RGB")
    tex.thumbnail((768,768),Image.Resampling.LANCZOS)
    tex.save(OUT/("garden-"+target+"-"+channel+".webp"),quality=85,method=6)
