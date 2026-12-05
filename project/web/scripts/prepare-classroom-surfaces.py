"""Prepare metric wood, terrazzo and rain-bead maps for the occupied annex."""
from pathlib import Path
import argparse
import numpy as np
from PIL import Image

OUTPUT = Path(__file__).resolve().parents[1] / "src/campus/surfaces"


def pixels(path, size):
    image = Image.open(path).convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
    return np.asarray(image, dtype=np.float32) / 255


def prepare(cache):
    for source, stem, size in [("oak_veneer_05", "classroom-oak", 1024),
                               ("terrazzo_tiles", "classroom-terrazzo", 1024)]:
        diffuse = pixels(cache / (source + "-Diffuse.jpg"), size)
        roughness = pixels(cache / (source + "-Rough.jpg"), size)[:, :, :1]
        if source == "terrazzo_tiles":
            # Preserve the relative mineral colours and joints of the two-metre
            # scan while shifting its brown matrix to a light school-floor finish.
            value = np.mean(diffuse, axis=2, keepdims=True)
            diffuse = (.65 + (value-np.mean(value))*.59 + (diffuse-value)*.25
                       + np.array([-.016,.004,.013]))
        packed = np.concatenate([diffuse, roughness], axis=2)
        Image.fromarray(np.uint8(np.clip(packed, 0, 1)*255+.5)).save(
            OUTPUT / (stem + ".webp"), quality=88, method=6)


def glass():
    # Ellipsoidal sessile drops and a few draining trails on a vertical pane.
    # The map wraps at both seams, each normal is derived from local thickness.
    h, w = 512, 384
    rows, cols = np.mgrid[0:h, 0:w]
    height = np.zeros((h, w), dtype=np.float32)
    rng = np.random.default_rng(193074)
    for _ in range(360):
        x, y = rng.uniform(0, w), rng.uniform(0, h)
        a = .65 + rng.random()**2.4 * 2.6
        b = a * rng.uniform(.90, 1.4)
        dx = (cols-x+w/2) % w-w/2
        dy = (rows-y+h/2) % h-h/2
        sphere = np.maximum(0, 1-(dx/a)**2-(dy/b)**2)
        height = np.maximum(height, np.sqrt(sphere)*a*.70)
        if a>2.65 and rng.random()<.35:
            dist = rng.uniform(9, 41)
            trail = np.exp(-((dx-.7*np.sin(dy/9))/.75)**2)*np.clip(1+dy/dist, 0, 1)
            height = np.maximum(height, trail*.38*(dy<0))
    sx = (np.roll(height,1,axis=1)-np.roll(height,-1,axis=1))*.5
    sy = (np.roll(height,-1,axis=0)-np.roll(height,1,axis=0))*.5
    denom = np.sqrt(1+sx*sx+sy*sy)
    data = np.stack([128+127*sx/denom,128+127*sy/denom,255*np.clip(height/1.9,0,1)],axis=2)
    Image.fromarray(np.rint(data).astype("uint8")).save(OUTPUT / "glass-rain-normal.png",optimize=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cache",type=Path,help="Directory with Poly Haven 2K JPG Diffuse and Rough maps")
    prepare(parser.parse_args().cache)
    glass()
