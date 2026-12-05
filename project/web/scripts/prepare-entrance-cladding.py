"""Pack Poly Haven Brick Wall 10, 2K JPG maps, for the Zhuoyue pedestrian facade."""
from pathlib import Path
import argparse
import hashlib
import numpy as np
from PIL import Image

HASHES = {
    'Diffuse': '7a01acd1f4ecd0de5e7755bc411e7f43278327513a0712002c2ead3aa24c8444',
    'nor_gl': '8303f532dbe633e6ac10dcbbafd14ffc23d0c3a07de8a399beb5eab3d8491e3e',
    'Rough': 'ce8787c9af52f721dd5856a9013e89f260eacc46133abde0e3aaf8a9c87a60e1',
}


def prepare(source, output):
    def load(channel):
        f = source / ('brick_wall_10-' + channel + '.jpg')
        if hashlib.sha256(f.read_bytes()).hexdigest() != HASHES[channel]:
            raise ValueError(f'Unexpected source for {channel}')
        return np.asarray(Image.open(f).convert('RGB').resize((1024, 1024), Image.Resampling.LANCZOS))
    albedo = load('Diffuse') / 255.0
    # Keep measured within-tile variation and restore the red-brown palette of
    # R012. The source measures the relief, not the real campus masonry.
    median = np.median(albedo,axis=(0,1))
    tint = np.array([.60,.405,.375])
    colour = tint * np.power(np.maximum(.025,albedo)/median, .73)
    output.mkdir(parents=True,exist_ok=True)
    Image.fromarray(np.uint8(np.clip(colour,0,1)*255+.5)).save(output/'facade-fired-clay.webp', quality=91)
    relief = load('nor_gl').copy()
    relief[:,:,2] = load('Rough')[:,:,0]
    Image.fromarray(relief).save(output/'facade-clay-relief.webp',quality=94,method=6)


if __name__ == '__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path)
    p.add_argument('--out',type=Path,default=Path(__file__).resolve().parents[1]/'src/campus/surfaces')
    args=p.parse_args()
    prepare(args.source,args.out)
