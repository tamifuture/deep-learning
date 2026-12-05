import * as THREE from 'three'

let map:THREE.Texture | null=null
/** Tufted, open needle fans. Both planted streets share this cutout and its mip chain. */
export function pineNeedleTexture() {
  if(typeof document==='undefined') return null
  if(!map) {
    map=new THREE.TextureLoader().load(new URL('./surfaces/pine-spray.webp',import.meta.url).href)
    map.colorSpace=THREE.SRGBColorSpace
    map.anisotropy=4
  }
  return map
}

/** Needle bundles receive some sky on the back of the bough as well as the front. */
export function pineFoliage() {
  const material=new THREE.MeshStandardMaterial({map:pineNeedleTexture(),roughness:.88,
    side:THREE.DoubleSide,alphaTest:.20})
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal=normalize(normal*.54+mat3(viewMatrix)*vec3(0.,.79,0.));
    `)
  }
  return material
}
