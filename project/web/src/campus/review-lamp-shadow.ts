import * as THREE from 'three'

// Read the live PCF depth comparison at two points along a ray from the lamp.
// The road and the west stand separate each pair. This diagnostic writes
// ten pixels offscreen and leaves the game camera and its geometry in place.
export function checkStandShadow(renderer:THREE.WebGLRenderer, scene:THREE.Scene) {
  const light=scene.children.find((obj): obj is THREE.SpotLight =>
    obj instanceof THREE.SpotLight && obj.intensity>0 && Math.abs(obj.position.z+149)<.1)
  const depth=light?.shadow.map?.depthTexture
  if (!light || !depth) throw Error('The illuminated west stand needs its real depth texture')
  const rays=[-2,-1,0,1,2].map(dz=>{
    const behind=new THREE.Vector3(218.15,.45,-149+dz)
    return {before:light.position.clone().lerp(behind,.55),behind}
  })
  const coords=rays.flatMap(({before,behind})=>[before,behind]).map(p=>p.clone().applyMatrix4(light.shadow.matrix))
  if (!coords.every(p=>[p.x,p.y,p.z].every(c=>c>0 && c<1))) throw Error('Shadow probe outside the lamp frustum')
  const material=new THREE.RawShaderMaterial({
    glslVersion:THREE.GLSL3,
    uniforms:{depthMap:{value:depth},uvz:{value:coords}},
    vertexShader:'in vec3 position;void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`precision highp float;
      uniform highp sampler2DShadow depthMap;
      uniform vec3 uvz[10]; out vec4 sampled;
      void main(){float lit=texture(depthMap,uvz[int(gl_FragCoord.x)]);sampled=vec4(vec3(lit),1.);}`,
    depthTest:false,depthWrite:false,toneMapped:false,
  })
  const geometry=new THREE.PlaneGeometry(2,2)
  const diagnostic=new THREE.Scene()
  diagnostic.add(new THREE.Mesh(geometry,material))
  const target=new THREE.WebGLRenderTarget(coords.length,1,{depthBuffer:false})
  const previous=renderer.getRenderTarget()
  const pixels=new Uint8Array(coords.length*4)
  try {
    renderer.setRenderTarget(target)
    renderer.render(diagnostic,new THREE.Camera())
    renderer.readRenderTargetPixels(target,0,0,coords.length,1,pixels)
  } finally {
    renderer.setRenderTarget(previous)
    target.dispose(); geometry.dispose(); material.dispose()
  }
  return {lamp:light.position.toArray(),mapSize:light.shadow.mapSize.toArray(),
    rays:rays.map(({before,behind},i)=>({before:before.toArray(),behind:behind.toArray(),
      illuminatedFraction:[pixels[8*i]/255,pixels[8*i+4]/255]}))}
}
