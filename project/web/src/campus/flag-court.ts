import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {Footprint} from '../movement.ts'
import {exteriorTexture} from './exterior-finishes.ts'

// R012 shows stone spheres along the near curb. Keep the central access open.
export function addStoneBollards(group:THREE.Group,solids:Footprint[]) {
  const pieces:THREE.BufferGeometry[]=[]
  const xs=[-34.2,-25.6,-16.9,-10.6,10.7,17.1,25.6,34.1]
  for(const x of xs) {
    const z=45.81
    pieces.push(new THREE.SphereGeometry(.275,28,20).translate(x,.317,z),
      new THREE.CylinderGeometry(.134,.193,.086,24).translate(x,.062,z))
    solids.push({minX:x-.244,maxX:x+.244,minZ:z-.244,maxZ:z+.244})
  }
  const surface=new THREE.MeshStandardMaterial({map:exteriorTexture('granite'),color:0xe5dfce,roughness:.39})
  const mesh=new THREE.Mesh(mergeGeometries(pieces),surface)
  mesh.receiveShadow=mesh.castShadow=true;mesh.name='R012 横路石球 · 位置与石材推定';group.add(mesh)
}

/** Three pole crowns, separate cleats and ropes, and a draped cut of woven cloth.
 * Pole offsets and projected tips follow R012. Stitching and hardware are inferred. */
export function flagCourt(group:THREE.Group,landmarks:Record<string,THREE.Vector3>) {
  const steel:THREE.BufferGeometry[]=[],cords:THREE.BufferGeometry[]=[]
  const poleMetal=new THREE.MeshStandardMaterial({color:0xd3d8d8,roughness:.30,metalness:.48})
  const placements=[['flagLeft',-7.3,21.8],['flagCenter',0,26.5],['flagRight',7.3,21.8]] as const
  for(const [name,x,h] of placements) {
    const z=63, central=x===0
    landmarks[name]=new THREE.Vector3(x,h,z);landmarks[name+'Foot']=new THREE.Vector3(x,0,z)
    steel.push(new THREE.CylinderGeometry(.051,.118,h-.38,20).translate(x,(h+.38)/2,z),
      new THREE.CylinderGeometry(.145,.19,.12,24).translate(x,.43,z),
      new THREE.CylinderGeometry(.24,.255,.075,28).translate(x,.37,z),
      new THREE.SphereGeometry(.106,16,10).translate(x,h,z),
      new THREE.BoxGeometry(.036,.25,.039).rotateZ(.22).translate(x+.125,1.44,z))
    for(const offset of [.073,.096]) cords.push(new THREE.CylinderGeometry(.008,.008,h-1.55,5).translate(x+offset,(h+1.28)/2,z+.04))
    const cols=34,rows=17,length=central?3.6:3.12,width=central?1.94:1.65
    const pos:number[]=[],colors:number[]=[],index:number[]=[]
    const baseColor=new THREE.Color(central?0xb51f2b:0x2873a3)
    for(let j=0;j<=rows;j++) for(let i=0;i<=cols;i++) {
      const u=i/cols,v=j/rows
      const fold=Math.sin(u*10.4-v*3.2+x*.3)+.35*Math.sin(u*17.6+v*4.1)
      pos.push(x+.069+length*u*(central?.58:.75)+.082*u*fold,
        h-.14-v*width-length*.56*u*u+u*(.097*fold+.08*Math.sin(u*11.7+v*6)),
        z+length*.24*u+u*(.34+u*.13)*fold)
      const hem=Math.min(u,v,1-u,1-v)<.013
      const c=baseColor.clone().multiplyScalar(hem?.75:1-.035*v+.024*Math.cos(u*21+v*12))
      colors.push(c.r,c.g,c.b)
      if(i<cols&&j<rows){const a=j*(cols+1)+i;index.push(a,a+cols+1,a+1,a+1,a+cols+1,a+cols+2)}
    }
    const fabric=new THREE.BufferGeometry()
    fabric.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
    fabric.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));fabric.setIndex(index);fabric.computeVertexNormals()
    const banner=new THREE.Mesh(fabric,new THREE.MeshPhysicalMaterial({vertexColors:true,side:THREE.DoubleSide,
      roughness:.59,sheen:.35,sheenRoughness:.65,sheenColor:baseColor}))
    banner.name=name;banner.castShadow=banner.receiveShadow=true;group.add(banner)
  }
  for(const [parts,mat] of [[steel,poleMetal],[cords,new THREE.MeshStandardMaterial({color:0xa1a198,roughness:.89})]] as const) {
    const assembly=new THREE.Mesh(mergeGeometries([...parts]),mat)
    assembly.name='三旗广场 · 拉索及金属构件';assembly.castShadow=assembly.receiveShadow=true;group.add(assembly)
  }
}
