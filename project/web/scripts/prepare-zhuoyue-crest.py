"""Bake the official vector seal in the dark and gilt finish visible on R012."""
import argparse
import hashlib
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pymupdf
from PIL import Image, ImageFilter

ZIP_SHA256 = "15bbf3c5c80d5ad8c0098ee1b25627d5cb451f173bff7af11172acbe467b53d4"
SURFACES = Path(__file__).resolve().parents[1] / "src/campus/surfaces"


def prepare(archive, output):
    if hashlib.sha256(archive.read_bytes()).hexdigest() != ZIP_SHA256:
        raise ValueError("The input must be the 2022 IMU news office logo-combination ZIP")
    with ZipFile(archive) as package:
        file, = [m for m in package.infolist() if m.filename.lower().endswith(".pdf")]
        pdf = pymupdf.open(stream=package.read(file), filetype="pdf")
    # The standalone seal is the left element on the first landscape sheet.
    # The original glyphs are all filled vector contours in a single ink colour.
    page = pdf[0]
    bounds = pymupdf.Rect()
    for path in page.get_drawings():
        if path["rect"].x1 < 360:
            bounds.include_rect(path["rect"])
    raster = page.get_pixmap(matrix=pymupdf.Matrix(16, 16), clip=bounds, alpha=True)
    coverage = Image.frombytes("RGBA", (raster.width, raster.height), raster.samples).getchannel("A")
    coverage = coverage.resize((1024, 1024), Image.Resampling.LANCZOS)
    ink = np.asarray(coverage, dtype=float)[:, :, None] / 255
    # The source's positive ink is gilded on the plaque, including the central
    # field. Diffuse colour has no photographed lighting, weather or shadows.
    gold = np.array([216, 191, 129])
    enamel = np.array([59, 56, 48])
    colour = enamel * (1 - ink) + gold * ink
    output.mkdir(exist_ok=True, parents=True)
    Image.fromarray(colour.round().astype("uint8")).save(output/"imu-crest-colour.png", optimize=True)
    relief = np.asarray(coverage.filter(ImageFilter.GaussianBlur(.85)))
    mask = ink[:, :, 0]
    roughness = 150 - 37 * mask
    metallic = 24 + 78 * mask
    finish = np.stack((relief, roughness, metallic), axis=-1)
    Image.fromarray(finish.round().astype("uint8")).save(output/"imu-crest-finish.png", optimize=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("official_zip", type=Path)
    parser.add_argument("--out", type=Path, default=SURFACES)
    args = parser.parse_args()
    prepare(args.official_zip, args.out)
