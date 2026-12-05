"""Pack Poly Haven Asphalt 04 (2k JPG) into one linear RGBA surface map."""
import argparse
import hashlib
from pathlib import Path

from PIL import Image


HASHES = {
    "Diffuse": "e02ac16d23ea97008c2507cf58bfad7c18a3b5933b5bdea14f7f90f33a784976",
    "nor_gl": "16ab393a8e9135ff1f30545bc0bc46b7b7f79da8db881bcb0da22cd12d528257",
    "Rough": "4a5090564b400e481af564f97e2f8ba0db820a61f6b2d50d0cfe92160a7161ab",
}


def prepare(source, output):
    maps = {}
    for name, expected in HASHES.items():
        file = source / (name + ".jpg")
        if hashlib.sha256(file.read_bytes()).hexdigest() != expected:
            raise ValueError(f"Unexpected source for {name}")
        with Image.open(file) as image:
            maps[name] = image.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    normal_x, normal_y, _ = maps["nor_gl"].split()
    channels = (maps["Diffuse"].convert("L"), normal_x, normal_y, maps["Rough"].convert("L"))
    # Preserve independent normal components without WebP chroma subsampling.
    quantized = [band.point(lambda value, q=q: round(value/q)*q)
                 for band, q in zip(channels, (2, 4, 4, 4))]
    Image.merge("RGBA", quantized).save(output, lossless=True, method=6)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[1]
                        / "src/campus/surfaces/crossroad-asphalt.webp")
    args = parser.parse_args()
    prepare(args.source, args.out)
