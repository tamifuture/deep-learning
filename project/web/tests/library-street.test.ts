import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildSite,SITE_BOUNDS } from '../src/campus/site.ts'
import { moveWalker } from '../src/movement.ts'
import { mappedRoads } from '../src/campus/mapped-context.ts'

const site=buildSite(),ground={...site,bounds:SITE_BOUNDS}
site.group.updateMatrixWorld(true)
const library=site.group.children.find(o=>o.userData.osmWay===1263980806)!
const ray=(mesh:THREE.Object3D,origin:THREE.Vector3,direction:THREE.Vector3)=>
  new THREE.Raycaster(origin,direction).intersectObject(mesh,true)[0]?.point
const down=new THREE.Vector3(0,-1,0),west=new THREE.Vector3(-1,0,0)

test('the registered west, middle and east library parts have distinct roofs over their actual ground plans',()=>{
  for(const [x,z,height] of [[-178,79,24.6],[-160,99,22.3],[-134,100,19.8],[-183,157,24.6]]) {
    const hit=ray(library,new THREE.Vector3(x,80,z),down)
    assert.ok(hit && Math.abs(hit.y-height)<.001,`roof over (${x},${z})`)
  }
  // The mapped north footprint has an open notch between the west head
  // and the 38.6 m eastern window field.
  assert.equal(ray(library,new THREE.Vector3(-159,80,85),down),undefined)
  assert.equal(site.isBuildingBlocked(-159,85,.3),false)
  const blocked=moveWalker({x:-178,z:70.4},-1,0,0,20,ground)
  assert.ok(blocked.z>73.78 && blocked.z<74)
})

test('the C121 overhang admits a walker from the mapped path to the actual recessed door and shelters that threshold',()=>{
  // Sample the interior of a glazed door leaf. The middle axis cuts the
  // thin metal astragal separating the pair at z=118.85.
  const east=new THREE.Vector3(-104.8,1.65,118.40)
  const doorGlass=library.getObjectByName('图书馆入口 · glass')!
  const hit=ray(doorGlass,east,west)!
  const stopped=moveWalker({x:east.x,z:east.z},0,-1,0,14,ground)
  assert.ok(hit && Math.abs(hit.x+110.82)<.015)
  assert.ok(stopped.x-hit.x>=.299 && stopped.x-hit.x<.46)
  assert.equal(site.isBuildingBlocked(-110.14,118.85,.3),false)
  const cover=(x:number,z:number)=>site.roofRects.some(r=>x>=r.minX && x<=r.maxX && z>=r.minZ && z<=r.maxZ)
  for(const [x,z,expected] of [[-106.8,118.85,false],[-108.5,118.85,true],
    [-110.4,118.85,true],[-108.5,132,false]] as const) {
    assert.equal(cover(x,z),expected)
    if(expected) {
      const overhead=ray(library,new THREE.Vector3(x,2,z),new THREE.Vector3(0,1,0))
      assert.ok(overhead && overhead.y>3.38 && overhead.y<3.49)
    }
  }
  const flank=moveWalker({x:-104.8,z:115},0,-1,0,14,ground)
  assert.ok(Math.abs(flank.x+109.465)<.15)
})

test('plaza entry and the north-side walkway remain connected around the planted verge',()=>{
  const path=mappedRoads.find(r=>r.id===1568849853)!.points
  const [start,end]=path
  const dx=end[0]-start[0],dz=end[1]-start[1]
  const along=moveWalker({x:start[0],z:start[1]},-dz,dx,0,Math.hypot(dx,dz),ground)
  assert.ok(Math.hypot(along.x-end[0],along.z-end[1])<1e-6)
  const cross=moveWalker({x:-156,z:52.4},-1,0,0,18.05,ground)
  assert.ok(Math.abs(cross.z-70.45)<1e-6)
  const north=moveWalker(cross,0,1,0,51.9,ground)
  assert.ok(Math.abs(north.x+104.1)<1e-6)
  const court=site.group.getObjectByName('A54、C121 图书馆广场侧宽铺面')!
  for(const [x,z] of [[-51.6,116],[-69,122],[-99,115]])
    assert.ok(ray(court,new THREE.Vector3(x,3,z),down))
  const stone=site.group.getObjectByName('C121 图书馆广场侧景石 · 轮廓估算')!
  assert.ok(ray(stone,new THREE.Vector3(-59.5,5,113.96),down))
  const contact=moveWalker({x:-59.5,z:118},1,0,0,8,ground)
  const stoneBounds=new THREE.Box3().setFromObject(stone,true)
  assert.ok(Math.abs(contact.z-stoneBounds.max.z-.30)<.001)
})
