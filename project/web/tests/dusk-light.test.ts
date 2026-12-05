import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildWeather } from '../src/campus/weather.ts'
import { buildBuilding } from '../src/campus/building.ts'

test('the visible passage slab shelters the south threshold, clears at both outside courts',()=>{
  const building=buildBuilding(),scene=new THREE.Scene()
  const weather=buildWeather(scene,new THREE.DirectionalLight(),new THREE.HemisphereLight(),
    building.group,new THREE.Group(),building.roofRects,building.windPassage)
  weather.enable(true)
  const rain=scene.getObjectByName('室外细雨') as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>
  const bounds=rain.material.uniforms.roofBounds.value as THREE.Vector4[]
  const tops=rain.material.uniforms.roofTops.value as number[]
  for(const [x,z,covered] of [[0,-.59,true],[5,-.36,true],[17.8,-.01,true],
    [0,3,true],[0,-28.7,true],[0,-31,false],[0,8,false]] as const){
    const eye=new THREE.Vector3(x,2.55,z)
    const inRainMask=bounds.some((r,i)=>eye.y<=tops[i]&&x>=r.x&&z>=r.y&&x<=r.z&&z<=r.w)
    assert.equal(weather.precipitation(eye),covered?'sheltered':'exposed',`eye at (${x},${z})`)
    assert.equal(inRainMask,covered,`rain shader at (${x},${z})`)
  }
})

test('wet-mode diffuse fill has a warm horizon, a cool opposite wall and a darker underside',()=>{
  const scene=new THREE.Scene()
  const sun=new THREE.DirectionalLight(), fill=new THREE.HemisphereLight()
  const weather=buildWeather(scene,sun,fill,new THREE.Group(),new THREE.Group(),[])
  const probe=scene.getObjectByProperty('type','LightProbe') as THREE.LightProbe
  assert.ok(probe && !probe.visible)
  weather.enable(true)
  assert.ok(probe.visible && fill.intensity===0)
  const irradiance=(x:number,y:number,z:number)=>
    probe.sh.getIrradianceAt(new THREE.Vector3(x,y,z).normalize(),new THREE.Vector3())
  // Compare the two directions in the same coordinates as the visible hotspot
  // and the actual cast shadows. Overcast sky still adds blue at both walls.
  const direction=sun.position.clone().sub(sun.target.position).normalize()
  const glow=irradiance(direction.x,0,direction.z), sky=irradiance(-direction.x,0,-direction.z)
  assert.ok(direction.y>0 && direction.y<.16)
  assert.ok(glow.x/glow.z>(sky.x/sky.z)*1.5 && sky.z>sky.x && glow.y>sky.y*1.15)
  assert.ok(irradiance(0,1,0).y>irradiance(0,-1,0).y*2)
  weather.enable(false)
  assert.ok(!probe.visible && fill.intensity>0)
})
