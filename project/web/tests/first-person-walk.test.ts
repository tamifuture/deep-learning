import { strict as assert } from 'node:assert'
import test from 'node:test'
import { FirstPersonWalk } from '../src/first-person-walk.ts'

test('crouch eases under a low header and standing restores clearance after leaving it', () => {
  const walk = new FirstPersonWalk()
  for (let i=0;i<60;i++) walk.advance(1/60,0,0,false,true,3)
  assert.ok(walk.eye < 1.16)
  for (let i=0;i<60;i++) walk.advance(1/60,0,0,false,false,1.36)
  assert.ok(walk.eye <= 1.26)
  for (let i=0;i<60;i++) walk.advance(1/60,0,0,false,false,4)
  assert.ok(walk.eye > 1.64)
})
test('jump respects the header, lands once, and cannot repeat in mid-air', () => {
  const walk = new FirstPersonWalk()
  walk.jump()
  let peak=0
  for(let i=0;i<100;i++){
    walk.advance(.016,0,0,false,false,2)
    peak=Math.max(peak,walk.altitude)
    if(i===4) walk.jump()
    assert.ok(walk.eye + walk.altitude <= 1.901)
  }
  assert.ok(peak > .15)
  assert.equal(walk.altitude,0)
})
test('diagonal run is normalized, release decelerates and reset clears movement', () => {
  const walk=new FirstPersonWalk()
  for(let i=0;i<60;i++) walk.advance(1/60,1,1,true,false,10)
  assert.ok(Math.abs(Math.hypot(walk.forward,walk.right)-4.7)<.02)
  const speed=walk.speed
  walk.advance(.016,0,0,false,false,10)
  assert.ok(walk.speed<speed && walk.speed>0)
  walk.reset()
  assert.equal(walk.speed,0)
})
