import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LOD, Mesh, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { buildBuilding, WIND_PASSAGE } from '../src/campus/building.ts'
import { shelteredBy } from '../src/campus/weather.ts'
import { moveWalker, WALKER_RADIUS } from '../src/movement.ts'

const building=buildBuilding()
const {group}=building
group.updateMatrixWorld(true)
function cast(x:number,y:number,z:number,dx:number,dy:number,dz:number,far:number) {
  return new Raycaster(new Vector3(x,y,z),new Vector3(dx,dy,dz).normalize(),0,far).intersectObjects(group.children)
}
const surface={solids:building.solids,bounds:{minX:-100,maxX:100,minZ:-80,maxZ:80},groundHeight:building.groundHeight}

test('rain cover follows both porticos and the annex roofs while courtyards stay exposed',()=>{
  const sheltered = [[0,2,3],[0,2,-28],[0,2,-13],[49,2,12],[68,2,23]]
  const exposed = [[0,2,9],[0,2,-36],[31,2,11],[70,2,-28],[0,10,5]]
  for(const [expected,samples] of [[true,sheltered],[false,exposed]] as const) {
    for(const [x,y,z] of samples) {
      assert.equal(shelteredBy(building.roofRects,x,y,z),expected)
      assert.equal(cast(x,y,z,0,1,0,70).length>0,expected)
    }
  }
})

test('open standing and overhead sight lines connect the two porticos',()=>{
  for(const x of [0,4,-4]) for(const y of [1.65,2.55,6.20]) {
    assert.equal(cast(x,y,5.85,0,0,-1,35.2).length,0)
  }
  for(const z of [-.2,-10,-23,-25.8]) {
    const floor=cast(0,3,z,0,-1,0,5)[0]
    const ceiling=cast(0,3,z,0,1,0,10)[0]
    assert.ok(floor && ceiling)
    assert.ok(Math.abs(floor.point.y-building.groundHeight(0,z))<.001)
    assert.ok(Math.abs(ceiling.point.y-WIND_PASSAGE.soffit)<.001)
  }
})

test('south annex masonry has measured depth, open windows and distance culling',()=>{
  const patch=group.children.find(o=>o instanceof LOD && o.name==='South annex masonry relief' &&
    Math.abs(o.position.x+72.35)<.06)
  assert.ok(patch instanceof LOD)
  const relief=patch.levels[0].object
  assert.ok(relief instanceof Mesh)
  const height=relief.geometry.getAttribute('position')
  let max=0,min=1
  for(let i=0;i<height.count;i++) {
    const z=height.getZ(i)
    if(z>.0001)min=Math.min(min,z)
    max=Math.max(max,z)
  }
  assert.ok(min<.006 && max>.012 && max<.015)
  const camera=new PerspectiveCamera()
  for(const [distance,visible] of [[2,true],[22,false]] as const) {
    camera.position.copy(patch.position).z+=distance
    camera.updateMatrixWorld()
    patch.update(camera)
    assert.equal(relief.visible,visible)
  }
  const ray=new Raycaster(new Vector3(-74.125,2.5,32.1),new Vector3(0,0,-1),0,1)
  assert.equal(ray.intersectObject(relief).length,0)
})

test('eight square shafts coincide with their collision edges on both axes',()=>{
  const {columnXs,columnZs,columnWidth}=WIND_PASSAGE
  assert.equal(columnXs.length*columnZs.length,8)
  const margin=columnWidth/2+WALKER_RADIUS
  for(const z of columnZs) for(const x of columnXs) {
    const front=cast(x,2.55,z+2,0,0,-1,4)[0]
    const side=cast(x+2,2.55,z,-1,0,0,4)[0]
    assert.ok(Math.abs(front.point.z-z-columnWidth/2)<1e-5)
    assert.ok(Math.abs(side.point.x-x-columnWidth/2)<1e-5)
    assert.ok(Math.abs(moveWalker({x,z:z+2},1,0,0,4,surface).z-z-margin)<1e-6)
    assert.ok(Math.abs(moveWalker({x:x+2,z},0,-1,0,4,surface).x-x-margin)<1e-6)
    for(const fy of [.96,2.55,7.9]) assert.ok(cast(x,fy,z+1,0,0,-1,1)[0])
  }
})

test('third floor and annex necks have clear human-height openings in the shell',()=>{
  for(const y of [9.0,10.41,11.2]) assert.equal(cast(-50,y,-4.5,1,0,0,100).length,0)
  for(const x of [-48.6,48.6]) for(const y of [1.25,2.55,6.25,10.41]) {
    assert.equal(cast(x,y,-5,0,0,1,28).length,0)
  }
  for(const z of [-13,-4.5]) {
    const from={x:-19,z}
    const p=moveWalker(from,0,1,0,38,{...surface,solids:building.solidsAt(8.76)})
    assert.ok(Math.abs(p.x-19)<1e-6)
  }
})

test('a classroom window in each projecting wing is transparent from within',()=>{
  // The lecture and seminar rooms face the fourth bay from their inner ends.
  for(const side of [-1,1]) {
    const x=side*(40.4+42.6/12*3.5+.33)
    const hits=cast(x,2.55,30.8,0,0,1,5)
    assert.ok(hits.length>0)
    for(const hit of hits) {
      assert.ok('material' in hit.object)
      const mat=hit.object.material as {name:string;transparent:boolean;opacity:number}
      assert.equal(mat.name,'clearGlass')
      assert.ok(mat.transparent && mat.opacity<.25)
    }
  }
})
