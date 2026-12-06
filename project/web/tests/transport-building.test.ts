import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group, MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import { mappedBuildings } from '../src/campus/mapped-context.ts'
import { polygonBlocker } from '../src/campus/site-plan.ts'
import { addTransportFront, transportEntranceRoofs, transportGroundOutline } from '../src/campus/transport-building.ts'
import { shelteredBy } from '../src/campus/weather.ts'
import { addTransportApproach } from '../src/campus/transport-approach.ts'
import { moveWalker } from '../src/movement.ts'
import { SITE_BOUNDS } from '../src/campus/site.ts'

const ring=mappedBuildings.find(b=>b.id===1264094953)!.points
const front=new Group()
addTransportFront(front,ring,19.2)
front.updateMatrixWorld(true)
function streetFace(y:number,z:number) {
  const ray=new Raycaster(new Vector3(-53,y,z),new Vector3(-1,0,0),0,23)
  const hit=ray.intersectObject(front)[0]
  assert.ok(hit,`missing east face at y=${y}, z=${z}`)
  return hit.point.x
}

test('the street entrance admits the walker under its canopy and stops at the visible glass',()=>{
  const blocked=polygonBlocker([transportGroundOutline(ring)])
  const site={bounds:SITE_BOUNDS,solids:[],isBuildingBlocked:blocked}
  const p=moveWalker({x:-52,z:291},0,-1,0,27,site)
  assert.ok(streetFace(1.65,291)<-69.8)
  assert.ok(p.x-streetFace(1.65,291)>=.29 && p.x-streetFace(1.65,291)<.46)
  assert.ok(shelteredBy(transportEntranceRoofs,p.x,1.65,p.z))
  assert.equal(shelteredBy(transportEntranceRoofs,-58,1.65,p.z),false)
  assert.equal(blocked(-114,260,.3),false)
})

test('the upper red window band projects over an open recess with a pale wall behind it',()=>{
  const upper=streetFace(17.4,308), gap=streetFace(13.5,308), lower=streetFace(8,308)
  assert.ok(upper>gap+2.8 && lower>gap+1.1,`street-facing sections at ${upper}, ${gap}, ${lower}`)
})

test('the paved forecourt keeps separate walk-in gaps between the hedges and bicycle racks',()=>{
  const approach=new Group()
  const solids=addTransportApproach(approach,new MeshStandardMaterial(),()=>{})
  const site={bounds:SITE_BOUNDS,solids,
    isBuildingBlocked:polygonBlocker([transportGroundOutline(ring)])}
  approach.updateMatrixWorld(true)
  const pavement=approach.getObjectByName('C126–132 交通楼东侧连续铺地')!
  for(const z of [291,308]) {
    for(const x of [-52,-57,-62,-67,-69.3]) {
      const ground=new Raycaster(new Vector3(x,1,z),new Vector3(0,-1,0),0,2).intersectObject(pavement)
      assert.ok(ground.length>0,`missing pavement at ${x}, ${z}`)
    }
    const p=moveWalker({x:-52,z},0,-1,0,27,site)
    assert.ok(Math.abs(p.x-streetFace(1.65,z)-.30)<.16)
    assert.ok(shelteredBy(transportEntranceRoofs,p.x,1.65,z))
  }
  const parked=moveWalker({x:-52,z:319},0,-1,0,20,site)
  assert.ok(parked.x>-56 && parked.x<-55,'the parked bicycles occupy their space')
})
