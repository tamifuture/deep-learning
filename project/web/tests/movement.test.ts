import { deepEqual, ok } from 'node:assert/strict'
import { test } from 'node:test'
import { approachWalkSpeed, CAMPUS_SPRINT_SPEED, CAMPUS_WALK_SPEED, moveWalker } from '../src/movement.ts'

const close = (actual: number, expected: number) => ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`)

test('forward and strafe follow the camera and diagonal speed matches forward speed', () => {
  const start = { x: 0, z: 6 }
  const diagonal = moveWalker(start, 1, 1, 0, 1)
  close(Math.hypot(diagonal.x, diagonal.z - 6), 1)
  close(moveWalker(start, 1, 0, Math.PI / 2, 1).x, -1)
  close(moveWalker(start, 0, 1, Math.PI / 2, 1).z, 5)
  deepEqual(moveWalker(start, 0, 0, 0, 1), start)
})

test('a long forward step cannot tunnel through the box and backing away works', () => {
  const stopped = moveWalker({ x: 0, z: 6 }, 1, 0, 0, 12)
  close(stopped.z, 1.3)
  close(moveWalker(stopped, -1, 0, 0, 1).z, 2.3)
})

test('walker slides along a face and can walk around the box', () => {
  const sliding = moveWalker({ x: 0, z: 1.3 }, 1, 1, 0, 1)
  close(sliding.x, Math.SQRT1_2)
  close(sliding.z, 1.3)
  const around = moveWalker(sliding, 0, 1, 0, 2)
  close(moveWalker(around, 1, 0, 0, 4).z, -2.7)
})

test('the circular footprint can approach a corner and stays within all four outer edges', () => {
  const corner = moveWalker({ x: 1.68, z: 3 }, 1, 0, 0, 3)
  close(corner.z, 1.24)
  const outside = { x: 4, z: 4 }
  for (const sign of [-1, 1]) {
    close(moveWalker(outside, 0, sign, 0, 30).x, sign * 8.7)
    close(moveWalker(outside, -sign, 0, 0, 30).z, sign * 8.7)
  }
})

test('sprint ramps to running pace, eases back, and keeps diagonal displacement normalized',()=>{
  for (const fps of [30,60,144]) {
    let speed=CAMPUS_WALK_SPEED
    const dt=1/fps
    for(let i=0;i<Math.ceil(.25*fps);i++) {
      const next=approachWalkSpeed(speed,true,dt)
      ok(next>=speed && next<=CAMPUS_SPRINT_SPEED && next-speed<.6)
      speed=next
    }
    close(speed,CAMPUS_SPRINT_SPEED)
    const start={x:3,z:5}
    const end=moveWalker(start,1,1,0,speed*dt)
    close(Math.hypot(end.x-start.x,end.z-start.z),CAMPUS_SPRINT_SPEED*dt)
    for(let i=0;i<Math.ceil(.2*fps);i++) speed=approachWalkSpeed(speed,false,dt)
    close(speed,CAMPUS_WALK_SPEED)
  }
})
