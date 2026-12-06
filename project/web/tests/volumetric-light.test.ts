import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { createVolumetricLight } from '../src/campus/volumetric-light.ts'

test('volume follows the actual PCF light, receiver camera and drawing-buffer dimensions',()=>{
  const camera=new THREE.PerspectiveCamera(62,16/9,.07,1700)
  const sun=new THREE.DirectionalLight()
  sun.position.set(-40,4,17)
  sun.target.position.set(1,0,-2)
  sun.updateMatrixWorld();sun.target.updateMatrixWorld();camera.updateMatrixWorld()
  const receiver=new THREE.DepthTexture(1920,1080)
  const hdr=new THREE.WebGLRenderTarget(1920,1080)
  for(const tier of ['high','ultra'] as const){
    const volume=createVolumetricLight(tier)
    volume.setSize(1920,1080)
    let current: THREE.WebGLRenderTarget|null=hdr,draws=0
    const renderer={
      getRenderTarget:()=>current,
      setRenderTarget:(target:THREE.WebGLRenderTarget|null)=>{current=target},
      render:(scene:THREE.Scene)=>{
        draws++
        assert.ok(current && current!==hdr)
        const mesh=scene.children[0] as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>
        const u=mesh.material.uniforms
        assert.equal(u.receiverDepth.value,receiver)
        assert.equal(u.sunDepth.value,sun.shadow.map!.depthTexture)
        assert.ok(u.sunVector.value.distanceTo(sun.position.clone().sub(sun.target.position).normalize())<1e-10)
        assert.ok(u.shadowTransform.value.equals(sun.shadow.matrix))
      },
    } as unknown as THREE.WebGLRenderer
    sun.shadow.map=null
    assert.equal(volume.render(renderer,receiver,camera,sun,6),null)
    sun.shadow.map=new THREE.WebGLRenderTarget(1024,1024)
    sun.shadow.map.depthTexture=new THREE.DepthTexture(1024,1024)
    sun.shadow.map.depthTexture.compareFunction=THREE.LessEqualCompare
    const texture=volume.render(renderer,receiver,camera,sun,6)
    assert.ok(texture && texture.image.width<1920 && texture.image.height<1080)
    assert.equal(current,hdr);assert.equal(draws,1)
    volume.dispose()
  }
})
