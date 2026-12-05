import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import { dormEight, dormNine } from '../src/campus/dormitory-plan.ts'
import { sportsStreetRoads } from '../src/campus/sports-street.ts'
import { buildSite, SITE_BOUNDS } from '../src/campus/site.ts'
import { moveWalker } from '../src/movement.ts'

const site=buildSite(), ground={...site,bounds:SITE_BOUNDS}
site.group.updateMatrixWorld(true)
const map=JSON.parse(readFileSync(new URL('../../references/video-analysis/phase9-dorms-map.geojson',import.meta.url),'utf8'))
function points(id:number):number[][] {
  return map.features.find((f:{id:string})=>f.id==='way/'+id).properties.local_xz
}
function walk(x:number,z:number,toX:number,toZ:number) {
  return moveWalker({x,z},z-toZ,toX-x,0,Math.hypot(toX-x,toZ-z),ground)
}

test('the registered 8/9 wing outlines and service centreline meet the mapped north return',()=>{
  assert.deepEqual(dormEight,points(1263691238))
  assert.deepEqual(dormNine,points(1263691243))
  const route=points(1263691262)
  assert.deepEqual(sportsStreetRoads.find(road=>road.id===1263691262)?.points,route)
  assert.deepEqual(route.at(-1),points(1263691261)[5])
  const corners=[...route,...points(1263691261).slice(0,5).reverse(),[208.3,-275.3],[117.1,-275.5]]
  for(const [i,[x,z]] of corners.slice(1).entries()){
    const result=walk(corners[i][0],corners[i][1],x,z)
    assert.ok(Math.hypot(result.x-x,result.z-z)<.001,'blocked approaching '+[x,z])
  }
})

test('both folded walls, the parked bicycles and the clipped hedge stop pedestrians',()=>{
  const west=walk(117.1,-297,104,-297),east=walk(117.1,-320,129,-320)
  assert.ok(west.x>109.20 && west.x<109.49)
  assert.ok(east.x>123.60 && east.x<123.93)
  const bike=walk(186.2,-275.4,186.2,-283)
  assert.ok(bike.z< -276.7 && bike.z> -278.2)
  const hedge=walk(132,-277,132,-285)
  assert.ok(hedge.z> -280.22 && hedge.z< -279.92)
  const caster=new THREE.Raycaster(new THREE.Vector3(132,1,-276),new THREE.Vector3(0,-1,0))
  const floor=site.group.getObjectByName('C144–153 实验楼外砖步道与南横街人行缘')!
  assert.ok(Math.abs(caster.intersectObject(floor)[0].point.y-.026)<.001)
  assert.equal(site.outdoorLocation(158,-275.5),'9 号宿舍南侧单车巷')
  assert.equal(site.outdoorLocation(117,-310),'8、9 号宿舍之间')
})
