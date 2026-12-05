import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildBuilding } from '../src/campus/building.ts'
import { plazaCrest, crestFaceMaterial } from '../src/campus/zhuoyue-crest.ts'
import { views } from '../src/campus/views.ts'

test('the plaza seal fits R012 and is visible ahead of the grille from both plaza directions',()=>{
  const building=buildBuilding()
  building.group.updateMatrixWorld(true)
  const {centreX,centreY,frontZ,radius}=plazaCrest
  const centre=building.landmarks.seal
  const ref=views.standard
  const cam=new THREE.PerspectiveCamera(ref.fov,ref.aspect,.09,700)
  cam.position.set(...ref.position); cam.lookAt(...ref.target); cam.updateMatrixWorld()
  const pixel=(p:THREE.Vector3)=>{
    const v=p.clone().project(cam)
    return {x:(1+v.x)*640,y:(1-v.y)*853}
  }
  const actual=pixel(centre)
  assert.ok(Math.hypot(actual.x-715,actual.y-480)<4)
  const right=pixel(centre.clone().add(new THREE.Vector3(radius,0,0)))
  const left=pixel(centre.clone().sub(new THREE.Vector3(radius,0,0)))
  assert.ok(Math.abs(right.x-left.x-67)<3)
  for(const eye of [new THREE.Vector3(0,centreY,14),new THREE.Vector3(11,38,15),new THREE.Vector3(4,1.65,55)]) {
    const ray=new THREE.Raycaster(eye,centre.clone().sub(eye).normalize())
    const hit=ray.intersectObjects(building.group.children)[0]
    assert.equal(hit.object.name,'crestFace-crestFace')
    assert.ok(Math.abs(hit.point.z-frontZ)<.00005)
    assert.ok(hit.uv!.distanceTo(new THREE.Vector2(.5,.5))<.001)
  }
  // A point above and east of the centre must sample the same quadrant of the artwork.
  const ray=new THREE.Raycaster(new THREE.Vector3(centreX+.52,centreY+.5,5),new THREE.Vector3(0,0,-1))
  const hit=ray.intersectObjects(building.group.children)[0]
  assert.ok(hit.uv!.x>.60 && hit.uv!.y>.60)
  const face=crestFaceMaterial()
  assert.equal(face.emissive.getHex(),0)
  assert.equal(face.map!.colorSpace,THREE.SRGBColorSpace)
  assert.equal(face.bumpMap,face.roughnessMap)
  assert.equal(face.map!.minFilter,THREE.LinearMipmapLinearFilter)
  assert.ok(face.map!.anisotropy>=4)
})
