import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import { addAthleticsField, athleticsLocation, athleticsPitch } from '../src/campus/athletics-field.ts'
import { moveWalker, WALKER_RADIUS } from '../src/movement.ts'

const group=new THREE.Group()
const surface={bounds:{minX:190,maxX:350,minZ:-305,maxZ:-60},solids:addAthleticsField(group)}
group.updateMatrixWorld(true)

test('the mapped pitch and the running lanes have distinct perimeters and visible ground across the southwest access',()=>{
  const source=JSON.parse(readFileSync(new URL('../../references/athletics/osm-control.geojson',import.meta.url),'utf8'))
  const pitch=source.features.find((f:{id:string})=>f.id==='way/1057853986')
  assert.deepEqual(athleticsPitch,pitch.properties.local_xz)
  const ray=new THREE.Raycaster()
  for(const [x,z,area] of [
    [234,-109,'田径场外侧缓冲区'],[245,-113,'田径跑道'],[250,-124,'田径场内场'],
    [257,-142,'田径场足球场'],[237,-155,'田径跑道'],
  ] as const) {
    assert.equal(athleticsLocation(x,z),area)
    ray.set(new THREE.Vector3(x,8,z),new THREE.Vector3(0,-1,0))
    assert.ok(ray.intersectObject(group,true).some(hit=>hit.point.y>.025 && hit.point.y<.08))
  }
  // The eastern toe is farther from the centre than the regular curved model.
  // These visible shoulder samples fell into the underlying lawn in the first pass.
  for(const [x,z] of [[335.1,-180],[279,-87.9],[277.2,-278.6]]) {
    assert.equal(athleticsLocation(x,z),'田径场外侧缓冲区')
    ray.set(new THREE.Vector3(x,8,z),new THREE.Vector3(0,-1,0))
    assert.ok(ray.intersectObject(group,true).some(hit=>Math.abs(hit.point.y-.031)<.001))
  }
  assert.equal(athleticsLocation(207,-68),undefined)
})

test('a walker can enter a football goal from the pitch and meets its back net and side posts',()=>{
  const front=-234.5, back=front-1.78
  const open=moveWalker({x:278.9,z:-231},1,0,0,4.5,surface)
  assert.ok(open.z<front-.6 && open.z>back+.3)
  const stopped=moveWalker(open,1,0,0,6,surface)
  assert.ok(Math.abs(stopped.z-(back+.035+WALKER_RADIUS))<.002)
  const post=moveWalker({x:278.9-3.66,z:-231},1,0,0,7,surface)
  assert.ok(post.z>front && post.z<front+.4)
})
