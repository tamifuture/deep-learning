import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { addAthleticsStands } from '../src/campus/athletics-stands.ts'
import { buildSite } from '../src/campus/site.ts'
import { shelteredBy } from '../src/campus/weather.ts'

test('west terrace doors and projecting fins meet the walker at the visible face',()=>{
  const group=new THREE.Group(), blocked=addAthleticsStands(group)
  group.updateMatrixWorld(true)
  const ray=new THREE.Raycaster()
  for(const [z,expectedX] of [[-254.68,217.03],[-204.35,215.77]]) {
    ray.set(new THREE.Vector3(213,1.28,z),new THREE.Vector3(1,0,0))
    const hit=ray.intersectObjects(group.children)[0]
    assert.ok(hit && Math.abs(hit.point.x-expectedX)<.10,`visible street face at ${z}`)
    assert.equal(blocked(hit.point.x-.09,z,.01),false)
    assert.equal(blocked(hit.point.x+.09,z,.01),true)
  }
})

test('street markings stop at the intersection, and rain stops under the new west porch',()=>{
  const site=buildSite()
  site.group.updateMatrixWorld(true)
  const yellow=site.group.getObjectByName('馆场沿街 · 黄色中线')!
  const white=site.group.getObjectByName('馆场沿街 · 白色边线与路口横道')!
  const ray=new THREE.Raycaster()
  function painted(mesh:THREE.Object3D,x:number,z:number) {
    ray.set(new THREE.Vector3(x,1,z),new THREE.Vector3(0,-1,0))
    return ray.intersectObject(mesh).length>0
  }
  assert.ok(painted(yellow,207.82,-138))
  assert.ok(painted(white,211.48,-138))
  assert.equal(painted(yellow,207.6,-67),false)
  assert.ok(painted(white,207.58,-61.1))
  assert.equal(shelteredBy(site.roofRects,232,1.65,-26),true)
  assert.equal(shelteredBy(site.roofRects,221,1.65,-26),false)
})
