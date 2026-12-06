import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as THREE from 'three'
import {addStadiumGate} from '../src/campus/stadium-gate.ts'
import {WALKER_RADIUS, moveWalker} from '../src/movement.ts'

const outside=new THREE.Vector3(219.7,1.65,-103), east=new THREE.Vector3(1,0,0)
const opening='E  开门 · 田径场西南门', closing='E  关门 · 田径场西南门'

test('the southwest gate is shut on arrival and only responds when facing it at walking distance',()=>{
  const gate=addStadiumGate(new THREE.Group())
  assert.equal(gate.interaction(outside,east),opening)
  assert.equal(gate.interact(outside,east.clone().negate()),false)
  assert.equal(gate.interaction(new THREE.Vector3(215,1.65,-103),east),null)
  assert.equal(gate.interaction(outside,new THREE.Vector3(.2,1,0).normalize()),null)
  const ground={bounds:{minX:0,minZ:-200,maxX:250,maxZ:0},solids:[],isBuildingBlocked:gate.blocked}
  const stopped=moveWalker({x:215,z:-103},0,1,0,13,ground)
  assert.ok(stopped.x>220.8 && stopped.x<221.8)
  assert.equal(gate.interact(outside,east),true)
  assert.equal(gate.interaction(outside,east),closing)
  gate.update(2,outside)
  assert.equal(moveWalker(stopped,0,1,0,6,ground).x.toFixed(3),(stopped.x+6).toFixed(3))
  assert.equal(gate.blocked(216.1,-109.3,WALKER_RADIUS),true)
})

test('the moving panels stop and reopen before crossing a walker in the gap',()=>{
  const gate=addStadiumGate(new THREE.Group())
  const inside=new THREE.Vector3(223.6,1.65,-103), west=east.clone().negate()
  gate.interact(outside,east)
  gate.update(2,outside)
  assert.equal(gate.interact(inside,west),true)
  const crossing=new THREE.Vector3(221.82,1.65,-103)
  gate.update(3,crossing)
  assert.equal(gate.blocked(crossing.x,crossing.z,WALKER_RADIUS),false)
  assert.equal(gate.interaction(inside,west),closing)
  gate.interact(inside,west)
  gate.update(2,inside)
  assert.equal(gate.blocked(crossing.x,crossing.z,WALKER_RADIUS),true)
})

test('the walking blocker follows the rendered crossrail at intermediate panel positions',()=>{
  const group=new THREE.Group(), gate=addStadiumGate(group)
  const length=Math.hypot(8.9,9.8), tx=8.9/length, tz=9.8/length
  const normal=new THREE.Vector3(-tz,0,tx)
  const railEvidence=(expected:boolean[])=>{
    group.updateMatrixWorld(true)
    for(const [i,fraction] of [.10,.32,.51,.68,.90].entries()) {
      const x=216.1+8.9*fraction, z=-109.3+9.8*fraction
      const from=new THREE.Vector3(x,1.25,z).addScaledVector(normal,1)
      const ray=new THREE.Raycaster(from,normal.clone().negate(),0,2)
      assert.equal(ray.intersectObject(group).length>0,expected[i])
      assert.equal(gate.blocked(x,z,.14),expected[i])
    }
  }
  railEvidence([true,true,true,true,true])
  gate.interact(outside,east)
  gate.update(.625,outside)
  railEvidence([true,true,false,true,true])
  gate.update(.625,outside)
  railEvidence([true,false,false,false,true])
})

test('moving gate samples its shadow and captures both a final pose and a mid-stroke stop',()=>{
  const gate=addStadiumGate(new THREE.Group())
  assert.equal(gate.update(.016,outside),false)
  assert.equal(gate.shadowNeedsUpdate,false)
  gate.interact(outside,east)
  let refreshes=0
  for(let i=0;i<75;i++) {
    assert.equal(gate.update(1/60,outside),true)
    if(gate.shadowNeedsUpdate) refreshes++
  }
  assert.ok(refreshes>=10 && refreshes<=14)
  assert.equal(gate.shadowNeedsUpdate,true)
  assert.equal(gate.update(1/60,outside),false)
  assert.equal(gate.shadowNeedsUpdate,false)
  // A partial close moves between two captures, then runs into a walker
  // beside the parked panel. The last actual intermediate pose still renders.
  gate.interact(outside,east)
  assert.equal(gate.update(.04,outside),true)
  assert.equal(gate.shadowNeedsUpdate,false)
  const jamb=new THREE.Vector3(217.62,1.65,-107.76)
  assert.equal(gate.update(.04,jamb),false)
  assert.equal(gate.shadowNeedsUpdate,true)
})
