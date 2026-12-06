import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as THREE from 'three'
import {buildSite} from '../src/campus/site.ts'
import {southernLabBlocked,southernLabFootprint,southernHallFootprint} from '../src/campus/southern-labs.ts'
import {shelteredBy} from '../src/campus/weather.ts'
import {moveWalker,WALKER_RADIUS} from '../src/movement.ts'

const site=buildSite()
site.group.updateMatrixWorld(true)
const lab=site.group.getObjectByName('南校区实验楼 A 座 · 北化工与南生态')!
const hall=site.group.getObjectByName('西侧独立低楼 · 院落及折面屋顶')!
const both=[lab,hall]
test('the southeast court has a recessed glazed base behind its solid street plinth',()=>{
  const court=site.group.getObjectByName('东南道路与庭院背景 · 屋面影像配准，立面和低墙推定')!
  const fromGarden=(y:number)=>new THREE.Raycaster(new THREE.Vector3(336,y,694),
    new THREE.Vector3(0,0,1),0,6).intersectObject(court)[0]
  const foot=fromGarden(.21),pane=fromGarden(2.4)
  assert.ok(foot && pane)
  assert.ok(Math.abs(foot.point.z-697)<.002)
  assert.ok(Math.abs(pane.point.z-foot.point.z-.64)<.002)
  assert.ok(site.isBuildingBlocked(336,foot.point.z+.01,0))
  const jamb=new THREE.Raycaster(new THREE.Vector3(339,2.4,697.25),new THREE.Vector3(1,0,0),0,2)
    .intersectObject(court)[0]
  assert.ok(jamb && jamb.point.x>339.9 && jamb.face!.normal.x<-.99)
})

function ray(from:[number,number,number],dir:[number,number,number],limit=40) {
  return new THREE.Raycaster(new THREE.Vector3(...from),new THREE.Vector3(...dir),0,limit).intersectObjects(both)[0]
}
function walk(xStart:number,z:number,distance:number,feetStart=0) {
  let pos={x:xStart,z},feet=feetStart
  const levels=new Set([feet])
  const ground={solids:site.solids,isBuildingBlocked:site.isBuildingBlocked,
    bounds:{minX:-310,maxX:400,minZ:-340,maxZ:800},maxDrop:.24,
    groundHeight:(x:number,z:number)=>site.southernLabGroundHeight(x,z,feet)}
  for(let i=0;i<Math.ceil(Math.abs(distance)/.1);i++) {
    const step=Math.min(.1,Math.abs(distance)-i*.1)
    pos=moveWalker(pos,0,Math.sign(distance),0,step,ground)
    feet=ground.groundHeight(pos.x,pos.z);levels.add(+feet.toFixed(3))
  }
  return {...pos,feet,levels}
}

test('both college POIs fall in the same stepped building and the exterior courts remain open',()=>{
  assert.equal(lab.userData.osmWay,1265068062)
  assert.equal(hall.userData.osmWay,1328780574)
  assert.equal(southernLabFootprint.length,16)
  assert.equal(southernHallFootprint.length,4)
  for(const [x,z] of [[123.1,435.1],[114.8,578.3],[84,501]])
    assert.ok(southernLabBlocked(x,z,0))
  for(const [x,z] of [[118,459],[113,551],[151,504],[102,503]])
    assert.equal(southernLabBlocked(x,z,WALKER_RADIUS),false)
  for(const [x,z,y] of [[79.1,432.1,13.4],[108,435,16.52],[127,478,16.18]]) {
    const hit=ray([x,29,z],[0,-1,0])
    assert.ok(hit && Math.abs(hit.point.y-y)<.02)
  }
  assert.equal(ray([151,29,504],[0,-1,0]),undefined)
  const westHallRoof=ray([84,20,501],[0,-1,0])
  assert.ok(westHallRoof && westHallRoof.point.y>7.5 && westHallRoof.point.y<8.5)
})

test('the northern four steps lead under the canopy to the actual recessed glass, and the southern door is at grade',()=>{
  const north=walk(66.4,435.3,12)
  assert.deepEqual([...north.levels],[0,.15,.30,.45,.60])
  assert.ok(Math.abs(north.x-(74.8-WALKER_RADIUS))<.11)
  const northGlass=ray([66.4,1.8,435.48],[1,0,0])
  assert.ok(northGlass && Math.abs(northGlass.point.x-74.8)<.08)
  assert.equal(shelteredBy(site.roofRects,70.4,1.65,435.3),false)
  assert.equal(shelteredBy(site.roofRects,71.1,2.25,435.3),true)
  assert.ok(Math.abs(ray([71.1,2.25,435.3],[0,1,0])!.point.y-3.48)<.03)
  const south=walk(68,576.3,9)
  assert.equal(south.feet,0)
  assert.ok(Math.abs(south.x-(73.45-WALKER_RADIUS))<.11)
  assert.ok(Math.abs(ray([68,1.65,576.49],[1,0,0])!.point.x-73.45)<.08)
})

test('courtyard stairs reach the raised gallery and a separate ground-level route runs below its soffit',()=>{
  for(const z of [460.3,550.5]) {
    const top=walk(92.4,z,11)
    assert.equal(top.feet,2.64)
    assert.equal(top.levels.size,17)
    assert.ok(Math.abs(top.x-103.4)<.001)
    const stopped=walk(103.4,z,11,top.feet)
    assert.ok(stopped.x>110.09 && stopped.x<110.26)
    const down=walk(103.4,z,-12,top.feet)
    assert.equal(down.feet,0)
    assert.ok(Math.abs(down.x-91.4)<.001)
  }
  const below=walk(98,467,16)
  assert.equal(below.feet,0)
  assert.ok(Math.abs(below.x-114)<.001)
  assert.equal(shelteredBy(site.roofRects,106,1.65,467),true)
  assert.equal(shelteredBy(site.roofRects,106,4.29,467),false)
  assert.ok(Math.abs(ray([106,1.65,467],[0,1,0])!.point.y-2.38)<.02)
})
