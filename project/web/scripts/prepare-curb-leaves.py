"""Make a compact six-leaf atlas from the CC0 Leaf Set 023 surface scan."""
from pathlib import Path
from urllib.request import Request, urlopen
from PIL import Image
import hashlib,io,sys,zipfile
import numpy as np
from scipy.ndimage import distance_transform_edt
src=Path(sys.argv[1]);web=Path(__file__).resolve().parents[1]
if not src.exists():
    src.parent.mkdir(parents=True,exist_ok=True)
    remote='https://ambientcg.com/get?file=LeafSet023_1K-JPG.zip'
    src.write_bytes(urlopen(Request(remote,headers={'User-Agent':'IMU educational landscape'}),timeout=120).read())
if hashlib.sha256(src.read_bytes()).hexdigest()!='91dd2ce090439b62e00bc674485dfb70b572e584aa51a54e59ab3459b72c43bf':raise ValueError(src)
with zipfile.ZipFile(src) as z:
    def channel(name):
        return Image.open(io.BytesIO(z.read('LeafSet023_1K-JPG_'+name+'.jpg')))
    im=channel('Color').convert('RGBA')
    im.putalpha(channel('Opacity').convert('L'))
    normal=channel('NormalGL').convert('RGB')
out=Image.new('RGBA',(768,256))
relief=Image.new('RGB',out.size,(128,128,255))
boxes=[(24,37,482,296),(537,21,1017,330),(37,372,485,658),(528,383,1017,653),(15,706,499,997),(568,719,999,986)]
for i,box in enumerate(boxes):
    leaf=im.crop(box)
    leaf.thumbnail((249,120),Image.Resampling.LANCZOS)
    offset=(i%3*256+(256-leaf.width)//2,i//3*128+(128-leaf.height)//2)
    out.alpha_composite(leaf,offset)
    relief.paste(normal.crop(box).resize(leaf.size,Image.Resampling.LANCZOS),offset)
a=np.asarray(out).copy()
empty=a[:,:,3]<8
yy,xx=distance_transform_edt(empty,return_distances=False,return_indices=True)
a[:,:,:3][empty]=a[yy[empty],xx[empty],:3]
Image.fromarray(a).save(web/'src/campus/surfaces/curb-leaves.webp',lossless=True,method=6,exact=True)


relief.save(web/'src/campus/surfaces/curb-leaves-normal.webp',quality=87,method=5)
