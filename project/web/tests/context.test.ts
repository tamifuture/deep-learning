import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildSite, SITE_BOUNDS } from '../src/campus/site.ts'
import { mappedBuildings, mappedRoads } from '../src/campus/mapped-context.ts'
import { moveWalker, WALKER_RADIUS } from '../src/movement.ts'

const site = buildSite()
const ground = { ...site, bounds: SITE_BOUNDS }
site.group.updateMatrixWorld(true)

const neighbors = new Map<number, THREE.Object3D>()
site.group.traverse(object => {
  if (object.userData.osmWay) neighbors.set(object.userData.osmWay, object)
})

function hasSurfaceAt(object: THREE.Object3D, x: number, z: number) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0))
  return ray.intersectObject(object).length > 0
}

test('M004 named buildings and library links have roofs and collision at their registered locations', () => {
  // Samples inside each distinct M004 way. Hall-local +x points east-northeast,
  // and +z towards the flag plaza, south-southeast of the hall.
  const samples = [
    [1263691247, '体育馆', 285, -28],
    [1263803699, '南区食堂', -75, -155],
    [1263803700, '南区创艺中心', 55, -155],
    [1263980804, '图书馆会议室', -221, 115],
    [1263980806, '内蒙古大学图书馆', -145, 116],
    [1263980807, '', -196, 134],
    [1263980808, '', -196, 101],
    [1264094953, '交通楼', -74, 276],
  ] as const
  for (const [id, name, x, z] of samples) {
    assert.equal(mappedBuildings.find(feature => feature.id === id)?.name, name)
    const mesh = neighbors.get(id)
    assert.ok(mesh && hasSurfaceAt(mesh, x, z), `Roof over registered way ${id}`)
    assert.ok(site.isBuildingBlocked(x, z, WALKER_RADIUS), `Walk collision inside way ${id}`)
  }
})

test('the library courtyard stays open between its connectors and the east wall stops the walker', () => {
  // Two separate links close the ends of this courtyard, leaving open sky between them.
  for (const way of [1263980804, 1263980806, 1263980807, 1263980808]) {
    assert.equal(hasSurfaceAt(neighbors.get(way)!, -196, 115), false)
  }
  const courtyard = moveWalker({ x: -196, z: 108 }, -1, 0, 0, 16, ground)
  assert.ok(Math.abs(courtyard.z - 124) < 1e-7)
  const wall = moveWalker({ x: -104.8, z: 115 }, 0, -1, 0, 20, ground)
  // The mapped east facade interpolates to x≈-109.77 at z=115.
  assert.ok(wall.x > -109.48 && wall.x < -109.30)
  assert.equal(site.isBuildingBlocked(wall.x, wall.z, WALKER_RADIUS), false)
})

test('slanted gym wall contact includes the walker radius and follows the actual edge', () => {
  // Midpoint of [295,-59.1] → [307.6,-54.6]. At x=301.3 the wall is z=-56.85.
  assert.equal(site.isBuildingBlocked(301.3, -57.05, 0), false)
  assert.equal(site.isBuildingBlocked(301.3, -57.05, WALKER_RADIUS), true)
  assert.equal(site.isBuildingBlocked(301.3, -57.55, WALKER_RADIUS), false)
  const stopped = moveWalker({ x: 301.3, z: -66 }, -1, 0, 0, 26, ground)
  assert.ok(stopped.z >= -57.34 && stopped.z <= -57.16)
})

test('the recess between traffic-building wings admits walking all the way to its inner wall', () => {
  const mesh = neighbors.get(1264094953)!
  assert.equal(hasSurfaceAt(mesh, -114, 260), false)
  assert.equal(site.isBuildingBlocked(-114, 260, WALKER_RADIUS), false)
  const stopped = moveWalker({ x: -138, z: 260 }, 0, 1, 0, 100, ground)
  assert.ok(stopped.x > -82.55 && stopped.x < -82.32)
})

test('the two plaza side roads meet the transverse road and allow continuous walking', () => {
  const crossRoad = mappedRoads.find(road => road.id === 1263691257)!
  const asphalt = site.group.getObjectByName('M004 校园车道网络')
  assert.ok(asphalt && hasSurfaceAt(asphalt, 0, 52.4))
  assert.equal(hasSurfaceAt(asphalt, 0, 90), false)
  for (const [way, x] of [[1263691275, 53.3], [1263691277, -46.4]]) {
    const sideRoad = mappedRoads.find(road => road.id === way)!
    const [first, second] = sideRoad.points
    assert.deepEqual(first, [x, 52.4])
    assert.ok(crossRoad.points.some(([cx, cz]) => cx === first[0] && cz === first[1]))
    const junction = moveWalker({x: 0, z: 52.4}, 0, Math.sign(x), 0, Math.abs(x), ground)
    assert.ok(Math.abs(junction.x - x) < 1e-7)
    const dx = second[0] - first[0], dz = second[1] - first[1]
    assert.ok(hasSurfaceAt(asphalt, first[0] + dx / 2, first[1] + dz / 2))
    const along = moveWalker(junction, -dz, dx, 0, Math.hypot(dx, dz), ground)
    assert.ok(Math.hypot(along.x - second[0], along.z - second[1]) < 1e-7)
  }
})

test('the mapped west basin blocks at its actual bank and the previous provisional area is dry', () => {
  assert.equal(site.isWaterBlocked(-135, 0, WALKER_RADIUS), false)
  assert.equal(site.isWaterBlocked(-230, 0, WALKER_RADIUS), true)
  const bank = moveWalker({ x: -230, z: 55 }, 1, 0, 0, 60, ground)
  assert.ok(bank.z > 19.4 && bank.z < 19.85)
  assert.equal(site.isWaterBlocked(bank.x, bank.z, WALKER_RADIUS), false)
})
