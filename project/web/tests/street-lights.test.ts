import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildBuilding } from '../src/campus/building.ts'
import { buildSite,SITE_BOUNDS } from '../src/campus/site.ts'
import { stadiumGateShadowBounds } from '../src/campus/stadium-gate.ts'
import { addStreetLights,streetLampRadiance,streetLightLayout } from '../src/campus/street-lights.ts'
import { CAMPUS_WALK_SPEED,moveWalker } from '../src/movement.ts'

function street(){
  const scene=new THREE.Scene(),group=new THREE.Group()
  scene.add(group)
  const system=addStreetLights(group,scene)
  return {scene,group,system,pool:scene.children.filter((o):o is THREE.SpotLight=>o instanceof THREE.SpotLight)}
}

test('road fixtures render their registered emitting face and stop the walker at the foot flange',()=>{
  const {group,system}=street()
  const first=streetLightLayout.find(l=>l.id==='sports-west-1')!
  const [x,z]=first.pole,[ex,ey,ez]=first.emitter
  group.updateMatrixWorld(true)
  const led=group.getObjectByName('校园路灯 · 下照扩散罩')!
  const view=new THREE.Raycaster(new THREE.Vector3(ex,ey-1,ez),new THREE.Vector3(0,1,0))
  const hit=view.intersectObject(led)[0]
  assert.ok(hit && Math.abs(hit.point.y-ey)<.0001)
  const p=moveWalker({x:x-1,z},0,1,0,2,{solids:system.solids,bounds:SITE_BOUNDS})
  assert.ok(Math.abs(p.x-(x-.16-.3))<1e-6)
  const color=new THREE.Color(first.color)
  assert.ok(Math.abs(color.g-.55325)<.004 && Math.abs(color.b-.23686)<.004)
  assert.equal(new Set(streetLightLayout.map(l=>l.id)).size,streetLightLayout.length)
})

test('shadowed physical lights retain their slots and shadow maps during nearby motion',()=>{
  const {system,pool}=street()
  assert.equal(system.update(211.78,-29.5,true,true),true)
  const slot=pool.find(l=>l.intensity>0)!
  assert.ok(slot.castShadow && slot.shadow.camera.near>0 && slot.shadow.mapSize.x<=512)
  assert.equal(slot.decay,2);assert.ok(slot.distance>10 && slot.distance<=25)
  assert.ok(slot.position.distanceTo(new THREE.Vector3(211.96,5.288,-44))<.001)
  assert.ok(slot.target.position.y<slot.position.y && slot.penumbra>.35)
  assert.equal(system.update(211.9,-29.6,true,true),false)
  slot.shadow.needsUpdate=false
  assert.equal(system.update(211.7,-31,true,true),false)
  assert.equal(slot.shadow.needsUpdate,false)
  system.update(210,-159,true,true)
  assert.equal(system.snapshot().active.length,2)
  assert.ok(system.snapshot().active.includes('sports-west-3') && system.snapshot().active.includes('sports-west-5'))
  for(const l of pool) assert.ok(l.parent && l.visible && l.intensity>0)
})

test('room and daylight controls keep a stable light count and independently control visible emitters',()=>{
  const {system,group,pool}=street()
  const lens=(group.getObjectByName('校园路灯 · 下照扩散罩') as THREE.Mesh).material as THREE.MeshStandardMaterial
  system.update(211,-44,true,true)
  system.update(211,-44,true,false)
  assert.deepEqual(system.snapshot().active,[])
  assert.equal(lens.emissiveIntensity,streetLampRadiance)
  system.update(211,-44,false,true)
  assert.equal(lens.emissiveIntensity,0)
  assert.ok(pool.every(l=>l.visible && l.intensity===0 && l.parent!==null))
  system.update(-300,-330,true,true)
  assert.deepEqual(system.snapshot().active,[])
})

test('walking the transverse road fades individual lights before reusing their shadow slots',()=>{
  const {system}=street()
  const nominal=new Map(streetLightLayout.map(l=>[l.id,l.candela]))
  let previous=new Map<string,number>(),changes=0,peak=0
  for(let frame=0;frame<Math.ceil(235*60/CAMPUS_WALK_SPEED);frame++) {
    const x=-125+frame*CAMPUS_WALK_SPEED/60
    if(system.update(x,52.4,true,true)) changes++
    const current=new Map(system.snapshot().positions.map(p=>[p.id,p.intensity/nominal.get(p.id)!]))
    assert.ok(current.size>0 && current.size<=2)
    if(frame) {
      for(const id of new Set([...previous.keys(),...current.keys()])) {
        const delta=Math.abs((current.get(id)??0)-(previous.get(id)??0))
        peak=Math.max(peak,delta)
      }
    }
    previous=current
  }
  assert.ok(peak<.16,`Largest change in one lamp's normalised intensity: ${peak}`)
  assert.ok(changes>=8 && changes<=24,`Shadow refreshes during the 235 m walk: ${changes}`)
})

test('installed lamp bases clear planting, building footprints and water across all lamp types',()=>{
  const site=buildSite(),hall=buildBuilding()
  const feet=new Set(site.streetLights.solids)
  const other=[...site.solids.filter(s=>!feet.has(s)),...hall.solids]
  assert.deepEqual(new Set(streetLightLayout.map(l=>l.form)),new Set(['road','court','path']))
  for(const [i,lamp] of streetLightLayout.entries()) {
    const [x,z]=lamp.pole,foot=site.streetLights.solids[i]
    const blocker=other.some(s=>foot.minX-.02<s.maxX && foot.maxX+.02>s.minX
      && foot.minZ-.02<s.maxZ && foot.maxZ+.02>s.minZ)
    assert.equal(blocker,false,lamp.id)
    assert.equal(site.isBuildingBlocked(x,z,.19) || site.isWaterBlocked(x,z,.19),false,lamp.id)
    const surfaceY=site.rearCourtHeight(x,z) || hall.groundHeight(x,z)
    assert.ok(Math.abs(lamp.baseY-surfaceY)<.04,lamp.id)
  }
})

test('a moving gate invalidates only the assigned spot whose range reaches the panels',()=>{
  const {system,pool}=street()
  system.update(219.7,-103,true,true)
  for(const l of pool) l.shadow.needsUpdate=false
  assert.equal(system.invalidateNear(stadiumGateShadowBounds),true)
  const affected=pool.filter(l=>l.shadow.needsUpdate)
  assert.equal(affected.length,1)
  assert.equal(affected[0].position.z,-97)
  assert.equal(system.snapshot().casterShadowRefreshes,1)
  system.update(-147,74.5,true,true)
  for(const l of pool) l.shadow.needsUpdate=false
  assert.equal(system.invalidateNear(stadiumGateShadowBounds),false)
  assert.equal(system.snapshot().casterShadowRefreshes,1)
  assert.ok(pool.every(l=>!l.shadow.needsUpdate))
})
