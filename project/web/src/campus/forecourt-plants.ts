import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

import { thinLeafLighting } from './leaf-lighting.ts'
import { broadleafUnderstorey } from './broadleaf-shrub.ts'

export async function loadForecourtPlants(cells:THREE.LOD[]) {
  if(typeof document==='undefined')return
  const {scene}=await new GLTFLoader().loadAsync(new URL('./models/forecourt-plants.glb',import.meta.url).href)
  const placed=new THREE.Object3D()
  const templates:THREE.Mesh[]=[]
  const lit=new Set<THREE.Material>()
  scene.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    const material=object.material as THREE.MeshStandardMaterial
    material.normalScale.setScalar(material.name.includes('leaves')?.58:.76)
    if(material.alphaTest>0 && !lit.has(material)) {
      material.color.setRGB(1.47,1.43,1.28)
      thinLeafLighting(material)
      lit.add(material)
    }
    templates.push(object)
  })
  for(const lod of cells) {
    if(!lod.name.endsWith(',forecourt'))continue
    const side=Math.sign(lod.position.x)
    const hero=new THREE.Group()
    hero.position.copy(lod.levels[0].object.position)
    hero.add(broadleafUnderstorey(side))
    for(const mesh of templates) {
      const material=mesh.material as THREE.MeshStandardMaterial
      const shrub=material.name.includes('shrub')
      const stations=shrub? [0,0,0,1,1,1] : [0,1]
      const batch=new THREE.InstancedMesh(mesh.geometry,material,stations.length)
      batch.name='前坪实物植物 · '+material.name
      for(const [i,station] of stations.entries()) {
        const x=side*(station?24:26),z=station?39:19
        placed.position.set(x,.125,z+(shrub?1.20:-.95))
        const shoot=i%3
        if(shrub) {
          const theta=shoot*2.4+(mesh.name.includes('shrub_02_a')?0:1.18)+station
          placed.position.x+=.23*Math.cos(theta)
          placed.position.z+=.29*Math.sin(theta)
        }
        const scale=shrub?(.63+.11*shoot)*(mesh.name.includes('shrub_02_a')?.90:1.04):(station?1.04:.91)
        placed.rotation.set(0,side*(station?1.25:.35)+(side<0?2.1:0)+(shrub?shoot*2.4+(mesh.name.includes('shrub_02_a')?0:.96):0),0)
        placed.scale.set(scale*(station?1.03:.94),scale,scale)
        placed.updateMatrix();batch.setMatrixAt(i,placed.matrix)
      }
      batch.castShadow=batch.receiveShadow=true
      batch.computeBoundingSphere();hero.add(batch)
    }
    // The editable, cheaper garden trees continue into distant views and mirrors.
    lod.levels[0].distance=88
    lod.levels[0].hysteresis=.12
    lod.addLevel(hero,0)
  }
}
