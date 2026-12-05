import * as THREE from 'three'

// R012 constrains the projected outline relative to the crown and top-floor bays.
// Physical depth, rim profile, fixings and surface finishes are estimates.
export const plazaCrest = {
  centreX: .13,
  centreY: 42.82,
  frontZ: 1.10,
  radius: 2.02,
} as const

const colourURL = new URL('./surfaces/imu-crest-colour.png', import.meta.url).href
const finishURL = new URL('./surfaces/imu-crest-finish.png', import.meta.url).href
let faceMaterial: THREE.MeshStandardMaterial | undefined

function surfaceTexture(url:string, colour:boolean) {
  const texture = typeof document === 'undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(url)
  texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = 8
  return texture
}

export function crestFaceMaterial() {
  if (faceMaterial) return faceMaterial
  const finish = surfaceTexture(finishURL, false)
  faceMaterial = new THREE.MeshStandardMaterial({
    map:surfaceTexture(colourURL,true), roughness:1, metalness:1,
    roughnessMap:finish, metalnessMap:finish, bumpMap:finish, bumpScale:.006,
  })
  faceMaterial.name = '南面校徽 · 鎏金纹样与深色底'
  // Portable paths for the optional editable Blender reconstruction.
  faceMaterial.userData.textureFiles = {
    colour:'imu-crest-colour.png', finish:'imu-crest-finish.png', bumpScale:.006,
  }
  return faceMaterial
}

export function crestRimGeometry() {
  // A single lathed metal edge with a dark reveal behind its rounded lip.
  // Profile is (radius, axial depth), then rotated towards the south plaza.
  const r=plazaCrest.radius
  const section = [
    [r-.065,-.118], [r-.012,-.111], [r,-.088], [r,-.001],
    [r-.006,.015], [r-.020,.025], [r-.033,.024], [r-.049,.010], [r-.051,-.005],
  ]
  return new THREE.LatheGeometry(section.map(([x,y])=>new THREE.Vector2(x,y)),96).rotateX(Math.PI/2)
}
