"""Pack the CC0 granite and plaster measurements for the campus entrance shader."""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image


def pack(source, destination, asset, name):
    def channel(role):
        with Image.open(source / f"{asset}-{role}.jpg") as image:
            if asset == "granite_tile_03":
                # A single uninterrupted stone face in the 1.8 m source scan.
                image = image.crop((54, 114, 310, 370))
            else:
                image = image.resize((512, 512), Image.Resampling.LANCZOS)
            return np.array(image.convert("RGB"), dtype=float) / 255

    albedo = channel("Diffuse") @ [.2126, .7152, .0722]
    # Preserve relative albedo variation independently of the campus base colour.
    albedo = np.clip(.5 + (albedo - np.median(albedo)) * 2.4, 0, 1)
    normals = channel("nor_gl")
    roughness = channel("Rough")[:, :, 0]
    data = np.dstack([albedo, normals[:, :, :2], roughness])
    if asset == "granite_tile_03":
        # Mirror the cropped face seamlessly. Reverse the corresponding
        # tangent-space normal component in each mirrored direction.
        right = data[:, ::-1].copy()
        right[:, :, 1] = 1 - right[:, :, 1]
        top = np.concatenate([data, right], axis=1)
        bottom = top[::-1].copy()
        bottom[:, :, 2] = 1 - bottom[:, :, 2]
        data = np.concatenate([top, bottom], axis=0)
    Image.fromarray(np.uint8(255 * data + .5)).save(destination / name, quality=91, method=6)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[1]/"src/campus/surfaces")
    args = parser.parse_args()
    pack(args.source, args.out, "granite_tile_03", "entry-granite.webp")
    pack(args.source, args.out, "white_plaster_02", "soffit-plaster.webp")
