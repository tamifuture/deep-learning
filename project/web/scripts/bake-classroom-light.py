"""Bake window and fixture visibility on both west teaching-room floors."""
import json
import subprocess
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

WEB = Path(__file__).resolve().parents[1]
W, H = 800, 500
X0, Z0, DX, DZ = -60., 19.5, 20., 12.5
SHELL = """
import * as T from 'three'
import {buildFurnishings} from './src/campus/furnishings.ts'
const result={}
for(const {room,group} of buildFurnishings().zones) {
  if(!['lecture','studio'].includes(room)) continue
  const shapes=[]
  group.updateMatrixWorld(true)
  for(const mesh of group.children) {
    if(!mesh.isInstancedMesh || !mesh.name) continue
    mesh.geometry.computeBoundingBox()
    const {min,max}=mesh.geometry.boundingBox
    const matrix=new T.Matrix4()
    for(let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,matrix);matrix.premultiply(mesh.matrixWorld)
      const obj=[]
      for(const x of [min.x,max.x]) for(const y of [min.y,max.y]) for(const z of [min.z,max.z]) {
        const p=new T.Vector3(x,y,z).applyMatrix4(matrix)
        obj.push([p.x,p.y-group.position.y,p.z])
      }
      if(obj.every(p=>p[1]<1.86)) shapes.push(obj)
    }
  }
  result[room]=shapes
}
console.log(JSON.stringify(result))
"""


def bake(shapes, upper):
    corners = np.array(shapes, dtype=np.float32)
    row,col = np.mgrid[0:H,0:W]
    x, z = X0+(col+.5)*DX/W, Z0+(row+.5)*DZ/H
    window = np.zeros_like(x)
    window_flux = np.zeros_like(x)
    fixtures = np.zeros_like(x)
    fixture_flux = np.zeros_like(x)

    def visibility(source):
        sx, sy, sz = source
        occluders=corners[corners[:,:,1].min(axis=1)<sy-.012]
        t = sy / np.maximum(.012,sy-occluders[:,:,1])
        screen = np.stack([((sx+(occluders[:,:,0]-sx)*t)-X0)*W/DX,
                           ((sz+(occluders[:,:,2]-sz)*t)-Z0)*H/DZ],axis=2)
        screen = np.rint(screen*16).astype(np.int32)
        mask = np.ones((H,W),dtype=np.uint8)
        for vertices in screen:
            cv2.fillConvexPoly(mask,cv2.convexHull(vertices),0,shift=4)
        return mask

    rng = np.random.default_rng(324)
    # Each sample uses a solid-angle weight for a horizontal floor facing
    # a vertical aperture. Closed blind sections do not contribute skylight.
    blind_lengths = [0,.44,.93,.29,.70,0] if upper else [0,1.20,.49,.91,.34,0]
    for cx, blind in zip([-59.925,-56.375,-52.825,-49.275,-45.725,-42.175],blind_lengths):
        top=(3.74 if upper else 3.27)-blind
        # End bays are clipped by the two classroom walls.
        left=max(-59.65,cx-1.10)
        right=min(-41.5,cx+1.10)
        width=right-left
        for ox in np.linspace(.1,.9,5):
            for oy in np.linspace(.18,.88,3):
                sx = left+(ox+rng.uniform(-.04,.04))*width
                sy = 1.+(top-1.)*oy
                sz = 31.5
                d2 = (sx-x)**2+(sz-z)**2+sy**2
                flux = sy*np.maximum(.01,sz-z)/d2**2*(top-1.)*width/2.2
                window += visibility((sx,sy,sz))*flux
                window_flux += flux
    for lx in [-56.4,-51.4,-46.5]:
        for lz in [27.79,22.75]:
            sy = (3.94 if upper else 3.50)-.095
            for offset in [-.69,-.23,.23,.69]:
                sx=lx+offset
                d2=(sx-x)**2+(lz-z)**2+sy**2
                flux=sy**2/d2**2
                fixtures += visibility((sx,sy,lz))*flux
                fixture_flux += flux
    window /= np.maximum(window_flux,1e-8)
    fixtures /= np.maximum(fixture_flux,1e-8)
    # Combined warm-fixture visibility, cooler windows and relative window
    # irradiance. The runtime keeps the two light families independent.
    light=np.stack([fixtures,window,np.clip(window_flux/.99,0,1)],axis=2)
    return np.uint8(np.clip(cv2.GaussianBlur(light,(3,3),.58),0,1)*255+.5)


if __name__ == "__main__":
    geometry=json.loads(subprocess.check_output(["node","--input-type=module","-e",SHELL],cwd=WEB))
    # WebGL textures flip the source rows when uploaded. Each strip is
    # pre-flipped so positive world Z corresponds to positive texture V.
    strips=[bake(geometry[name],name=="studio") for name in ["studio","lecture"]]
    image=np.concatenate([strip[::-1] for strip in strips],axis=0)
    dest=WEB / "src/campus/surfaces/classroom-visibility.png"
    Image.fromarray(image).save(dest,optimize=True)
    print(f"{dest.name}: {W} x {2*H}, {dest.stat().st_size:,} bytes")
