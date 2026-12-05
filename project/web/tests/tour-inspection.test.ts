import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {ServiceRobots} from '../src/campus/service-robots.ts'

test('a visitor can hold a nearby cart for inspection and release it to continue its patrol',()=>{
  const scene=new THREE.Scene()
  const fleet=new ServiceRobots(scene,{bounds:{minX:-1000,maxX:1000,minZ:-1000,maxZ:1000},solids:[],groundHeight:()=>0})
  const start=fleet.snapshot()[0]
  const visitor=new THREE.Vector3(start.x,1.65,start.z+1.8)
  assert.equal(fleet.nearestForInspection(visitor)?.id,start.id)
  assert.equal(fleet.toggleInspection(visitor)?.paused,true)
  for(let i=0;i<24;i++)fleet.update(.1,visitor,0)
  const held=fleet.snapshot()[0]
  assert.deepEqual([held.x,held.z],[start.x,start.z])
  assert.equal(fleet.toggleInspection(visitor)?.paused,false)
  visitor.set(900,1.65,900)
  assert.equal(fleet.toggleInspection(visitor),undefined)
  for(let i=0;i<24;i++)fleet.update(.1,visitor,0)
  const moving=fleet.snapshot()[0]
  assert.ok(Math.hypot(moving.x-start.x,moving.z-start.z)>.1)
})
