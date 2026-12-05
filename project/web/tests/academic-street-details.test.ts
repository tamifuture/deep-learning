import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import { academicFootways, academicGardens, addAcademicStreetDetails } from '../src/campus/academic-street-details.ts'
import { mappedRoads } from '../src/campus/mapped-context.ts'
import { buildSite } from '../src/campus/site.ts'

test('the four west library footways share the recorded junctions with the existing network', () => {
  const snapshot = JSON.parse(readFileSync(
    new URL('../../references/video-analysis/phase5-library-paths.geojson', import.meta.url), 'utf8'))
  assert.equal(academicFootways.length, 4)
  assert.equal(academicGardens.length, 2)
  for (const feature of [...academicFootways, ...academicGardens]) {
    const record = snapshot.features.find((f: {id: string}) => f.id === 'way/' + feature.id)
    const coords = record.properties.xz
    assert.deepEqual(feature.points, record.geometry.type === 'Polygon' ? coords.slice(0,-1) : coords)
  }
  const nodalPoints = (id: number) => [...mappedRoads, ...academicFootways].find(way => way.id === id)!.points
  for (const [a,b] of [[1263691257,1263980818],[1263980813,1263980818],[1263980818,1263980816],
                        [1263980816,1263980817],[1263980817,1263980813],[1263980817,1263691278],
                        [1263980816,1263980819],[1263980819,1263691256]]) {
    assert.ok(nodalPoints(a).some(p => nodalPoints(b).some(q => p[0] === q[0] && p[1] === q[1])), a+' / '+b)
  }
})

test('the rendered footway surface covers each segment of the library arc and its three connections', () => {
  const { group } = buildSite()
  group.updateMatrixWorld(true)
  const walk = group.getObjectByName('M004 校园道路人行缘与步骑行路径')
  assert.ok(walk instanceof THREE.Mesh)
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,-1,0), 0, 2)
  for (const way of academicFootways) {
    for (let i=1; i<way.points.length; i++) {
      const [ax,az] = way.points[i-1], [bx,bz] = way.points[i]
      ray.ray.origin.set((ax+bx)/2, 1, (az+bz)/2)
      const hits = ray.intersectObject(walk)
      assert.ok(hits.some(hit => Math.abs(hit.point.y-.023)<.001),
        `Missing pedestrian paving at the midpoint of way ${way.id}, segment ${i}`)
    }
  }
})

test('shallow kerbs return around the library junction and leave both transport entrance approaches open', () => {
  const group = new THREE.Group()
  const lane = new THREE.MeshStandardMaterial()
  addAcademicStreetDetails(group, lane)
  group.updateMatrixWorld(true)
  const kerbs = group.getObjectByName('C115、C132 教学街分节缘石')!
  const corners = group.getObjectByName('C115 图书馆北侧 T 口转弯铺面') as THREE.Mesh
  const top = (object: THREE.Object3D, x: number, z: number) =>
    new THREE.Raycaster(new THREE.Vector3(x,1,z), new THREE.Vector3(0,-1,0), 0,1).intersectObject(object)[0]?.point.y
  assert.equal(corners.material, lane)
  assert.ok(top(corners, -176.2, 47.3)! > .03)
  assert.equal(top(kerbs, -180.1, 47.8), undefined)
  assert.equal(top(kerbs, -47, 250), undefined)
  const road = mappedRoads.find(r => r.id === 1263691277)!.points
  const edgeX = (z: number) => {
    const i = road.findIndex(p => p[1] >= z)
    const [a,b] = [road[i-1], road[i]]
    return THREE.MathUtils.lerp(a[0],b[0],(z-a[1])/(b[1]-a[1]))-3.55
  }
  const height = top(kerbs,edgeX(235.3),235.3)!
  assert.ok(height > .07 && height < .14)
  for (const z of [250,284.7,291,308]) assert.equal(top(kerbs,edgeX(z),z), undefined)
})
