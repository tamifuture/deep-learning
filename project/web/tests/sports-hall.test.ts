import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as THREE from 'three'
import {buildSite, SITE_BOUNDS} from '../src/campus/site.ts'
import {moveWalker, WALKER_RADIUS} from '../src/movement.ts'

const site=buildSite(), ground={...site,bounds:SITE_BOUNDS}
const gym=site.group.children.find(o=>o.userData.osmWay===1263691247)!
site.group.updateMatrixWorld(true)

function roofAt(x:number,z:number) {
  const ray=new THREE.Raycaster(new THREE.Vector3(x,50,z),new THREE.Vector3(0,-1,0))
  return ray.intersectObject(gym)[0]?.point.y ?? -Infinity
}

test('the mapped gym has a flat western deck, a hipped eastern deck and a lower track-side return',()=>{
  const west=roofAt(250,-7), farWest=roofAt(250,-48)
  const eastEave=roofAt(336,-21), crest=roofAt(314,-21), annex=roofAt(323,-49)
  assert.ok(Number.isFinite(annex) && annex+3<west)
  assert.ok(Math.abs(west-farWest)<.1)
  assert.ok(crest>eastEave+2 && crest>west+2)
  assert.ok(roofAt(244,-32.5)>west+.4, 'a western roof light stands above the flat deck')
})

test('both closed gym entrances stop the walker at visible door glass at eye height',()=>{
  for(const [x,z,dx,dz] of [[217,-26,1,0],[258,15,0,-1]]){
    const hit=new THREE.Raycaster(new THREE.Vector3(x,1.65,z),new THREE.Vector3(dx,0,dz))
      .intersectObject(gym)[0]
    assert.ok(hit,'the doorway must have a surface')
    const stopped=moveWalker({x,z},-dz,dx,0,22,ground)
    const gap=Math.hypot(hit.point.x-stopped.x,hit.point.z-stopped.z)
    assert.ok(Math.abs(gap-WALKER_RADIUS)<.23,`door surface to walker centre: ${gap}`)
  }
})

test('C27 court-side portico admits the walker behind the roof edge and stops at the recessed doors',()=>{
  const edgeX=230.14, z=-26
  const edge={x:edgeX-2,z}
  const frontHit=(y:number,atZ:number)=>new THREE.Raycaster(new THREE.Vector3(218,y,atZ),new THREE.Vector3(1,0,0)).intersectObject(gym)[0]
  const door=frontHit(1.65,z), upper=frontHit(8.4,z), pier=frontHit(1.65,-18.3)
  assert.ok(door && Math.abs(door.point.x-edgeX-2.4)<.16)
  assert.ok(upper.point.x>door.point.x+.65 && pier.point.x<door.point.x-2)
  assert.equal(site.isBuildingBlocked(edgeX+.80,z,WALKER_RADIUS),false)
  assert.equal(site.isBuildingBlocked(edgeX+2.45,z,WALKER_RADIUS),true)
  const stopped=moveWalker(edge,0,1,0,9,ground)
  assert.ok(Math.abs(door.point.x-stopped.x-WALKER_RADIUS)<.18)
  const front=site.group.getObjectByName('体育馆球场侧门槛 C27 · 进深估算')!
  assert.ok(front&&new THREE.Raycaster(new THREE.Vector3(edgeX+1.2,2,z),new THREE.Vector3(0,-1,0)).intersectObject(front).length)
})

test('C29 northern masonry bays have two window rows and a continuous high window band',()=>{
  const face=(station:number,height:number)=>new THREE.Raycaster(
    new THREE.Vector3(215,height,-61.6+station),new THREE.Vector3(1,0,0)).intersectObject(gym)[0]
  for(const h of [2.4,7.5,12]) assert.match(face(13.0,h).object.name,/glass/)
  for(const h of [2.4,7.5]) assert.match(face(10,h).object.name,/brick/)
})

test('a walker can pass underneath the square eave up to the curved southwest glazing',()=>{
  // The arc cuts inside the surveyed roof envelope. The two diagonally aligned
  // points lie inside that envelope but on opposite sides of the glazing.
  assert.ok(Number.isFinite(roofAt(230.95,4)))
  assert.equal(site.isBuildingBlocked(230.95,4,WALKER_RADIUS),false)
  assert.equal(site.isBuildingBlocked(233.8,1.2,WALKER_RADIUS),true)
  const sight=new THREE.Raycaster(new THREE.Vector3(230.95,1.65,4),new THREE.Vector3(1,0,-1).normalize())
  const glass=sight.intersectObject(gym)[0]
  assert.ok(glass && glass.distance>.7 && glass.distance<3)
})

test('the court-side service road borders four northern basketball courts and three longitudinal southern courts',()=>{
  const green=site.group.getObjectByName('M004 运动场内场')!
  const keys=site.group.getObjectByName('A60 篮球场禁区与中圆')!
  function over(object:THREE.Object3D,x:number,z:number) {
    return new THREE.Raycaster(new THREE.Vector3(x,3,z),new THREE.Vector3(0,-1,0))
      .intersectObject(object).length>0
  }
  for(const x of [167,186]) for(const z of [-35,-4]) assert.ok(over(keys,x,z))
  // The red paths between the three slim playing surfaces remain visible
  // through their full length, on the same axis as the northern courts.
  for(const z of [19,26,32]){
    for(const x of [164,177,189]) assert.ok(over(green,x,z))
    for(const x of [170,183]) assert.equal(over(green,x,z),false)
  }
})
