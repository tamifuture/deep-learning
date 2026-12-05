"""Pack the CC0 Poly Haven Rusty Metal 02 scan for the five road gullies."""
from pathlib import Path
from urllib.request import Request, urlopen
import hashlib,sys
import numpy as np
from PIL import Image
root=Path(sys.argv[1]);out=Path(__file__).resolve().parents[1]/'src/campus/surfaces/drain-iron.webp'
def source(name, sha):
    p=root/(name+'.jpg')
    if not p.exists():
        root.mkdir(parents=True,exist_ok=True)
        suffix={'Diffuse':'diff','nor_gl':'nor_gl','Rough':'rough'}[name]
        url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rusty_metal_02/rusty_metal_02_'+suffix+'_1k.jpg'
        p.write_bytes(urlopen(Request(url,headers={'User-Agent':'IMU educational landscape'}),timeout=90).read())
    if hashlib.sha256(p.read_bytes()).hexdigest()!=sha: raise ValueError(name)
    return np.asarray(Image.open(p).convert('RGB').resize((768,768),Image.Resampling.LANCZOS),dtype='float32')/255
color=source('Diffuse','adaf094391518b6afe787a123942110aa88ef521c844f970b124420f5ed5d3d9')
normal=source('nor_gl','995197a62cac6fbb000e6e6591a3330a3b77ef069c4ac58f505b586b9bdbd97b')
rough=source('Rough','178deb5896232f0498555676e55a3be1d6d197e2211d8d17cb8386a868bfd54a')
oxide=np.clip(.12+(color[:,:,0]-color[:,:,2])*2.35,0,1)
Image.fromarray(np.uint8(255*np.dstack([oxide,normal[:,:,:2],rough[:,:,0]])+.5)).save(out,quality=91,method=6)
