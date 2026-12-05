"""Rebuild the five original outdoor textures with Python, NumPy and Pillow."""
from pathlib import Path
import sys
import math
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(sys.argv[1]) if len(sys.argv) == 2 else Path(__file__).resolve().parents[1] / "src/campus/surfaces"
OUT.mkdir(exist_ok=True, parents=True)

def lattice(x, y, field):
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    tx, ty = x-ix, y-iy
    tx, ty = tx*tx*(3-2*tx), ty*ty*(3-2*ty)
    a,b,c,d = (field[(iy+j)%256, (ix+i)%256] for i,j in [(0,0),(1,0),(0,1),(1,1)])
    return ((1-tx)*a+tx*b)*(1-ty)+((1-tx)*c+tx*d)*ty

# Sample a horizontal stratocumulus layer onto a seamless equirectangular sky.
# Only the sun-facing edge receives a warm band. The lower hemisphere is reflected ground.
def sky():
    w,h = 2048,1024
    rng = np.random.default_rng(681)
    field = rng.uniform(size=(256,256)).astype(np.float32)
    lon=(np.arange(w,dtype=np.float32)+.5)/w*2*np.pi-np.pi
    lat=np.pi/2-(np.arange(h,dtype=np.float32)+.5)[:,None]/h*np.pi
    elev=np.sin(lat)
    x,z=np.cos(lat)*np.cos(lon),np.cos(lat)*np.sin(lon)
    horizon=(np.clip(elev/.72,0,1)**.54)
    sun=np.clip(-.68*x+.73*z,0,1)**2.8
    low=np.array([185,177,184])+sun[:,:,None]*np.array([43,5,-23])
    clear=low*(1-horizon[:,:,None])+np.array([93,116,147])*horizon[:,:,None]
    u,v=x/(.20+np.maximum(0,elev))*3.4+18,z/(.20+np.maximum(0,elev))*5.1+93
    warp=lattice(u*.42,v*.42,field)
    u,v=u+1.2*warp,v+1.0*lattice(u*.48+11,v*.48,field)
    def fbm(u,v):
        return sum(weight*lattice(u*freq,v*freq,field) for freq,weight in [(1,.49),(2.04,.255),(4.16,.14),(8.2,.073),(16.8,.032),(35,.01)])
    coverage=fbm(u,v)
    shade=fbm(u-.10,v+.12)-coverage
    mask=np.clip((coverage-.29)/.44,0,1)
    cloud=np.array([101,111,132])+(horizon*.24+(.57-coverage)*1.8+np.clip(shade,-.14,.12)*1.9)[:,:,None]*np.array([56,50,47])
    cloud+=sun[:,:,None]*np.array([34,14,6])*(1-.6*horizon[:,:,None])
    mist=np.clip(elev/.20,0,1)**.7
    opacity=mask*(.39+.57*mist)
    rgb=clear*(1-opacity[:,:,None])+cloud*opacity[:,:,None]
    g=np.clip(-elev/.16,0,1)[:,:,None]
    rgb=rgb*(1-g)+np.array([54,62,62])*g
    Image.fromarray(np.uint8(np.clip(rgb,0,255))).save(OUT/"overcast-dusk.jpg",quality=91,optimize=True)

def twig():
    # A branching spray with slightly curled deciduous leaves. Its alpha cutout
    # is instanced on intersecting cards attached to three-dimensional timber.
    scale=2
    size=256*scale
    image=Image.new("RGBA",(size,size))
    d=ImageDraw.Draw(image)
    rng=random.Random(7218)
    def points(ps):
        return [(round((138+(x-128)*.80)*scale),round(y*scale)) for x,y in ps]
    def leaf(x,y,angle,rad,lum):
        angle+=rng.uniform(-.52,.52)
        tip=(x+rad*math.cos(angle),y+rad*math.sin(angle))
        normal=(-math.sin(angle),math.cos(angle))
        mid=((x+tip[0])/2,(y+tip[1])/2)
        breadth=rad*rng.uniform(.19,.30)
        left=(mid[0]+breadth*normal[0],mid[1]+breadth*normal[1])
        right=(mid[0]-breadth*normal[0],mid[1]-breadth*normal[1])
        lum+=rng.uniform(-.13,.15)
        lum=max(.15,min(1,lum))
        color=(int(47+82*lum),int(67+84*lum),int(32+56*lum),255)
        d.polygon(points([(x,y),left,tip,right]),fill=color)
        lighter=tuple(min(255,c+8) for c in color[:3])+(255,)
        d.polygon(points([(x,y),left,tip]),fill=lighter)
    def branch(x,y,length,angle,level):
        bend=rng.uniform(-.40,.40)
        cx,cy=x,y
        for i in range(1,6):
            a=angle+bend*i/5
            nx,ny=cx+length*math.cos(a)/5,cy+length*math.sin(a)/5
            stroke=max(1,round((level*.45+.3)*scale))
            d.line(points([(cx,cy),(nx,ny)]),fill=(83,78,54,255),width=stroke)
            if level and i in ((2,3,5) if level>1 else (2,5)):
                shift=(-1 if i%2 else 1)*rng.uniform(.23,1.00)
                branch(nx,ny,length*rng.uniform(.49,.71),a+shift,level-1)
            if level<=1:
                for sign in (-1,1):
                    leaf(nx,ny,a+sign*rng.uniform(.65,1.7),rng.uniform(5.6,13.4),
                         .46+.28*(1-ny/250)+rng.uniform(-.1,.13))
            cx,cy=nx,ny
    # Leave sky gaps between the lateral shoots of the C144–147 young trees.
    # The branch starts at the bottom centre of each instanced foliage card.
    for x,y,a,l in [(126,248,-1.61,109),(128,215,-2.06,92),(127,216,-1.12,102)]:
        branch(x,y,l,a,3)
    image.resize((256,256),Image.Resampling.LANCZOS).save(OUT/"deciduous-spray.png",optimize=True)

def grounds():
    size=512
    rng=np.random.default_rng(314)
    yy,xx=np.mgrid[0:size,0:size]
    key=rng.random((256,256))
    def tile(freq):
        # Periodic lattice at exact integer frequencies.
        small=np.tile(key[:freq,:freq],(256//freq,256//freq))
        return lattice(xx/size*freq,yy/size*freq,small)
    wide=tile(4);mid=tile(16); fine=tile(64)
    grain=rng.normal(0,1,(size,size))
    field=(wide-.5)*14+(mid-.5)*9+(fine-.5)*6+grain*3.7
    stone=np.stack([167+field,163+field,155+field],2)
    for row in range(8):
        oy=row*64
        for col in range(-1,5):
            ox=col*128+(row%2)*64
            mask=(xx>=ox)&(xx<ox+128)&(yy>=oy)&(yy<oy+64)
            stone[mask]+=rng.uniform(-7,7)
            seam=mask&(((xx-ox)<2)|((yy-oy)<2))
            stone[seam]*=.71
            stone[mask&(((xx-ox)==2)|((yy-oy)==2))]+=3
    Image.fromarray(np.uint8(np.clip(stone,0,255))).save(OUT/"flamed-granite.jpg",quality=92)
    grass=np.stack([76+field,90+field*1.12,59+field*.8],2)
    turf=Image.fromarray(np.uint8(np.clip(grass,0,255)));draw=ImageDraw.Draw(turf)
    for _ in range(26000):
        x,y=rng.integers(0,size,2)
        l=int(rng.integers(-13,19));color=(79+l,93+l,60+l)
        draw.line([(x,y),(x+int(rng.integers(-2,3)),y-int(rng.integers(2,7)))],fill=color,width=1)
    turf.save(OUT/"turf.jpg",quality=90)
    asphalt=((wide-.5)*13+(mid-.5)*9+(fine-.5)*8+grain*9)
    lane=np.stack([88+asphalt,91+asphalt,90+asphalt],2)
    Image.fromarray(np.uint8(np.clip(lane,0,255))).save(OUT/"asphalt.jpg",quality=90)

if __name__=="__main__":
    sky()
    twig()
    grounds()
