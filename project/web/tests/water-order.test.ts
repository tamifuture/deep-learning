import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as THREE from 'three'
import type {Reflector} from 'three/addons/objects/Reflector.js'
import {buildSite} from '../src/campus/site.ts'

test('water is drawn before the moving screen view and uses current shadows and animated geometry', t=>{
  const scene=new THREE.Scene(), site=buildSite(scene)
  scene.add(site.group)
  site.setRainSurface(true)
  scene.updateMatrixWorld(true)
  const mirror=scene.getObjectByName('南广场中轴水景 R002 · 暂定尺寸') as Reflector
  const rt=mirror.getRenderTarget(), camera=new THREE.PerspectiveCamera(64,16/9,.09,690)
  camera.position.set(9,1.65,110)
  camera.lookAt(-2,16,-8)
  let target:THREE.WebGLRenderTarget|null=null
  let time=1000,phase='',draws:string[]=[]
  t.mock.method(performance,'now',()=>time)
  const shadowMap={autoUpdate:false,needsUpdate:false}
  // Scene hooks receive the current render target as argument four.
  type StartView=(renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.Camera,target:THREE.WebGLRenderTarget|null)=>void
  const beginView=(eye:THREE.Camera)=>(scene.onBeforeRender as unknown as StartView).call(scene,renderer,scene,eye,target)
  const renderer={
    xr:{enabled:false},shadowMap,state:{buffers:{depth:{setMask(){}}}},
    getRenderTarget(){return target},
    setRenderTarget(next:THREE.WebGLRenderTarget|null){target=next},
    render(_world:THREE.Scene,eye:THREE.Camera){
      draws.push(phase)
      beginView(eye)
    },
  } as unknown as THREE.WebGLRenderer
  function frame(message:string,expected:string[],between?:()=>void) {
    camera.updateMatrixWorld()
    const original=mirror.matrixWorld.clone(),viewport=rt.viewport.clone()
    draws=[]
    phase='early'
    beginView(camera)
    between?.()
    phase='surface'
    if(mirror.visible)mirror.onBeforeRender(renderer,scene,camera,mirror.geometry,mirror.material as THREE.Material,site.group)
    assert.deepEqual(draws,expected,message)
    assert.equal(target,null)
    assert.ok(mirror.matrixWorld.equals(original) && rt.viewport.equals(viewport),message+' restored state')
    time+=6
  }
  frame('first capture',['surface'])
  frame('cached static camera',[])
  camera.position.x+=.001;frame('tiny movement',['early'])
  camera.rotation.y+=.001;frame('tiny turn',['early'])
  camera.fov+=.3;camera.updateProjectionMatrix();frame('lens',['early'])
  shadowMap.needsUpdate=true
  frame('new shadow map while stationary',['surface'],()=>{shadowMap.needsUpdate=false})
  camera.position.x+=.02;shadowMap.needsUpdate=true
  frame('pending shadow map',['surface']);shadowMap.needsUpdate=false
  site.updateReflections('outside',true);frame('door moves while standing',['surface'])
  site.updateReflections('outside',true);camera.position.x+=.01;frame('gate moves while walking',['surface'])
  site.updateReflections('xfCorridor');camera.position.x+=.05;frame('sheltered corridor',[])
  site.updateReflections('outside');frame('outside on changed pose',['early'])
  time+=128;frame('stationary rain refresh',['surface'])
  site.setRainSurface(false);camera.position.x+=.01;frame('change in wet surface',['surface'])
  camera.position.x+=.01
  frame('a nested mirror overwrote the water before the main draw',['early','other eye','surface'],()=>{
    const otherEye=camera.clone()
    otherEye.position.x+=2;otherEye.updateMatrixWorld()
    phase='other eye'
    mirror.onBeforeRender(renderer,scene,otherEye,mirror.geometry,mirror.material as THREE.Material,site.group)
  })
  camera.position.set(780,30,780);camera.lookAt(900,40,900);frame('no visible receiving surfaces',[])
})
