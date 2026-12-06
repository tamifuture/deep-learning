import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildSite, SITE_BOUNDS } from '../src/campus/site.ts'
import { buildBuilding } from '../src/campus/building.ts'
import { rearCourtWalk } from '../src/campus/rear-court.ts'
import type { SitePoint } from '../src/campus/site-plan.ts'
import { moveWalker, WALKER_RADIUS, type Position } from '../src/movement.ts'

const site=buildSite(),hall=buildBuilding()
site.group.updateMatrixWorld(true)
const ground={...site,bounds:SITE_BOUNDS,solids:[...hall.solids,...site.solids],
  groundHeight:(x:number,z:number)=>site.rearCourtHeight(x,z)||hall.groundHeight(x,z),maxDrop:.24}

function towards(p:Position,[x,z]:SitePoint) {
  const dx=x-p.x,dz=z-p.z
  return moveWalker(p,-dz,dx,0,Math.hypot(dx,dz),ground)
}

test('both mapped branches link the north service road with the garden and the open passage',()=>{
  const path:SitePoint[]=[[0,23],[0,-40],[3.4,-67.8],rearCourtWalk[2],rearCourtWalk[3],
    rearCourtWalk[4],rearCourtWalk[0],rearCourtWalk[1],rearCourtWalk[2],[3.4,-67.8],[0,-40],[0,23]]
  let p={x:path[0][0],z:path[0][1]}
  for(const point of path.slice(1)) {
    p=towards(p,point)
    assert.ok(Math.hypot(p.x-point[0],p.z-point[1])<1e-6,`Blocked on the way to ${point}`)
  }
})

test('north stair rises, side grades and garden tie-in share their visible surface with the walker',()=>{
  const terrace=site.group.getObjectByName('C084 楼间双股步道与北口浅级')!
  for(const x of [-30.1,9.1,33.2]) for(const z of [-193,-191.8,-191.1,-190.5,-189.7,-168,-126,-120.5]) {
    const ray=new THREE.Raycaster(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0))
    const hit=ray.intersectObject(terrace)[0]
    assert.ok(hit)
    // Ground finish is raised 31 mm to layer over the mapped base pavement.
    assert.ok(Math.abs(hit.point.y-.031-site.rearCourtHeight(x,z))<.0001,`Grade at (${x},${z})`)
  }
  assert.equal(site.rearCourtHeight(9.1,-193),0)
  assert.equal(site.rearCourtHeight(9.1,-160),.54)
  assert.equal(site.rearCourtHeight(3.2,-119.4),0)
})

test('hedge, planter and M004 dining wall stop a walker from the courtyard',()=>{
  const hedge=towards({x:-2.1,z:-155},[9.1,-155])
  assert.ok(hedge.x>=2.64 && hedge.x<=2.66)
  const planter=towards({x:9.1,z:-161},[22,-161])
  assert.ok(planter.x>14 && planter.x<15)
  const wall=towards({x:-5,z:-155},[-25,-155])
  assert.ok(wall.x>=-14.92 && wall.x< -14.75)
  assert.ok(site.isBuildingBlocked(wall.x-.16,wall.z,WALKER_RADIUS))
  assert.equal(site.isBuildingBlocked(wall.x,wall.z,WALKER_RADIUS),false)
  assert.match(site.outdoorLocation(9.1,-161),/食堂与创艺中心/)
})
