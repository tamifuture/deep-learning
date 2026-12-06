import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MeshStandardMaterial, ShaderLib, Vector3, Vector2, type WebGLRenderer } from 'three'
import { createStreetReflections, streetReflectionPoint, transportGutterShape } from '../src/campus/street-reflections.ts'
import { streetLightLayout } from '../src/campus/street-light-layout.ts'

function program(material:MeshStandardMaterial) {
  const shader={...ShaderLib.standard,uniforms:{...ShaderLib.standard.uniforms}}
  material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0],{} as WebGLRenderer)
  return shader
}

test('the first west-street lamp mirrors into the C28 gutter from walking eye height',()=>{
  const eye=new Vector3(211.78,1.65,-29.5), lamp=new Vector3(211.96,5.32,-44), plane=.036
  const mark=streetReflectionPoint(eye,lamp,plane)!
  assert.ok(mark.x>211.81 && mark.x<211.84 && mark.z>-32.91 && mark.z< -32.88)
  const reflected=mark.clone().sub(eye).normalize().reflect(new Vector3(0,1,0))
  assert.ok(reflected.distanceTo(lamp.clone().sub(mark).normalize())<1e-10)
  const other=streetReflectionPoint(eye.clone().add(new Vector3(2,0,0)),lamp,plane)!
  assert.ok(other.x-mark.x>1.52 && other.x-mark.x<1.54)
  assert.equal(streetReflectionPoint(new Vector3(211,0,-33),lamp,plane),null)
})

test('both wet receivers share the emitter geometry, time and independent reflection switch',()=>{
  const asphalt=new MeshStandardMaterial(),puddle=new MeshStandardMaterial()
  const oldWetness={value:.72}
  asphalt.onBeforeCompile=shader=>{shader.uniforms.existingWetness=oldWetness}
  const fx=createStreetReflections(asphalt,puddle,[streetLightLayout.find(l=>l.id==='sports-west-1')!])
  const road=program(asphalt).uniforms,clear=program(puddle).uniforms
  assert.equal(road.existingWetness,oldWetness)
  const data=clear.wetFixtureData.value.image.data as Float32Array
  assert.deepEqual([...data.slice(0,3)].map(n=>+n.toFixed(2)),[211.96,5.32,-44])
  assert.deepEqual([...data.slice(4,8)].map(n=>+n.toFixed(2)),[-1,0,.53,.18])
  assert.equal(road.wetStreetOn,clear.wetStreetOn)
  fx.setEnabled(true);fx.update(4.2)
  assert.equal(road.wetStreetOn.value,1);assert.equal(clear.wetStreetTime.value,4.2)
  fx.setEnabled(false)
  assert.equal(clear.wetStreetOn.value,0);assert.equal(road.existingWetness.value,.72)
})

test('the gutter and coarse paving select local street lamps with a four-candidate tile limit',()=>{
  const asphalt=new MeshStandardMaterial(),paving=new MeshStandardMaterial(),apron=paving.clone()
  const fx=createStreetReflections(asphalt,new MeshStandardMaterial(),streetLightLayout,paving)
  fx.addPaving(apron)
  const u=program(apron).uniforms,origin=u.wetTileOrigin.value,tiles=u.wetLampTiles.value.image
  function selected(x:number,z:number) {
    const cell=Math.floor((z-origin.y)/6)*tiles.width+Math.floor((x-origin.x)/6)
    const ids=tiles.data.slice(cell*4,cell*4+4) as Float32Array
    return [...ids].filter(n=>n>0).map(n=>streetLightLayout[n-1].id)
  }
  for(const [point,expected] of [
    [[211.82,-32.9],'sports-west-1'],[[-50.4,343],'academic-road-9'],
    [[-63,293],'transport-entrance-south'],[[-102,107],'library-entrance-north'],
    [[24.6,52.4],'crossroad-7'],[[0,-43],'rear-west-apron'],
  ] as const) assert.ok(selected(...point).includes(expected),expected)
  // Across the M004 east library wall, this nearby entrance lamp is occluded.
  assert.ok(!selected(-120,107).includes('library-entrance-north'))
  assert.deepEqual(selected(205,144),[])
  assert.ok(tiles.data.length===tiles.width*tiles.height*4)
  assert.equal(program(asphalt).uniforms.wetLampTiles.value,u.wetLampTiles.value)
  assert.equal(program(paving).uniforms.wetLampTiles.value,u.wetLampTiles.value)
  const rim=transportGutterShape().getPoints()
  const span=(axis:'x'|'y')=>Math.max(...rim.map(p=>p[axis]))-Math.min(...rim.map(p=>p[axis]))
  assert.ok(span('x')<1 && span('y')>9 && rim.every((p:Vector2)=>p.x<-50 && -p.y<350))
})
