import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {WALKER_RADIUS,type Footprint} from '../movement.ts'

// C035–036 locate a grille between the stand end walls. Its length, hardware
// and sliding mechanism are estimates for the first-person simulation.
const startX=216.1, startZ=-109.3, endX=225, endZ=-99.5
const length=Math.hypot(endX-startX,endZ-startZ)
const tx=(endX-startX)/length, tz=(endZ-startZ)/length
const panelWidth=length/6, panelDepth=.075, height=1.86, jambHalf=.105
// All telescoping panels stay inside this swept footprint in every pose.
export const stadiumGateShadowBounds:Readonly<Footprint>={
  minX:startX-.22,maxX:endX+.22,minZ:startZ-.22,maxZ:endZ+.22,
}

function paintedBox(x:number,y:number,z:number,w:number,h:number,d:number,hex:number) {
  const part=new THREE.BoxGeometry(w,h,d).translate(x,y,z)
  const color=new THREE.Color(hex)
  const colors=new Float32Array(part.getAttribute('position').count*3)
  for(let i=0;i<colors.length;i+=3) color.toArray(colors,i)
  part.setAttribute('color',new THREE.BufferAttribute(colors,3))
  return part
}

function touches(s:number,n:number,s0:number,s1:number,centerN:number,halfDepth:number,r:number) {
  const ds=Math.max(s0-s,0,s-s1), dn=Math.max(Math.abs(n-centerN)-halfDepth,0)
  return ds*ds+dn*dn<=r*r
}

export function addStadiumGate(group:THREE.Group) {
  const gate=new THREE.Group()
  gate.name='田径场西南门'
  gate.position.set(startX,0,startZ)
  gate.rotation.y=-Math.atan2(tz,tx)
  group.add(gate)

  const metal=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.44})
  const frame=0x505d5b, bar=0x71807b, silver=0x969e96
  const bars=[
    paintedBox(0,.19,0,panelWidth,.095,panelDepth,frame),
    paintedBox(0,1.25,0,panelWidth,.052,panelDepth,frame),
    paintedBox(0,height-.1,0,panelWidth,.073,panelDepth,frame),
  ]
  for(const side of [-1,1])
    bars.push(paintedBox(side*(panelWidth-.06)/2,height/2+.02,0,.06,height-.09,panelDepth,frame))
  for(let i=1;i<13;i++)
    bars.push(paintedBox(panelWidth*(i/13-.5),height/2+.03,0,.031,height-.16,.038,bar))
  const panelGeometry=mergeGeometries(bars)!
  const panels: {mesh:THREE.Mesh; closed:number; parked:number}[]=[]
  for(const side of [-1,1]) for(let tier=0;tier<3;tier++) {
    const parked=side<0 ? panelWidth/2 : length-panelWidth/2
    const closed=parked-side*tier*panelWidth
    const mesh=new THREE.Mesh(panelGeometry,metal)
    mesh.name='活动金属栅扇'
    mesh.position.set(closed,0,(tier-1)*.10)
    mesh.castShadow=mesh.receiveShadow=true
    gate.add(mesh)
    panels.push({mesh,closed,parked})
  }
  const fixed=[]
  for(const s of [0,length]) {
    fixed.push(paintedBox(s,1.02,0,.21,2.04,.21,frame),
      paintedBox(s,2.05,0,.23,.06,.23,silver))
  }
  // A small blue notice is visible from the road. Its text cannot be read.
  fixed.push(paintedBox(length-.27,1.48,.154,.54,.46,.04,0x426880),
    paintedBox(length-.27,1.54,.177,.42,.14,.009,0xa9b5b3))
  const jambs=new THREE.Mesh(mergeGeometries(fixed)!,metal)
  jambs.name='栅门边柱与蓝色告示牌'
  jambs.castShadow=jambs.receiveShadow=true
  gate.add(jambs)

  let progress=0, open=false
  function blocked(x:number,z:number,radius:number) {
    const margin=radius+.22
    if(x<startX-margin || x>endX+margin || z<startZ-margin || z>endZ+margin) return false
    const dx=x-startX, dz=z-startZ, s=dx*tx+dz*tz, n=dz*tx-dx*tz
    if(touches(s,n,-jambHalf,jambHalf,0,jambHalf,radius) ||
       touches(s,n,length-jambHalf,length+jambHalf,0,jambHalf,radius) ||
       touches(s,n,length-.54,length,.154,.025,radius)) return true
    return panels.some(({mesh})=>touches(s,n,mesh.position.x-panelWidth/2,
      mesh.position.x+panelWidth/2,mesh.position.z,panelDepth/2,radius))
  }
  function selected(eye:THREE.Vector3,direction:THREE.Vector3) {
    if(eye.x<startX-3 || eye.x>endX+3 || eye.z<startZ-3 || eye.z>endZ+3) return false
    const dx=eye.x-startX, dz=eye.z-startZ, normal=dz*tx-dx*tz
    const facing=direction.z*tx-direction.x*tz, magnitude=direction.length()
    if(!magnitude || Math.abs(facing)<.32*magnitude) return false
    const t=-normal/facing
    if(t<0 || t*magnitude>3) return false
    const s=dx*tx+dz*tz+t*(direction.x*tx+direction.z*tz), y=eye.y+t*direction.y
    return s>=0 && s<=length && y>=.08 && y<=height+.17
  }
  function interaction(eye:THREE.Vector3,direction:THREE.Vector3) {
    if(!selected(eye,direction)) return null
    return open ? 'E  关门 · 田径场西南门' : 'E  开门 · 田径场西南门'
  }
  function interact(eye:THREE.Vector3,direction:THREE.Vector3) {
    if(!selected(eye,direction)) return false
    open=!open
    return true
  }
  let shadowElapsed=0,shadowNeedsUpdate=false
  function finishFrame(moved:boolean,dt:number,stopped:boolean) {
    if(moved) shadowElapsed+=dt
    // The final moved frame and an unexpected stop against a walker must
    // both capture the panels' last position, even between 10 Hz samples.
    shadowNeedsUpdate=shadowElapsed>0 && (stopped || shadowElapsed>=.10-1e-8)
    if(shadowNeedsUpdate) shadowElapsed=0
    return moved
  }
  function update(dt:number,eye:THREE.Vector3) {
    const target=open ? 1 : 0
    if(progress===target || !(dt>0)) return finishFrame(false,0,true)
    const step=.8*dt
    const next=Math.abs(target-progress)<=step+1e-10 ? target : progress+(open ? step : -step)
    const dx=eye.x-startX, dz=eye.z-startZ, s=dx*tx+dz*tz, n=dz*tx-dx*tz
    // Test the swept rectangle rather than just the final position. A long
    // animation frame must not slide a panel straight through the walker.
    for(const {mesh,closed,parked} of panels) {
      const end=THREE.MathUtils.lerp(closed,parked,next), from=mesh.position.x
      if(end===from) continue
      if(touches(s,n,Math.min(from,end)-panelWidth/2,Math.max(from,end)+panelWidth/2,
        mesh.position.z,panelDepth/2,WALKER_RADIUS)) {
        if(!open) open=true
        return finishFrame(false,0,true)
      }
    }
    for(const panel of panels) panel.mesh.position.x=THREE.MathUtils.lerp(panel.closed,panel.parked,next)
    progress=next
    return finishFrame(true,dt,next===target)
  }
  return {blocked,interaction,interact,update,shadowBounds:stadiumGateShadowBounds,
    get shadowNeedsUpdate(){return shadowNeedsUpdate}}
}
