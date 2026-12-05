"""Bake two-port sky visibility and first-bounce floor light for the Zhuoyue soffit."""

import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

WEB = Path(__file__).resolve().parents[1]
# Read the collision piers, beam centres, portal extents and porch lintels from
# the same shell the player walks through. No camera or renderer is required.
extract = """
import {buildBuilding} from './src/campus/building.ts';
const b=buildBuilding(), w=b.windPassage, l=b.landmarks;
const piers=b.solids.filter(q=>q.minX>-23 && q.maxX<23 && q.maxX-q.minX<1.3 && q.minZ>-31 && q.maxZ<6);
const lintels=b.group.children.find(m=>m.name==='box-trim');
const porches=[l.rearPorticoLeft,l.frontPorticoLeft].map(p=>{
  const a=lintels.instanceMatrix.array;
  for(let i=0;i<a.length;i+=16)
    if(Math.abs(a[i+14]-p.z)<.3 && a[i+5]>1.3 && a[i]>35)
      return {z:p.z,width:Math.abs(p.x),lintel:a[i+13]-.5*a[i+5]};
  throw Error('Missing porch lintel');
});
console.log(JSON.stringify({w,piers,porches}));
"""
layout = json.loads(subprocess.check_output(
    ["node", "--input-type=module", "-e", extract], cwd=WEB, text=True
))
passage = layout["w"]
north, south = layout["porches"]
piers = layout["piers"]
assert len(piers) == 30

# Two 208 x 176 charts share the same metric footprint and half-texel convention.
width, rows = 208, 176
half = passage["halfWidth"]
x, z = np.meshgrid(
    np.linspace(-half, half, width, dtype=np.float32),
    np.linspace(north["z"], south["z"], rows, dtype=np.float32),
)
column_rows = {}
for q in piers:
    cz = (q["minZ"] + q["maxZ"]) / 2
    column_rows.setdefault((cz, (q["maxZ"] - q["minZ"])/2), []).append(
        (q["minX"], q["maxX"])
    )


def nearest_column(projected_x, intervals):
    # A vectorized 1-D lookup reduces all 30 silhouettes to four row crossings.
    left = np.array([iv[0] for iv in intervals])
    right = np.array([iv[1] for iv in intervals])
    i = np.searchsorted((left + right) / 2, projected_x)
    a, b = np.maximum(0, i-1), np.minimum(len(left)-1, i)
    return np.minimum(
        np.maximum(left[a]-projected_x, projected_x-right[a]),
        np.maximum(left[b]-projected_x, projected_x-right[b]),
    )


column_rows = [(cz, rz, sorted(ivs)) for (cz, rz), ivs in column_rows.items()]
floor_y = .90 + .15 * np.clip((-22-z)/4, 0, 1)
ceil_y = np.full_like(z, passage["soffit"])
ceil_y[z > 0] = 7.58
ceil_y[z < passage["rearZ"]] = 8.93
for beam in passage["columnZs"]:
    ceil_y[np.abs(z-beam) < .56] -= .32
charts = []
samples = 384
for is_floor in (True, False):
    y = floor_y + .015 if is_floor else ceil_y - .015
    sky = np.zeros((*x.shape, 3), np.float32)
    for i in range(samples):
        # Deterministic cosine-weighted hemisphere, with both portals sharing a sequence.
        r = np.sqrt((i + .5) / samples)
        a = i * (np.pi * (3-np.sqrt(5)))
        dx, dz = r * np.cos(a), r * np.sin(a)
        if abs(dz) < .002:
            continue
        dy = np.sqrt(1-r*r) * (1 if is_floor else -1)
        portal = south if dz > 0 else north
        end = (portal["z"]-z)/dz
        at_end = y + dy*end
        visible = (end >= 0) & (at_end < portal["lintel"]) & (at_end > .65)
        visible &= np.abs(x + dx*end) < portal["width"]
        for edge in (passage["frontZ"], passage["rearZ"]):
            t = (edge-z)/dz
            visible &= (t<=0) | (t>=end) | ((np.abs(x+dx*t)<half) & (y+dy*t<passage["soffit"]))
        for beam in passage["columnZs"]:
            t = (beam-z)/dz
            visible &= (t<=0) | (t>=end) | (y+dy*t<passage["soffit"]-.32)
        for cz, rz, intervals in column_rows:
            t = (cz-z)/dz
            crosses = (t>0) & (t<end)
            if np.any(crosses):
                wx=x[crosses]+dx*t[crosses]
                visible[crosses] &= nearest_column(wx, intervals)>abs(dx/dz)*rz
        sky[:,:,int(dz>0)] += visible
        if not is_floor:
            # A diffuse ceiling sees some light reflected by the lit stone floor.
            t=(floor_y-y)/dy
            px, pz=x+t*dx, z+t*dz
            floor_hit=(t<end) & (np.abs(px)<half) & (pz>=north["z"]) & (pz<=south["z"])
            ix=np.rint((px+half)*(width-1)/(2*half)).astype(int).clip(0,width-1)
            iz=np.rint((pz-north["z"])*(rows-1)/(south["z"]-north["z"])).astype(int).clip(0,rows-1)
            sky[:,:,2]+=floor_hit*charts[0][iz,ix,:2].sum(axis=-1)
    charts.append(sky/samples)

# Vertical receiving faces use a 3D field; four compass directions per height
# retain the different occlusion on the east and west side of the same pier.
# Sample the colour of the registered sky at every exterior hit direction.
daylight=np.asarray(Image.open(WEB/"src/campus/surfaces/rain-break.jpg"),dtype='f')/255.
daylight=np.where(daylight<.04045,daylight/12.92,((daylight+.055)/1.055)**2.4)
x,z=x[::2,::2],z[::2,::2]
floor_light=charts[0][:,:,:2].sum(axis=-1)
volume=[]
for eye_height in (1.06,3.48,5.90,8.32):
    panels=[]
    for nx,nz in ((1,0),(-1,0),(0,1),(0,-1)):
        # A small normal offset moves the receiver off the surface that owns it.
        wx,wz=x+nx*.21,z+nz*.21
        rgb=np.zeros((*x.shape,3),np.float32)
        for i in range(224):
            radius=np.sqrt((i+.5)/224)
            angle=i*np.pi*(3-np.sqrt(5))
            forward=np.sqrt(1-radius**2)
            side=radius*np.cos(angle)
            dx,dz=nx*forward-nz*side,nz*forward+nx*side
            dy=radius*np.sin(angle)
            if abs(dz)<.001:
                continue
            portal=south if dz>0 else north
            end=(portal['z']-wz)/dz
            finish_y=eye_height+dy*end
            open_ray=(end>0)&(np.abs(wx+dx*end)<portal['width']) & (finish_y<portal['lintel'])
            for edge in (passage['frontZ'],passage['rearZ']):
                t=(edge-wz)/dz
                open_ray &= (t<=0)|(t>=end)|((np.abs(wx+dx*t)<half)&(eye_height+dy*t<passage['soffit']))
            floor_t=(.94-eye_height)/dy if abs(dy)>.001 else -1.
            limit=np.minimum(end,floor_t) if floor_t>0 else end
            for cz,rz,intervals in column_rows:
                t=(cz-wz)/dz
                crosses=(t>.04)&(t<limit)
                if np.any(crosses):
                    open_ray[crosses] &= nearest_column(wx[crosses]+dx*t[crosses],intervals)>abs(dx/dz)*rz
            for beam in passage['columnZs']:
                t=(beam-wz)/dz
                open_ray &= (t<=0)|(t>=limit)|(eye_height+dy*t<passage['soffit']-.32)
            escape=open_ray & (finish_y>.65)
            row=int((.5-np.arcsin(dy)/np.pi)*daylight.shape[0])%daylight.shape[0]
            col=int((.5+np.arctan2(dz,dx)/(np.pi*2))*daylight.shape[1])%daylight.shape[1]
            source=daylight[row,col]*2.6 if dy>0 else np.array([.34,.295,.25])
            rgb+=escape[:,:,None]*source
            if floor_t>0:
                fx,fz=wx+floor_t*dx,wz+floor_t*dz
                indoors=(floor_t<end)&(np.abs(fx)<half)&(fz>=north['z'])&(fz<=south['z'])
                ix=np.rint((fx+half)*(width-1)/(2*half)).astype(int).clip(0,width-1)
                iz=np.rint((fz-north['z'])*(rows-1)/(south['z']-north['z'])).astype(int).clip(0,rows-1)
                rgb+=((floor_light[iz,ix]*.72+.10)*indoors*open_ray)[:,:,None]*np.array([.89,.85,.77])
        # Multiple diffuse bounces, plus the resolved sky/floor visibility.
        panels.append(np.clip((.065+rgb/224)/2,0,1))
    volume.append(np.concatenate([np.concatenate(panels[:2],axis=1),np.concatenate(panels[2:],axis=1)]))

# Square-root encoding keeps dark interreflection samples above 8-bit banding.
image=np.concatenate([*charts,*volume], axis=0)
target=WEB/"src/campus/surfaces/passage-daylight.png"
Image.fromarray(np.rint(np.sqrt(np.clip(image,0,1))*255).astype(np.uint8)).save(target, optimize=True)
print(f"{target.name}: {image.shape}, floor/soffit and 4 height x 4 direction wall charts, {len(piers)} piers")
