import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Raycaster, Vector3 } from 'three'
import { CAMPUS_WALK_SPEED, EYE_HEIGHT, moveWalker } from '../src/movement.ts'
import { buildBuilding } from '../src/campus/building.ts'
import { buildInterior } from '../src/campus/interior.ts'
import { FLOOR_ONE, FLOOR_TWO, FLOOR_THREE, STAIR, doors, storeys } from '../src/campus/interior-layout.ts'

const bounds = {minX:-100,minZ:-90,maxX:100,maxZ:90}
const plusZ = new Vector3(0,0,1)
const shell=buildBuilding()
function walker(interior: ReturnType<typeof buildInterior>, x:number,z:number,feet:number) {
  const camera = new Vector3(x,feet+EYE_HEIGHT,z)
  const levels: number[] = []
  function step(dx:number,dz:number,count:number,distance=.1) {
    for(let i=0;i<count;i++) {
      const oldFeet=camera.y-EYE_HEIGHT
      const height=(x:number,z:number)=>interior.groundHeight(x,z,oldFeet)??shell.groundHeight(x,z)
      const p=moveWalker(camera,-dz,dx,0,distance,{
        bounds,solids:shell.solidsAt(oldFeet).concat(interior.solidsAt(oldFeet)),groundHeight:height,maxDrop:.24,
      })
      camera.set(p.x,height(p.x,p.z)+EYE_HEIGHT,p.z)
      interior.update(distance/CAMPUS_WALK_SPEED,camera,true)
      levels.push(Number((camera.y-EYE_HEIGHT).toFixed(4)))
    }
  }
  function to(x:number,z:number) {
    const dx=x-camera.x,dz=z-camera.z
    assert.ok(Math.min(Math.abs(dx),Math.abs(dz))<.001)
    step(Math.sign(dx)*Number(Math.abs(dx)>.001),Math.sign(dz)*Number(Math.abs(dz)>.001),Math.round(Math.max(Math.abs(dx),Math.abs(dz))/.1))
    assert.ok(Math.hypot(camera.x-x,camera.z-z)<.011,'blocked at '+camera.x.toFixed(2)+','+camera.z.toFixed(2)+' en route to '+x+','+z)
  }
  return {camera,levels,step,to}
}

test('one second of campus walking covers the configured distance at 10, 60 and 144 FPS',()=>{
  const interior=buildInterior()
  for(const fps of [10,60,144]) {
    const w=walker(interior,0,23,0)
    w.step(0,-1,fps,CAMPUS_WALK_SPEED/fps)
    assert.ok(Math.abs((23-w.camera.z)-CAMPUS_WALK_SPEED)<1e-8,`travelled ${23-w.camera.z} m at ${fps} FPS`)
  }
})

test('100 ms walking frames climb and descend an annex stair and stop at a closed door',()=>{
  const interior=buildInterior()
  const longStep=CAMPUS_WALK_SPEED*.1
  const stairs=walker(interior,-STAIR.firstX,-7.9,FLOOR_ONE)
  const flightFrames=Math.ceil(7.35/longStep)
  stairs.step(0,-1,flightFrames,longStep)
  assert.ok(Math.abs(stairs.camera.y-EYE_HEIGHT-FLOOR_TWO)<1e-8)
  stairs.step(0,1,flightFrames,longStep)
  assert.ok(Math.abs(stairs.camera.y-EYE_HEIGHT-FLOOR_ONE)<1e-8)
  const door=walker(interior,-55,18,FLOOR_ONE)
  door.step(0,1,Math.ceil(4/longStep),longStep)
  assert.ok(door.camera.z>19.5 && door.camera.z<19.7)
  assert.match(interior.interaction(door.camera,plusZ)??'',/开门/)
})

test('both real annex stairs reach the intermediate landing and connect across the third floor',()=>{
  const interior=buildInterior()
  const w=walker(interior,0,-5,FLOOR_ONE)
  w.to(-34,-5); w.to(-34,-16)
  assert.equal(interior.state(w.camera).floor,2)
  assert.equal(new Set(w.levels).size,STAIR.count+1)
  w.to(-42.5,-16); w.to(-42.5,-5); w.to(-21,-5)
  assert.ok(Math.abs(w.camera.y-EYE_HEIGHT-FLOOR_TWO)<1e-8)
  w.to(-42.5,-5); w.to(-42.5,-16); w.to(-38,-16); w.to(-38,-5)
  assert.equal(interior.state(w.camera).floor,3)
  assert.equal(new Set(w.levels).size,2*STAIR.count+1)
  w.to(0,-5)
  assert.equal(interior.state(w.camera).room,'bridge')
  w.to(38,-5)
  assert.ok(Math.abs(w.camera.y-EYE_HEIGHT-FLOOR_THREE)<1e-8)
  w.to(38,-16); w.to(34,-16); w.to(34,-5)
  assert.equal(interior.state(w.camera).floor,1)
  assert.ok(Math.abs(w.camera.y-EYE_HEIGHT-FLOOR_ONE)<1e-8)
  assert.ok(w.levels.every((v,i)=>i===0 || Math.abs(v-w.levels[i-1])<.19))
})

test('each classroom and washroom has its door in the actual forward wing and admits a walker',()=>{
  const interior=buildInterior()
  for(const d of doors) {
    const feet=d.floor===1?FLOOR_ONE:FLOOR_TWO
    const side=Math.sign(d.x), w=walker(interior,side*48.6,-5,feet)
    w.to(side*48.6,18); w.to(d.x,18); w.step(0,1,28)
    assert.ok(w.camera.z>19.5 && w.camera.z<19.7)
    assert.match(interior.interaction(w.camera,plusZ)??'',/开门/)
    assert.equal(interior.interaction(w.camera,plusZ.clone().negate()),null)
    interior.interact(w.camera,plusZ)
    for(let i=0;i<20;i++) interior.update(.04,w.camera,true)
    w.step(0,1,5)
    interior.interact(w.camera,plusZ.clone().negate())
    for(let i=0;i<60;i++) interior.update(.02,w.camera,true)
    assert.equal(interior.state(w.camera).doors[d.id],true)
    w.step(0,1,18)
    assert.equal(interior.state(w.camera).room,d.id)
    assert.ok(interior.state(w.camera).visibleZones.includes(d.id))
    assert.ok(Math.abs(w.camera.x)>40 && w.camera.z>20)
  }
})

test('the open first floor, restricted second floor and enclosed bridge have distinct edge conditions',()=>{
  const interior=buildInterior()
  const x=-21
  for(const f of storeys) {
    const y=[FLOOR_ONE,FLOOR_TWO,FLOOR_THREE][f-1]
    const w=walker(interior,x,-5,y)
    w.step(1,0,30)
    assert.equal(w.camera.x> -20,f!==2)
    if(f===2) continue
    assert.equal(interior.state(w.camera).room,f===1?'tunnel':'bridge')
    if(f===3) {
      w.step(0,1,70)
      assert.ok(w.camera.z< -2.35 && w.camera.z> -2.5)
    }
  }
})

test('rendered floors support the route and clear two metres above every physical stair tread',()=>{
  const interior=buildInterior()
  shell.group.updateMatrixWorld(true)
  interior.group.updateMatrixWorld(true)
  const objects=[shell.group,interior.group]
  const ray=new Raycaster()
  function check(x:number,y:number,z:number) {
    ray.set(new Vector3(x,y+.035,z),new Vector3(0,-1,0))
    ray.far=.055
    assert.ok(ray.intersectObjects(objects,true).length>0,'missing floor at '+[x,y,z])
    ray.set(new Vector3(x,y+.04,z),new Vector3(0,1,0))
    ray.far=2.02
    assert.equal(ray.intersectObjects(objects,true).length,0,'blocked headroom at '+[x,y,z])
  }
  for(const side of [-1,1]) {
    for(const low of [1,2] as const) {
      const lower=low===1?FLOOR_ONE:FLOOR_TWO, upper=low===1?FLOOR_TWO:FLOOR_THREE
      for(let step=0;step<STAIR.count;step++) {
        const z=low===1?STAIR.near-(step+.5)*STAIR.tread:STAIR.far+(step+.5)*STAIR.tread
        check(side*(low===1?STAIR.firstX:STAIR.secondX),lower+(step+1)*(upper-lower)/STAIR.count,z)
      }
    }
    for(const [x,z] of [[19.5,-5],[21,-5],[48.6,-5],[48.6,.2],[48.6,16.2],[55,18]]) {
      check(side*x,FLOOR_ONE,z)
      check(side*x,FLOOR_THREE,z)
    }
    check(side*36,FLOOR_TWO,-16)
  }
  check(0,FLOOR_THREE,-5)
})

test('the interior finish leaves the annex side windows clear on every walkable floor',()=>{
  const interior=buildInterior()
  const objects=[shell.group,interior.group]
  for(const obj of objects) obj.updateMatrixWorld(true)
  for(const side of [-1,1]) for(const floor of [FLOOR_ONE,FLOOR_TWO,FLOOR_THREE]) {
    const ray=new Raycaster(new Vector3(side*45.05,floor+1.54,5.17),new Vector3(-side,0,0),0,1.50)
    const hits=ray.intersectObjects(objects,true)
    assert.ok(hits.length>0)
    for(const hit of hits)
      assert.equal((hit.object as {material?:{name:string}}).material?.name,'clearGlass')
  }
})
