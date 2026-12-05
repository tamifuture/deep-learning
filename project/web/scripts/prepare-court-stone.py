"""Prepare the 2.3 m Granite Tile CC0 survey for the Zhuoyue court."""
from pathlib import Path
import argparse
import hashlib
import numpy as np
from PIL import Image

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('source',type=Path)
parser.add_argument('--out',type=Path,default=Path(__file__).resolve().parents[1]/'src/campus/surfaces')
args=parser.parse_args()

def channel(role,digest):
    path=args.source/f'granite_tile-{role}.jpg'
    if hashlib.sha256(path.read_bytes()).hexdigest()!=digest:
        raise ValueError(f'Expected the registered 1K scan for {role}')
    return np.asarray(Image.open(path).convert('RGB'),dtype='f')/255.

color=channel('Diffuse','9df48b66055588708d446e69f37ea6146b8d5d3df54cd1ff088ec688acdca95c')
normal=channel('nor_gl','bb9a122e0a1171c52458fc9ac82f588f4e100f1f7b461cc15028bed1c63fe961')
rough=channel('Rough','0bb28aebdb75b850714f936bfb180ffcbb6607342f925ad27f0bfcb5a31ca8de')
# Registered pixels represent dark granite. Calibrate the mineral brightness
# to a middle-grey plaza stone while keeping photographic salt/vein contrast.
color=(color*1.68-.012)*np.array([1.012,1.,.972])
Image.fromarray(np.uint8(255*color.clip(0,1)+.5)).save(args.out/'court-granite.jpg',quality=93,optimize=True)
packed=np.dstack([normal[:,:,:2],rough[:,:,0]])
Image.fromarray(np.uint8(255*packed+.5)).save(args.out/'court-granite-relief.webp',quality=94,method=6)
