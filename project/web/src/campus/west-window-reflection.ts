import {isPlayerTarget} from './primary-target.ts'
import * as THREE from 'three'
import skyCoefficients from './surfaces/rain-break-irradiance.json' with {type:'json'}
import { duskSunColor,duskSunIntensity,sunsetDirection } from './dusk-lighting.ts'

// Outer face of the recessed, 18 mm pane in the west occupied wing.
export const westGlassZ = 31.6 - .129 + .009
const windows = new THREE.Box3(new THREE.Vector3(-82.95,1.63,westGlassZ-.02),
  new THREE.Vector3(-40.45,12.6,westGlassZ+.02))
const mirrorPlane = new THREE.Plane(new THREE.Vector3(0,0,1),-westGlassZ)
const screenBounds = new THREE.Frustum()
const vp = new THREE.Matrix4()

export function westGlassCoverage(camera:THREE.Camera) {
  if(camera.position.z<=westGlassZ || windows.distanceToPoint(camera.position)>=17) return 0
  screenBounds.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  return screenBounds.intersectsBox(windows) ? 1-THREE.MathUtils.smoothstep(windows.distanceToPoint(camera.position),9,17) : 0
}

const look=new THREE.Vector3(), up=new THREE.Vector3(), plane=new THREE.Plane()
const clip=new THREE.Vector4(), opposite=new THREE.Vector4()

// Mirror the actual eye across the glass. Clip at the pane so only courtyard
// geometry beyond it can appear, including at the two projecting end walls.
export function placeWestMirror(camera:THREE.Camera,reflected:THREE.PerspectiveCamera,worldToClip:THREE.Matrix4) {
  camera.getWorldDirection(look).reflect(mirrorPlane.normal)
  up.set(0,1,0).transformDirection(camera.matrixWorld).reflect(mirrorPlane.normal)
  reflected.position.copy(camera.position)
  reflected.position.z=2*westGlassZ-camera.position.z
  reflected.up.copy(up)
  reflected.lookAt(look.add(reflected.position))
  reflected.updateMatrixWorld()
  reflected.projectionMatrix.copy(camera.projectionMatrix)
  const p=reflected.projectionMatrix.elements
  p[8]*=-1; p[12]*=-1
  worldToClip.multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse)
  plane.copy(mirrorPlane).applyMatrix4(reflected.matrixWorldInverse)
  clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant)
  opposite.set((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14])
  clip.multiplyScalar(2/clip.dot(opposite))
  p[2]=clip.x; p[6]=clip.y; p[10]=clip.z+1; p[14]=clip.w
  reflected.projectionMatrixInverse.copy(reflected.projectionMatrix).invert()
}

// A small separate render list shares the campus geometry and instance buffers.
// It cannot invoke the wet-road mirror, draw rooms, or allocate shadow maps.
function courtyard(site:THREE.Group,building:THREE.Object3D) {
  const world=new THREE.Scene()
  const sh=new THREE.SphericalHarmonics3()
  skyCoefficients.forEach((rgb,i)=>sh.coefficients[i].fromArray(rgb))
  const sun=new THREE.DirectionalLight(duskSunColor,duskSunIntensity)
  sun.position.copy(sunsetDirection)
  world.add(new THREE.LightProbe(sh),sun)
  world.fog=new THREE.FogExp2(0x9a9fa8,.0022)
  const footprint=new THREE.Box3(new THREE.Vector3(-202,-2,32),new THREE.Vector3(94,37,200))
  const box=new THREE.Box3(), materials=new Map<THREE.MeshStandardMaterial,THREE.MeshLambertMaterial>()
  site.updateWorldMatrix(true,true)
  site.traverse(source=>{
    if(!(source instanceof THREE.Mesh) || !(source.material instanceof THREE.MeshStandardMaterial)) return
    const name=source.name
    const nearLeaves=/^校园(落叶树枝叶|树皮与分叉) (-1,0|-2,0)(,forecourt)?$/.test(name)
    const distantLeaves=/^远景(树冠|树干)/.test(name) && !/ (-1,0|-2,0)(,forecourt)?$/.test(name)
    const structure=name==='入口前坪'||name==='前坪衔接'||name==='花池'||name.startsWith('M004 校园')||
      name.startsWith('校园地形')||name.startsWith('南侧步行面')||name.startsWith('校园路灯')||
      name.startsWith('水池压顶与花坛')||name.startsWith('旗杆与灯杆')||name.startsWith('flag')||
      name.startsWith('图书馆入口')||name.startsWith('C116 图书馆')
    if(!nearLeaves && !distantLeaves && !structure) return
    if(source instanceof THREE.InstancedMesh) {
      if(!source.boundingBox) source.computeBoundingBox()
      box.copy(source.boundingBox!)
    } else {
      if(!source.geometry.boundingBox) source.geometry.computeBoundingBox()
      box.copy(source.geometry.boundingBox!)
    }
    if(!box.applyMatrix4(source.matrixWorld).intersectsBox(footprint)) return
    let material=materials.get(source.material)
    if(!material) {
      const m=source.material
      material=new THREE.MeshLambertMaterial({color:m.color,map:m.map,vertexColors:m.vertexColors,
        alphaTest:m.alphaTest,side:m.side,emissive:m.emissive,emissiveIntensity:0})
      materials.set(m,material)
    }
    const proxy=source instanceof THREE.InstancedMesh
      ? new THREE.InstancedMesh(source.geometry,material,0) : new THREE.Mesh(source.geometry,material)
    if(proxy instanceof THREE.InstancedMesh && source instanceof THREE.InstancedMesh) {
      proxy.count=source.count; proxy.instanceMatrix=source.instanceMatrix; proxy.instanceColor=source.instanceColor
      proxy.boundingSphere=source.boundingSphere; proxy.boundingBox=source.boundingBox
    }
    proxy.name=source.name
    proxy.matrixAutoUpdate=false;proxy.matrix.copy(source.matrixWorld)
    world.add(proxy)
  })
  // The two opaque outer wings project beyond the glass line. Their ends
  // enter reflections when looking along the windows towards either corner.
  const stamp=new THREE.Matrix4(),corners:THREE.Matrix4[]=[]
  building.updateWorldMatrix(true,true)
  for(const source of building.children) {
    if(!(source instanceof THREE.InstancedMesh) || !(source.material instanceof THREE.MeshStandardMaterial)) continue
    if(!['wall','pier','glazing','sill','metal','shadow','trim'].includes(source.material.name)) continue
    if(!source.geometry.boundingBox) source.geometry.computeBoundingBox()
    corners.length=0
    for(let i=0;i<source.count;i++) {
      source.getMatrixAt(i,stamp)
      const x=Math.abs(stamp.elements[12])
      if(x<82.3 || x>98.3 || stamp.elements[14]<19) continue
      box.copy(source.geometry.boundingBox!).applyMatrix4(stamp)
      if(box.max.z>=westGlassZ && box.min.z<35.3) corners.push(stamp.clone())
    }
    if(!corners.length)continue
    const proxy=new THREE.InstancedMesh(source.geometry,new THREE.MeshLambertMaterial({color:source.material.color}),corners.length)
    corners.forEach((matrix,i)=>proxy.setMatrixAt(i,matrix))
    proxy.name='卓越楼突出翼端 '+source.material.name
    world.add(proxy)
  }
  return {world,materials}
}

export function westWindowReflection(site:THREE.Group,glass:THREE.Mesh) {
  const target=new THREE.WebGLRenderTarget(640,360,{type:THREE.HalfFloatType})
  target.texture.name='西附近窗 · 广场几何镜像'
  const texture={value:target.texture},matrix={value:new THREE.Matrix4()},weight={value:0}
  const reflected=new THREE.PerspectiveCamera()
  const lastPose=new THREE.Matrix4(),lastProjection=new THREE.Matrix4(),lastColour=new THREE.Color()
  let enabled=false,valid=false,lastEmission=-1
  let scene:ReturnType<typeof courtyard>|undefined
  glass.onBeforeRender=(renderer,_scene,camera)=>{
    const previousTarget=renderer.getRenderTarget()
    weight.value=enabled && isPlayerTarget(previousTarget) ? westGlassCoverage(camera) : 0
    if(weight.value<=0) return
    scene ??= courtyard(site,glass.parent!)
    let emission=0
    for(const [source,proxy] of scene.materials) {
      proxy.emissiveIntensity=source.emissiveIntensity
      if(source.emissive.getHex()!==0) emission+=source.emissiveIntensity
    }
    if(valid && lastPose.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix) && lastEmission===emission) return
    placeWestMirror(camera,reflected,matrix.value)
    const clearAlpha=renderer.getClearAlpha()
    renderer.getClearColor(lastColour)
    try {
      renderer.setRenderTarget(target)
      renderer.setClearColor(0,0)
      renderer.state.buffers.depth.setMask(true)
      renderer.clear()
      renderer.render(scene.world,reflected)
    } finally {
      renderer.setRenderTarget(previousTarget)
      renderer.setClearColor(lastColour,clearAlpha)
    }
    lastPose.copy(camera.matrixWorld);lastProjection.copy(camera.projectionMatrix)
    valid=true;lastEmission=emission
  }
  return {texture,matrix,weight,setEnabled:(on:boolean)=>{enabled=on;if(!on)valid=false}}
}
