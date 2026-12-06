import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBuilding } from '../src/campus/building.ts'
import { buildSite, SITE_BOUNDS } from '../src/campus/site.ts'
import { axisPools, eastBasin, westLake, touchesWater } from '../src/campus/site-plan.ts'
import { moveWalker, WALKER_RADIUS } from '../src/movement.ts'

const building = buildBuilding()
const site = buildSite()
const ground = { ...site, bounds: SITE_BOUNDS, solids: [...site.solids, ...building.solids], groundHeight: building.groundHeight }

test('six south steps open directly into the wind passage along the plaza axis', () => {
  let p = {x:0,z:23}
  const levels = new Set<number>()
  for (let i=0;i<250;i++) {
    p=moveWalker(p,1,0,0,0.12,ground)
    levels.add(Number(ground.groundHeight(p.x,p.z).toFixed(2)))
  }
  assert.deepEqual([...levels],[0,0.15,0.30,0.45,0.60,0.75,0.90])
  assert.ok(Math.abs(p.z+7)<1e-7)
})

test('the high side of the landing cannot be climbed in one step', () => {
  const p = moveWalker({ x: 29, z: 3 }, 0, -1, 0, 15, ground)
  assert.ok(p.x > 23.7 && p.x < 23.9)
  assert.equal(building.groundHeight(p.x, p.z), 0)
})

test('the rear steps meet the interior grade with no collision at the open road-side entrance', () => {
  let p={x:0,z:-42}
  const levels=new Set<number>()
  for(let i=0;i<200;i++){
    p=moveWalker(p,-1,0,0,.12,ground)
    if(p.z<=-26) levels.add(Number(ground.groundHeight(p.x,p.z).toFixed(2)))
  }
  assert.deepEqual([...levels],[0,.15,.30,.45,.60,.75,.90,1.05])
  assert.ok(Math.abs(p.z+18)<1e-7)
  const atPier=moveWalker({x:20.8,z:-41},-1,0,0,21,ground)
  assert.ok(atPier.z < -29.8 && atPier.z > -30.5)
})

test('both water channels block entry, with a continuous crossing between them', () => {
  for (const pool of axisPools) {
    const z = (pool.minZ + pool.maxZ) / 2
    const edge = moveWalker({ x: 12, z }, 0, -1, 0, 28, ground)
    assert.ok(edge.x > pool.maxX && edge.x < pool.maxX + 1)
  }
  const crossed = moveWalker({ x: -14, z: 126 }, 0, 1, 0, 28, ground)
  assert.ok(Math.abs(crossed.x - 14) < 1e-8)
  for (const x of [-10, 10]) {
    const past = moveWalker({ x, z: 160 }, 1, 0, 0, 106, ground)
    assert.ok(Math.abs(past.z - 54) < 1e-8)
  }
})

test('pond edges and annexes remain solid along long diagonal and head-on moves', () => {
  for (const [ring, x, z] of [[eastBasin, 125, 98], [westLake, -230, 0]] as const) {
    assert.ok(touchesWater(ring, x, z, 0))
    assert.ok(site.isWaterBlocked(x, z, WALKER_RADIUS))
    const edge = moveWalker({ x, z: z + 66 }, 1, 0, 0, 110, ground)
    assert.ok(edge.z > z && !site.isWaterBlocked(edge.x, edge.z, WALKER_RADIUS))
  }
  for (const x of [-61, 61]) {
    const wall = moveWalker({ x, z: 45 }, 1, 0, 0, 80, ground)
    assert.ok(wall.z > 31 && wall.z < 33)
  }
})
