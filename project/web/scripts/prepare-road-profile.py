"""Pack the 2K photographic core-road channels, all registered to the same 4.04 m scan."""
from pathlib import Path
import argparse
import hashlib
from urllib.request import Request, urlopen
from PIL import Image, ImageOps

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('scan',type=Path)
parser.add_argument('cache',type=Path)
args=parser.parse_args()
out=Path(__file__).resolve().parents[1]/'src/campus/surfaces'
names=['Diffuse','nor_gl','Rough']
registered=['e02ac16d23ea97008c2507cf58bfad7c18a3b5933b5bdea14f7f90f33a784976',
            '16ab393a8e9135ff1f30545bc0bc46b7b7f79da8db881bcb0da22cd12d528257',
            '4a5090564b400e481af564f97e2f8ba0db820a61f6b2d50d0cfe92160a7161ab']
channels=[]
for n,sha in zip(names,registered,strict=True):
    src=args.scan/(n+'.jpg')
    if not src.exists():
        args.scan.mkdir(parents=True,exist_ok=True)
        suffix={'Diffuse':'diff','nor_gl':'nor_gl','Rough':'rough'}[n]
        url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/asphalt_04/asphalt_04_'+suffix+'_2k.jpg'
        src.write_bytes(urlopen(Request(url,headers={'User-Agent':'IMU educational landscape'}),timeout=90).read())
    if hashlib.sha256(src.read_bytes()).hexdigest()!=sha: raise ValueError(n)
    channels.append(Image.open(src).convert('RGB'))
color,normal,rough=channels
src=args.cache/'asphalt_04-disp.jpg'
if not src.exists():
    args.cache.mkdir(parents=True,exist_ok=True)
    url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/asphalt_04/asphalt_04_disp_2k.jpg'
    src.write_bytes(urlopen(Request(url,headers={'User-Agent':'IMU Campus student visualization'}),timeout=90).read())
if hashlib.md5(src.read_bytes()).hexdigest()!='b5eec308b9a246373c254037dc9f4ed5': raise ValueError('height')
height=Image.open(src).convert('L')
# Pack normalized microheight and roughness separately from the ground-colour texture.
# Preserve the original channel range for the lower binder and exposed aggregate.
rock=Image.merge('RGB',(ImageOps.grayscale(color),height,ImageOps.grayscale(rough)))
rock.save(out/'road-aggregate-profile.webp',quality=94,method=6)
normal.save(out/'road-aggregate-normal.webp',quality=93,method=6)
