import * as THREE from 'three'
import { thinLeafLighting } from './leaf-lighting.ts'

/** A compact basal stool beside the taller photographed, lance-leaved shrub.
 * Leaves form opposite pairs at a real node on the stem. Their scanned lamina
 * folds away from the midrib and droops towards the tip. */
export function broadleafUnderstorey(side:number) {
  const group=new THREE.Group(),points:number[]=[],uv:number[]=[],indices:number[]=[],color:number[]=[]
  const shoots:number[]=[],shootIndices:number[]=[]
  let seed=side<0?27513:76331
  const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const up=new THREE.Vector3(0,1,0)
  for(const [cx,z] of [[side*26,20.20],[side*24,40.20]])for(let s=0;s<17;s++) {
    const yaw=s*2.399+next()*.69,reach=.28+.52*next(),height=.45+.52*next()
    const radial=new THREE.Vector3(Math.cos(yaw),0,Math.sin(yaw))
    const base=new THREE.Vector3(cx+.10*radial.x,.125,z+.10*radial.z)
    function node(t:number) {
      return base.clone().addScaledVector(radial,reach*t*t).addScaledVector(up,height*(1-Math.pow(1-t,1.54)))
    }
    const stemStart=shoots.length/3
    for(let k=0;k<=6;k++){
      const t=k/6,o=node(t),radius=.007*(1-.86*t)
      for(let a=0;a<5;a++) {
        const phi=a*Math.PI*2/5+yaw
        shoots.push(o.x+Math.cos(phi)*radius,o.y,o.z+Math.sin(phi)*radius)
        if(k>0){const i=stemStart+(k-1)*5+a,j=stemStart+(k-1)*5+(a+1)%5;shootIndices.push(i,i+5,j,j,i+5,j+5)}
      }
    }
    for(let k=2;k<=6;k++)for(const dir of [-1,1]) {
      const root=node(k/6),turn=yaw+dir*(.49+next()*.85)
      const aim=new THREE.Vector3(Math.cos(turn),.28+next()*.66,Math.sin(turn)).normalize()
      const cross=aim.clone().cross(up).normalize().applyAxisAngle(aim,(next()-.5)*.93)
      const forwardUp=cross.clone().cross(aim).normalize()
      const length=.11+.095*next(),width=length*(.53+.13*next()),tile=Math.floor(next()*6)
      const offset=points.length/3,shade=.59+.20*k/6+.23*next()
      for(let y=0;y<3;y++)for(let x=0;x<5;x++) {
        const u=x/4,v=y/2,t=v-.5
        const leaf=root.clone().addScaledVector(aim,length*u).addScaledVector(cross,width*t)
          .addScaledVector(forwardUp,width*(Math.abs(t)*.36-.23*u*u)).addScaledVector(up,-.32*length*u*u)
        points.push(leaf.x,leaf.y,leaf.z);uv.push((tile%3+.015+.97*u)/3,(1-Math.floor(tile/3)+.025+.95*v)/2)
        color.push(shade*.81,shade*.93,shade*.74)
        if(x&&y){const i=offset+y*5+x;indices.push(i-6,i-1,i,i-6,i,i-5)}
      }
    }
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(color,3))
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere()
  const texture=new THREE.TextureLoader().load(new URL('./surfaces/curb-leaves.webp',import.meta.url).href)
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4
  const normal=new THREE.TextureLoader().load(new URL('./surfaces/curb-leaves-normal.webp',import.meta.url).href)
  const leaves=new THREE.MeshStandardMaterial({map:texture,normalMap:normal,normalScale:new THREE.Vector2(.40,.40),
    roughness:.61,vertexColors:true,alphaTest:.36,side:THREE.DoubleSide})
  thinLeafLighting(leaves)
  const canopy=new THREE.Mesh(geometry,leaves)
  canopy.name='前坪灌丛 · 折面叶片和主脉';canopy.castShadow=canopy.receiveShadow=true
  const wood=new THREE.BufferGeometry()
  wood.setAttribute('position',new THREE.Float32BufferAttribute(shoots,3));wood.setIndex(shootIndices)
  wood.computeVertexNormals();wood.computeBoundingSphere()
  const stems=new THREE.Mesh(wood,new THREE.MeshStandardMaterial({color:0x655b3d,roughness:.84}))
  stems.name='前坪灌丛 · 基生枝';stems.castShadow=stems.receiveShadow=true
  group.add(stems,canopy)
  return group
}
