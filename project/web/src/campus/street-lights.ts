import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Footprint } from '../movement.ts'
import { streetLampCct,streetLampRadiance,streetLightLayout,type StreetLamp } from './street-light-layout.ts'

export { streetLampRadiance,streetLightLayout,type StreetLamp } from './street-light-layout.ts'
const range=19, fullWeightUntil=39, fadeUntil=63
type Stamp={matrix:THREE.Matrix4;color:number}
const up=new THREE.Vector3(0,1,0)

function fixtures(group:THREE.Group) {
  const solids:Footprint[]=[],housing:Stamp[]=[],mast:Stamp[]=[],arms:Stamp[]=[]
  const castings:Stamp[]=[],collars:Stamp[]=[]
  const lenses=new Map<number,Stamp[]>(),transform=new THREE.Object3D()
  function block(batch:Stamp[],x:number,y:number,z:number,w:number,h:number,d:number,color:number,yaw=0,roll=0) {
    transform.position.set(x,y,z);transform.scale.set(w,h,d);transform.rotation.set(0,yaw,roll,'YXZ')
    transform.updateMatrix();batch.push({matrix:transform.matrix.clone(),color})
  }
  function tube(a:THREE.Vector3,b:THREE.Vector3,r:number,color:number) {
    const delta=b.clone().sub(a)
    transform.position.copy(a).lerp(b,.5)
    transform.scale.set(r,delta.length(),r);transform.quaternion.setFromUnitVectors(up,delta.normalize())
    transform.updateMatrix();arms.push({matrix:transform.matrix.clone(),color})
  }
  for(const lamp of streetLightLayout) {
    const [x,z]=lamp.pole,[ex,y,ez]=lamp.emitter,[dx,dz]=lamp.axis,yaw=-Math.atan2(dz,dx)
    const road=lamp.form==='road',court=lamp.form==='court'
    const top=y+(road?.71:court?.13:.095),base=lamp.baseY,r=road?.085:court?.068:.054
    const half=road?.16:court?.135:.108
    block(mast,x,(top+base)/2,z,r,top-base,r,road?0x949e99:0x707b77)
    block(housing,x,base+.07,z,2*half,.14,2*half,0x68736f,yaw)
    if(road) {
      for(const i of [-1,1]) for(const j of [-1,1])
        block(housing,x+.12*i,base+.154,z+.12*j,.035,.035,.035,0x89938d)
      tube(new THREE.Vector3(x,y-.33,z),new THREE.Vector3(ex-.35*dx,y+.09,ez-.35*dz),.045,0xadaba2)
      // C026/C034 show a sloping rectangle above the bracket. Its electrical
      // role and the real lamp type have not been surveyed.
      block(housing,x,top+.08,z,.94,.085,.57,0x647174,yaw,-.14)
      for(let line=-1;line<=1;line++) {
        const offset=line*.265
        block(housing,x+dx*offset,top+.127-.14*offset,z+dz*offset,.013,.013,.52,0x939b97,yaw,-.14)
      }
    } else {
      // A compact projecting hood on the plaza, a shorter bent bracket on
      // paths. Both send the luminous face towards the open pedestrian area.
      tube(new THREE.Vector3(x,y+(court?.08:-.13),z),
        new THREE.Vector3(ex-.18*dx,y+.08,ez-.18*dz),court?.048:.032,0x86918b)
      if(court) block(housing,x,top-.08,z,.17,.13,.17,0x8e9792,yaw)
    }
    // Pressed body overhangs the gasket and a central optic with two side modules.
    block(castings,ex,y+.098,ez,lamp.length+(road?.12:.09),road?.16:.13,lamp.width+.10,0x717c7a,yaw)
    block(housing,ex,y+.039,ez,lamp.length+.065,.045,lamp.width+.055,0x464f4c,yaw)
    const batch=lenses.get(lamp.color)??[]
    if(!lenses.has(lamp.color)) lenses.set(lamp.color,batch)
    for(const side of [-1,0,1]) {
      const off=side*lamp.length*.337
      block(batch,ex+off*dx,y+.008,ez+off*dz,lamp.length*.321,.016,lamp.width,0xffffff,yaw)
    }
    if(Math.abs(x)<66 && z>-76 && z<165) {
      // Cover, bezel and captive fasteners face away from the road. The
      // flared socket stays on the existing foundation and collision footprint.
      block(collars,x,base+.20,z,r*1.39,.14,r*1.39,0x606c64)
      block(collars,x,base+.275,z,r*1.20,.025,r*1.20,0x99a19a)
      const px=x-dx*r*.96,pz=z-dz*r*.96
      block(housing,px,base+.52,pz,.018,.286,r*1.28,0x404740,yaw)
      block(housing,px-dx*.010,base+.52,pz-dz*.010,.012,.270,r*1.12,0x838d81,yaw)
      for(const yy of [.412,.625]) block(housing,px-dx*.018,base+yy,pz-dz*.018,.008,.012,.012,0x4b5149,yaw)
      if(!road) for(const i of [-1,1]) for(const j of [-1,1])
        block(collars,x+i*half*.73,base+.15,z+j*half*.73,.014,.018,.014,0x929993)
      for(let rib=-2;rib<=2;rib++) {
        const along=rib*.087
        block(housing,ex+dx*along,y+(road?.184:.172),ez+dz*along,.020,.023,lamp.width*.66,0x6d7771,yaw)
      }
    }
    solids.push({minX:x-half,maxX:x+half,minZ:z-half,maxZ:z+half})
  }
  const tint=new THREE.Color()
  function draw(stamps:Stamp[],shape:THREE.BufferGeometry,material:THREE.Material,name:string,casts:boolean) {
    const mesh=new THREE.InstancedMesh(shape,material,stamps.length)
    for(const [i,stamp] of stamps.entries()) {
      mesh.setMatrixAt(i,stamp.matrix);mesh.setColorAt(i,tint.setHex(stamp.color))
    }
    mesh.name=name;mesh.castShadow=casts;mesh.receiveShadow=casts;mesh.computeBoundingSphere();group.add(mesh)
  }
  const cube=new THREE.BoxGeometry(),coat=new THREE.MeshStandardMaterial({roughness:.65,metalness:.27})
  draw(mast,new THREE.CylinderGeometry(.71,1,1,12),coat,'校园路灯 · 锥杆',true)
  draw(arms,new THREE.CylinderGeometry(1,1,1,10),coat,'校园路灯 · 外伸灯臂',true)
  draw(housing,cube,coat,'校园路灯 · 底座、罩壳和倾斜板',true)
  draw(castings,new RoundedBoxGeometry(1,1,1,1,.17),new THREE.MeshStandardMaterial({roughness:.47,metalness:.50}),
    '校园路灯 · 压铸灯头',true)
  draw(collars,new THREE.CylinderGeometry(.94,1,1,12),new THREE.MeshStandardMaterial({roughness:.55,metalness:.48}),
    '校园路灯 · 插接套与地脚螺帽',true)
  const emitters:THREE.MeshStandardMaterial[]=[]
  for(const [color,stamps] of lenses) {
    const lens=new THREE.MeshStandardMaterial({color:0xd0d0c7,roughness:.37,emissive:color,emissiveIntensity:0})
    draw(stamps,cube,lens,'校园路灯 · 下照扩散罩',false);emitters.push(lens)
  }
  return {emitters,solids}
}

export function addStreetLights(group:THREE.Group,scene:THREE.Object3D,quality:'high'|'ultra'='high') {
  const realLightCount=quality==='ultra'?3:2
  const {solids,emitters}=fixtures(group)
  const pool=Array.from({length:realLightCount},()=>{
    const light=new THREE.SpotLight(0xffffff,0,range,1.31,.65,2)
    light.name='校园道路 · 局部灯';light.castShadow=true
    light.shadow.mapSize.setScalar(quality==='ultra'?1024:512);light.shadow.camera.near=.35
    light.shadow.camera.far=range;light.shadow.bias=-.00025;light.shadow.normalBias=.018
    light.shadow.autoUpdate=false
    // Keep even dormant slots in the scene with intensity zero. A constant
    // shadow/light count keeps the walking and reflection programs reusable.
    scene.add(light,light.target)
    return {light,lamp:null as StreetLamp|null,gain:0}
  })
  // Six existing moisture-proof strips under the passage soffit share the
  // local shadow slots with the street optics. Movable and newly added
  // materials receive the same real warm pools as the stone shell.
  const strips:StreetLamp[]=([-10,10]).flatMap(x=>[-22,-13,-4].map(z=>({
    id:`passage-${x}-${z}`,zone:'passage',form:'court',pole:[x,z],emitter:[x,8.36,z],
    axis:[0,1],length:1.60,width:.284,candela:58,reach:15,color:0xffcf9d,baseY:.9,
  })))
  const scored=[...streetLightLayout,...strips].map(lamp=>({lamp,distance:Infinity,score:Infinity}))
  const selected=new Set<StreetLamp>()
  let lastX=Infinity,lastZ=Infinity,lastEnabled=false,lastOutdoor=false
  let transitioning=false,lastTime=performance.now(),casterShadowRefreshes=0
  function update(x:number,z:number,enabled:boolean,outdoor:boolean) {
    const travelled=Math.hypot(x-lastX,z-lastZ),now=performance.now()
    const viewChanged=lastEnabled!==enabled || lastOutdoor!==outdoor || travelled>8
    if(!viewChanged && !transitioning && travelled<.16) return false
    // Walking through the bisector: fade the outgoing slot before moving
    // its shadow camera, then raise the incoming light. At a standstill the
    // remainder settles in real time. A review-camera cut has no travel leg.
    const gainStep=viewChanged?1:Math.min(1,Math.max(travelled/2.8,Math.min(.10,(now-lastTime)/1000)/.69))
    lastX=x;lastZ=z;lastTime=now;lastEnabled=enabled;lastOutdoor=outdoor;transitioning=false
    for(const lens of emitters) lens.emissiveIntensity=enabled?streetLampRadiance:0
    selected.clear()
    if(enabled && outdoor) {
      for(const entry of scored) {
        const [ex,,ez]=entry.lamp.emitter
        entry.distance=Math.hypot(x-ex,z-ez)
        if(entry.lamp.zone==='passage' && (Math.abs(x)>22 || z< -33 || z>9)) entry.distance=Infinity
        // Keep a lamp already drawn until the challenger is visibly closer.
        entry.score=entry.distance-(pool.some(slot=>slot.lamp===entry.lamp)?2.0:0)
      }
      scored.sort((a,b)=>a.score-b.score)
      for(const entry of scored) {
        if(entry.distance<fadeUntil) selected.add(entry.lamp)
        if(selected.size===realLightCount) break
      }
    }
    // Preserve slot identities when the distance ranking changes. Static
    // shadow maps are re-rendered only when a slot takes a different fixture.
    for(const slot of pool) if(slot.lamp && !selected.has(slot.lamp)) {
      slot.gain=Math.max(0,slot.gain-gainStep)
      if(!slot.gain) {slot.light.intensity=0;slot.lamp=null}
      else transitioning=true
    }
    let shadowDirty=false
    for(const lamp of selected) {
      let slot=pool.find(s=>s.lamp===lamp)
      if(!slot) {
        slot=pool.find(s=>!s.lamp)
        if(!slot) continue
        const [dx,dz]=lamp.axis,[ex,y,ez]=lamp.emitter
        slot.light.position.set(ex,y-.032,ez)
        const throwForward=lamp.zone==='passage'?0:.7
        slot.light.target.position.set(ex+throwForward*dx,.05,ez+throwForward*dz)
        slot.light.color.setHex(lamp.color);slot.light.distance=lamp.reach;slot.light.shadow.needsUpdate=true
        slot.gain=0
        slot.lamp=lamp;shadowDirty=true
      }
      slot.gain=Math.min(1,slot.gain+gainStep)
      if(slot.gain<1) transitioning=true
    }
    for(const slot of pool) if(slot.lamp) {
      const d=Math.hypot(x-slot.lamp.emitter[0],z-slot.lamp.emitter[2])
      slot.light.intensity=slot.lamp.candela*slot.gain*(1-THREE.MathUtils.smoothstep(d,fullWeightUntil,fadeUntil))
    }
    return shadowDirty
  }
  function snapshot() {
    return {active:pool.filter(s=>s.lamp && s.light.intensity>0).map(s=>s.lamp!.id),
      installed:streetLightLayout.length,passageFixtures:strips.length,capacity:pool.length,emitters:lastEnabled,cctKelvin:streetLampCct,casterShadowRefreshes,
      positions:pool.filter(s=>s.lamp).map(s=>({id:s.lamp!.id,position:s.light.position.toArray(),
        intensity:s.light.intensity,range:s.light.distance,decay:s.light.decay}))}
  }
  function invalidateNear(bounds:Readonly<Footprint>) {
    let dirty=false
    for(const {lamp,light} of pool) {
      if(!lamp) continue
      const [x,,z]=lamp.emitter
      const dx=Math.max(bounds.minX-x,0,x-bounds.maxX),dz=Math.max(bounds.minZ-z,0,z-bounds.maxZ)
      if(dx*dx+dz*dz>lamp.reach*lamp.reach) continue
      light.shadow.needsUpdate=true
      dirty=true
    }
    if(dirty) casterShadowRefreshes++
    return dirty
  }
  return {solids,update,snapshot,invalidateNear}
}
