"""Draw a deterministic, open pine branch atlas for the C117 library street."""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw


rng = random.Random(428)
size = 512
factor = 2
image = Image.new("RGBA", (size*factor, size*factor))
draw = ImageDraw.Draw(image)


def stroke(start, end, width, colour):
    draw.line([tuple(round(x*factor) for x in point) for point in (start,end)],
              width=max(round(width*factor),1), fill=colour)


def lerp(a,b,t):
    return (a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t)


def shoot(root, heading, length, bright):
    """Paired fascicles follow a woody shoot with a bare heel and lit tips."""
    dx,dy=math.cos(heading),math.sin(heading)
    tip=(root[0]+dx*length,root[1]+dy*length)
    stroke(root,tip,2.05,(113,99,67))
    pairs=int(length*.84)
    nx,ny=-dy,dx
    # Closely stacked fascicles occlude the heart of a tuft, leaving fine
    # needles and gaps around it. Keep this mesoscopic shape in the mip chain.
    hull=[(root[0]+dx*length*f+nx*length*w,root[1]+dy*length*f+ny*length*w)
          for f,w in [(.13,0),(.39,.11),(.72,.16),(1.10,.04),(1.18,0),(.85,-.13),(.48,-.10)]]
    draw.polygon([(round(x*factor),round(y*factor)) for x,y in hull],fill=(63,77,54))
    for j in range(pairs):
        along=.17+.82*j/pairs
        origin=lerp(root,tip,along)
        for side in [-1,1]:
            s=side*rng.uniform(.10,.38)
            run=length*rng.uniform(.13,.30)*(1-.43*along)
            reach=length*s*(1-.55*along)
            end=(origin[0]+dx*run-dy*reach,origin[1]+dy*run+dx*reach)
            lit=bright+rng.random()*.31+(side>0)*.11
            col=tuple(min(220,round(x+lit*y)) for x,y in [(47,69),(61,80),(42,49)])
            stroke(origin,end,rng.uniform(1.9,3.5),col)
            if j%3==0:
                stroke(lerp(origin,end,.72),end,1.35,tuple(v+10 for v in col))


def leader(t):
    return (259+9*math.sin(4*t)-16*t,501-460*t)


for j in range(24):
    stroke(leader(j/24),leader((j+1)/24),6.0-3.7*j/24,(108,86,61))
for side in [-1,1]:
    for row in range(5):
        t=(row+.57+rng.uniform(-.21,.21))/5.8
        root=leader(t)
        span=(176-93*t)*rng.uniform(.84,1.07)
        fork=(root[0]+side*span*.49,root[1]-span*(.16+row*.014))
        tip=(root[0]+side*span,root[1]-span*rng.uniform(.31,.55))
        stroke(root,fork,3.6-1.6*t,(117,98,70))
        stroke(fork,tip,2.7-1.4*t,(120,107,74))
        for k in range(4):
            along=.24+k*.22+rng.uniform(-.045,.045)
            origin=lerp(fork,tip,along) if k>1 else lerp(root,fork,.38+k*.54)
            length=span*(.34+.22*along)*rng.uniform(.85,1.13)
            # Open forks with broad sky gaps survive minification at 15–30 m.
            a=-rng.uniform(.83,1.32) if k%2==0 else rng.uniform(-.15,.26)
            shoot(origin,a if side>0 else math.pi-a,length,.12+.47*along)
        a=-rng.uniform(.29,.52)
        shoot(tip,a if side>0 else math.pi-a,span*.24,.65)
for k in range(4):
    shoot(leader(.80+.049*k),-math.pi/2+(.43 if k%2 else -.51),49-k*5,.62)
destination=Path(__file__).resolve().parents[1]/"src/campus/surfaces/pine-spray.webp"
image.resize((size,size),Image.Resampling.LANCZOS).save(destination,lossless=True,method=6)

# A tiling close-up of the shaded interior of clipped shrubs. Exterior shoots
# use the existing alpha-cut foliage; this layer supplies leaves between them.
hedge=Image.new("RGB",(size,size),(57,66,43))
draw=ImageDraw.Draw(hedge)
for i in range(2300):
    x,y=rng.uniform(0,size),rng.uniform(0,size)
    a=rng.random()*math.tau; dx,dy=math.cos(a),math.sin(a)
    length=rng.uniform(8,18); width=length*rng.uniform(.21,.34)
    base=rng.uniform(56,116)+i/2300*12
    colour=(round(base*.89),round(base),round(base*.65))
    for ox in (-size,0,size):
        for oy in (-size,0,size):
            cx,cy=x+ox,y+oy
            if cx < -length or cy < -length or cx>size+length or cy>size+length: continue
            ps=[(cx+dx*length*t-dy*width*w,cy+dy*length*t+dx*width*w)
                for t,w in [(-.65,0),(-.30,1),(.14,.86),(.69,0),(.12,-.95),(-.32,-.89)]]
            draw.polygon(ps,fill=colour)
            draw.line([ps[0],ps[3]],fill=tuple(min(255,c+10) for c in colour))
hedge.save(destination.with_name("clipped-hedge.webp"),quality=89,method=6)
