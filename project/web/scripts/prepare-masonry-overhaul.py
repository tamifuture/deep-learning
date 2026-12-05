"""Develop the photographic channels and metric displacement profile of Brick Wall 10."""
import argparse
import base64
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image


HASHES = {
    "Diffuse": "49cf370e73cf3b9d4325ad1b5d84d0093feff05e29d0e545d0ad1f197ff74f61",
    "Displacement": "bcf71e347cee274e39db358bc1fb14d5a91aded26c5a44a485b6cc647f845bde",
    "AO": "f28a7775d22472d39dac7810a1627c3aad6d49295d5d94fa4bcde6bb06469f1e",
    "nor_gl": "8303f532dbe633e6ac10dcbbafd14ffc23d0c3a07de8a399beb5eab3d8491e3e",
    "Rough": "ce8787c9af52f721dd5856a9013e89f260eacc46133abde0e3aaf8a9c87a60e1",
}

STONE = {
    "marble_01": (
        ["3c7805a8988323b46d45d747530b659b4aa46e5bfa0b57c3d21083a403de229d",
         "d5e17ccb2913adbf28fcb781fddf0aa711259ddea6c1c918442f9a3589aa4660",
         "1b970e033856c93ee7390d947da5340e101b489fc8c1463354ea9e6655ce039a"],
        [(36,112,231,222),(359,113,507,220),(8,234,151,341),(166,353,282,502)]),
    "granite_tile_03": (
        ["beba3c0bf8a15c99d5e711ab21ce8573527f5e4ef38498a182cc785ce0c20596",
         "dcc19d681cbf97a1cd4c16eeef0e6a82198d89183860abadb94049ade1216c94",
         "a96689e55c4e08b8a610cd8181134e9f357cc1ac5db62c72d501545a25ef7622"],
        [(10,10,158,158),(185,18,331,165),(350,180,499,329),(184,351,330,499)]),
}


def prepare_stone(source, target):
    colour = Image.new("RGB",(2048,1024))
    relief = Image.new("RGB",(2048,1024))
    for row, (name, (hashes, cuts)) in enumerate(STONE.items()):
        images=[]
        for role, expected in zip(["Diffuse","nor_gl","Rough"],hashes):
            p=source/(name+"-"+role+".jpg")
            if hashlib.sha256(p.read_bytes()).hexdigest()!=expected:
                raise ValueError("Unexpected input "+str(p))
            images.append(Image.open(p).convert("RGB"))
        median=np.median(np.asarray(images[0].resize((128,128))),axis=(0,1))/255
        for col, box in enumerate(cuts):
            channels=[]
            for im in images:
                rect=tuple(round(v*im.width/512) for v in box)
                channels.append(np.asarray(im.crop(rect).resize((512,512),Image.Resampling.LANCZOS)))
            albedo=np.clip(.55*(channels[0]/255/median)**1.55,0,1)
            packed=channels[1].copy()
            packed[:,:,2]=channels[2][:,:,0]
            colour.paste(Image.fromarray(np.uint8(albedo*255+.5)),(col*512,row*512))
            relief.paste(Image.fromarray(packed),(col*512,row*512))
    colour.save(target/'portico-stone-colour.webp',quality=93,method=6)
    relief.save(target/'portico-stone-finish.webp',quality=91,method=6)


def prepare(source, target):
    def read(role, mode="L"):
        p = source / ("clay-" + role + ".jpg")
        if hashlib.sha256(p.read_bytes()).hexdigest() != HASHES[role]:
            raise ValueError("Unexpected Poly Haven input " + role)
        return Image.open(p).convert(mode).resize((2048, 2048), Image.Resampling.LANCZOS)

    colour = np.asarray(read("Diffuse", "RGB"), dtype=np.float32) / 255
    height_image = read("Displacement")
    height = np.asarray(height_image, dtype=np.float32) / 255
    ao = np.asarray(read("AO"), dtype=np.float32) / 255
    # The deep beds in the height scan identify mortar without desaturating
    # pale mineral flecks on the faces. The colour target is the red-brown
    # campus facing under diffuse light, not the much darker donated sample.
    mortar = np.maximum(np.clip((.75 - height) * 3.3, 0, 1),
                        np.clip((.86 - ao) * 3.4, 0, 1))
    med = np.median(colour, axis=(0, 1))
    coat = np.clip(colour / med, .22, 2.7) ** .69 * [.535, .322, .289]
    mineral = np.clip(colour.mean(axis=2) / med.mean(), .45, 2.4) ** .42
    bed = mineral[:, :, None] * [.455, .383, .36]
    coat = coat * (1 - mortar[:, :, None]) + bed * mortar[:, :, None]
    Image.fromarray(np.uint8(np.clip(coat, 0, 1) * 255 + .5)).save(target/'facade-fired-clay.webp', quality=95, method=6)
    slopes = np.array(read("nor_gl", "RGB"))
    slopes[:, :, 2] = np.asarray(read("Rough"))
    Image.fromarray(slopes).save(target/'facade-clay-relief.webp', quality=94, method=6)
    ambient = np.dstack([np.uint8(height*255+.5), np.uint8(ao*255+.5), np.uint8(mortar*255+.5)])
    Image.fromarray(ambient).resize((1024,1024),Image.Resampling.LANCZOS).save(target/'facade-clay-bed.webp', quality=93, method=6)
    profile = height_image.resize((192,192), Image.Resampling.LANCZOS)
    data = {"width":profile.width, "metres":1.9, "samples":base64.b64encode(profile.tobytes()).decode("ascii")}
    (target/'clay-profile.json').write_text(json.dumps(data, separators=(',',':'))+'\n','ascii')


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("--out",type=Path,default=Path(__file__).resolve().parents[1]/"src/campus/surfaces")
    args=parser.parse_args()
    prepare(args.source,args.out)
    prepare_stone(args.source,args.out)
