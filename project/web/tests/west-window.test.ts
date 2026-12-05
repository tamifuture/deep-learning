import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Matrix4,Mesh,Group,PerspectiveCamera,Vector3,Vector4} from 'three'
import {placeWestMirror,westGlassCoverage,westGlassZ,westWindowReflection} from '../src/campus/west-window-reflection.ts'

const cameraAt=(x:number,y:number,z:number,dz=-1)=>{
  const cam=new PerspectiveCamera(65,16/9,.09,690)
  cam.position.set(x,y,z);cam.lookAt(x,y,z+dz);cam.updateMatrixWorld()
  return cam
}
test('only a nearby exterior eye seeing the west sash can activate its local reflection',()=>{
  assert.equal(westGlassCoverage(cameraAt(-52,2.5,36)),1)
  assert.equal(westGlassCoverage(cameraAt(-52,2.5,36,1)),0)
  assert.equal(westGlassCoverage(cameraAt(-52,2.5,30,1)),0)
  assert.equal(westGlassCoverage(cameraAt(-52,2.5,59)),0)
  assert.equal(westGlassCoverage(cameraAt(51,2.5,36)),0)
  const faded=westGlassCoverage(cameraAt(-52,2.5,44))
  assert.ok(faded>.2 && faded<.8)
})

test('west window coordinates follow the reflected world points through lateral walks and turns',()=>{
  const virtual=new PerspectiveCamera(),m=new Matrix4()
  for(const x of [-61,-53,-45]) for(const z of [33.1,36.4,41]) for(const turn of [-.7,0,.7]){
    const camera=cameraAt(x,2.3,z)
    camera.rotation.y=turn;camera.updateMatrixWorld()
    placeWestMirror(camera,virtual,m)
    for(const feature of [new Vector3(-48,3.1,40.4),new Vector3(-54.6,5.32,48.14),new Vector3(-110,8,119)]){
      const real=feature.clone().applyMatrix4(m)
      const reflected=feature.clone();reflected.z=2*westGlassZ-feature.z
      const screen=reflected.project(camera)
      assert.ok(Math.abs(real.x+screen.x)<1e-8 && Math.abs(real.y-screen.y)<1e-8)
    }
    // The clipping plane is part of the actual camera passed to renderer.render.
    camera.rotation.y=0;camera.updateMatrixWorld()
    placeWestMirror(camera,virtual,m)
    const clip=(z:number)=>new Vector4(x,2.3,z,1).applyMatrix4(virtual.matrixWorldInverse).applyMatrix4(virtual.projectionMatrix)
    const behind=clip(westGlassZ-.1),outside=clip(westGlassZ+.1)
    assert.ok(behind.z < -behind.w && outside.z > -outside.w)
  }
})

test('offscreen water renders and fixed eye do not redraw glazing geometry',()=>{
  const glass=new Mesh(),site=new Group(),wall=new Group();wall.add(glass)
  const pass=westWindowReflection(site,glass)
  const camera=cameraAt(-52,2.5,36)
  let target:unknown=null,draws=0
  const renderer={getRenderTarget:()=>target,setRenderTarget:(v:unknown)=>target=v,
    getClearAlpha:()=>1,getClearColor:()=>{},setClearColor(){},clear(){},
    state:{buffers:{depth:{setMask(){}}}},render(){draws++}}
  const run=()=>Reflect.apply(glass.onBeforeRender,glass,[renderer,{},camera])
  pass.setEnabled(true)
  run();run();assert.equal(draws,1)
  target={};camera.position.x-=.6;camera.updateMatrixWorld();run()
  assert.equal(draws,1);assert.equal(pass.weight.value,0)
  target=null;run();assert.equal(draws,2);assert.equal(pass.weight.value,1)
  pass.setEnabled(false);run();assert.equal(draws,2)
})
