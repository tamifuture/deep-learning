import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as THREE from 'three'
import {buildSite, SITE_BOUNDS} from '../src/campus/site.ts'
import {moveWalker, WALKER_RADIUS} from '../src/movement.ts'

const site=buildSite()
const ground={...site,bounds:SITE_BOUNDS}
site.group.updateMatrixWorld(true)

test('the gym-side apron extends continuously across the southwest stands access',()=>{
  const apron=site.group.getObjectByName('体育馆北侧 · 馆场步道')!
  for(const [x,z] of [[218,-62],[218,-75],[215,-84],[215,-103],[224,-103],[230,-105]]){
    const ray=new THREE.Raycaster(new THREE.Vector3(x,2,z),new THREE.Vector3(0,-1,0))
    assert.ok(ray.intersectObject(apron).length,`paving at ${x}, ${z}`)
    assert.equal(site.isBuildingBlocked(x,z,WALKER_RADIUS),false)
  }
  assert.equal(site.outdoorLocation(218,-75),'体育馆北侧 · 馆场步道')
})

test('the walk from the gym around the stands reaches the pitch and its far end',()=>{
  let walker={x:229.4,z:-26}
  const walkTo=(x:number,z:number)=>{
    const dx=x-walker.x, dz=z-walker.z
    walker=moveWalker(walker,-dz,dx,0,Math.hypot(dx,dz),ground)
    assert.ok(Math.hypot(walker.x-x,walker.z-z)<.01,`walk to ${x}, ${z}`)
  }
  for(const [x,z] of [[220,-26],[220,-73],[215,-85],[215,-103],[219.7,-103]]) walkTo(x,z)
  walker=moveWalker(walker,0,1,0,5,ground)
  assert.ok(walker.x>220.8 && walker.x<221.8,`closed gate stopped walker at ${walker.x}`)
  const eye=new THREE.Vector3(walker.x,1.65,walker.z)
  assert.equal(site.stadiumGate.interact(eye,new THREE.Vector3(1,0,0)),true)
  site.stadiumGate.update(2,eye)
  for(const [x,z] of [[224,-103],[230,-105],[245,-113],[253,-137],[260,-240]]) walkTo(x,z)
  assert.equal(site.isBuildingBlocked(229.4,-26,WALKER_RADIUS),false)
})

test('the south forecourt narrows into the east perimeter path without a gap',()=>{
  const apron=site.group.getObjectByName('体育馆北侧 · 馆场步道')!
  const east=site.group.getObjectByName('田径场东侧 · 沿看台步道')!
  const ray=new THREE.Raycaster()
  for (const z of [-138,-139.9,-140.1,-141,-147,-155]) {
    ray.set(new THREE.Vector3(344.2,2,z),new THREE.Vector3(0,-1,0))
    assert.ok(ray.intersectObjects([apron,east]).length>0,`paved east shoulder at Z ${z}`)
    assert.equal(site.isBuildingBlocked(344.2,z,WALKER_RADIUS),false)
  }
})
