import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Footprint } from '../movement.ts'

const x=-35,z=49.1
// R012 shows the white sedan beyond the bollards on the west side of the
// transverse road. Station and heading are estimates. Local GLB length is X.
export const sedanFootprint:Footprint={minX:x-2.42,maxX:x+2.42,minZ:z-1.09,maxZ:z+1.09}

export async function loadParkedSedan() {
  const url=new URL('./models/parked-sedan.glb',import.meta.url).href
  const {scene}=await new GLTFLoader().loadAsync(url)
  scene.name='R012 · 南横路临停的白色轿车';scene.position.set(x,.039,z)
  scene.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    const material=object.material as THREE.MeshStandardMaterial
    object.castShadow=!material.transparent
    object.receiveShadow=true
    if(material.name==='sedan-glass') {
      material.depthWrite=false
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          float viewCos=abs(dot(normalize(normal),normalize(vViewPosition)));
          diffuseColor.a+=.42*pow(1.-viewCos,3.);
          #include <opaque_fragment>
        `)
      }
    }
  })
  // Soft grazing skylight occlusion beneath the chassis and stronger contact
  // immediately below the four tyre patches. Road grain remains visible.
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(5.32,2.57),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 ground;void main(){ground=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 ground;void main(){
      vec2 p=abs(ground);
      float chassis=1.-smoothstep(.59,1.,length(p/vec2(2.63,1.23)));
      vec2 wheelOffset=(p-vec2(1.40,.83))/vec2(.27,.14);
      float tyre=exp(-dot(wheelOffset,wheelOffset));
      gl_FragColor=vec4(.017,.019,.022,.34*chassis+.40*tyre);
    }`
  }))
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.003;scene.add(shadow)
  return scene
}
