import * as THREE from 'three'
import { exteriorTexture } from './exterior-finishes.ts'
import { GardenTreeCell,distantCanopy,gardenBarkMaterial,gardenLeafMaterial } from './garden-trees.ts'

interface Stamp {matrix:THREE.Matrix4; color:THREE.Color}
interface PlantCell {wood:Stamp[]; sprays:Stamp[]; trunks:Stamp[]; crowns:Stamp[]; garden?:GardenTreeCell}
export type TreeHabit='sapling'|'columnar'

function batch(group:THREE.Group, geometry:THREE.BufferGeometry, material:THREE.Material, name:string,
  items:Stamp[], castShadow=true) {
  if (!items.length) return
  const mesh=new THREE.InstancedMesh(geometry,material,items.length)
  mesh.name=name
  for (const [i,item] of items.entries()){
    mesh.setMatrixAt(i,item.matrix)
    mesh.setColorAt(i,item.color)
  }
  mesh.castShadow=castShadow
  mesh.receiveShadow=true
  mesh.computeBoundingSphere()
  group.add(mesh)
}

/** Tapered limbs support sparse intersection cards of individually drawn leaves.
 * Foliage shares one atlas and one material per spatial cell, so unseen cells are culled. */
export function sitePlanting() {
  const cells=new Map<string,PlantCell>()
  const twigMap=exteriorTexture('foliage')
  const leaves=new THREE.MeshStandardMaterial({map:twigMap,alphaTest:.26,side:THREE.DoubleSide,
    roughness:.94,emissive:0x202819,emissiveIntensity:.11})
  leaves.alphaToCoverage=true
  const wood=new THREE.MeshStandardMaterial({color:0x746451,roughness:.96})
  const gardenWood=gardenBarkMaterial(),gardenLeaves=gardenLeafMaterial('branch')
  const twig=new THREE.PlaneGeometry(1,1)
  // The PNG stem starts at pixel (136,248) in a 256 px upright spray.
  // Bring it to the geometry origin so the base sits on a real woody branch.
  twig.translate(-8/256,120/256,0)
  const limb=new THREE.CylinderGeometry(.67,1,1,7)
  // At campus scale a single leaf is smaller than a pixel. The same branch
  // envelope is represented by overlapping irregular, softly shaded crowns.
  const {geometry:crownGeometry,material:crowns}=distantCanopy()
  const up=new THREE.Vector3(0,1,0)
  const object=new THREE.Object3D()
  function tree(x:number,z:number,height:number,index:number,shrub=false,habit?:TreeHabit,forecourt=false) {
    const key=Math.floor(x/75)+','+Math.floor(z/70)+(forecourt?',forecourt':'')
    const cell:PlantCell=cells.get(key)??{wood:[],sprays:[],trunks:[],crowns:[]}
    cells.set(key,cell)
    let seed=(Math.round((x+301)*1511+(z+405)*79)+index*351)>>>0
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    const leafColor=new THREE.Color().setRGB(.77+random()*.2,.82+random()*.17,.77+random()*.2)
    const bark=new THREE.Color().setScalar(.82+random()*.21)
    function branch(a:THREE.Vector3,b:THREE.Vector3,r:number) {
      const axis=b.clone().sub(a)
      object.position.copy(a).lerp(b,.5)
      object.scale.set(r,axis.length(),r)
      object.quaternion.setFromUnitVectors(up,axis.normalize())
      object.updateMatrix()
      cell.wood.push({matrix:object.matrix.clone(),color:bark})
    }
    const sapling=habit==='sapling',columnar=habit==='columnar'
    const h=height, yaw=random()*Math.PI*2, lean=habit ? .014 : .045
    const dx=lean*h*Math.sin(yaw),dz=lean*h*Math.cos(yaw)
    const willow=!shrub && z< -65 && (height>9 || index%3===0)
    const slender=!willow && index%4===0
    const forkHeight=sapling?.47+.08*random():columnar?.34:shrub?.13:willow?.26:.31+random()*.10
    const foot=new THREE.Vector3(x,0,z)
    const fork=new THREE.Vector3(x+dx,h*forkHeight,z+dz)
    const leader=new THREE.Vector3(x+1.55*dx,h*.78,z+1.55*dz)
    branch(foot,fork,h*(sapling?.0095:columnar?.012:shrub?.021:.023))
    branch(fork,leader,h*(habit?.008:.016))
    cell.trunks.push(...cell.wood.slice(-2))
    // Trees across the two openings and in front of the west windows remain
    // close enough to resolve individual branches from the playable core.
    const detailed=forecourt || (!habit && Math.abs(x)<76 && z>=-104 && z<119)
    if(detailed) {
      cell.wood.length-=2
      cell.garden??=new GardenTreeCell()
      cell.garden.plant(x,z,h,shrub,random,slender,forecourt)
    }
    function foliage(tip:THREE.Vector3,turn:number,scale:number,drop:boolean) {
      const spread=.42+random()*.72
      object.rotation.set(drop ? 0 : spread,turn,drop ? 2.65+(random()-.5)*.75 : (random()-.5)*.65,'YXZ')
      const span=drop ? scale : Math.min(scale,(h-tip.y)*1.72)
      object.scale.set(span*(drop ? .92 : 1.18),span*(drop ? 1.42 : 1.02),1)
      object.position.copy(tip)
      object.updateMatrix()
      const tint=leafColor.clone().multiplyScalar(.64+.38*random()+(tip.y/h-.5)*.27)
      cell.sprays.push({matrix:object.matrix.clone(),color:tint})
    }
    const count=sapling?7:columnar?11:shrub?6:willow?13:10
    const spread=.85+.34*random(), lateralBias=.08+random()*.16
    for(let i=0;!detailed && i<count;i++) {
      const angle=yaw+i*2.4+(random()-.5)*.60, t=i/(count-1)
      const radial=sapling?.15:columnar?.086:shrub?.48:willow?.33:slender?.22:.30
      // One side of an open-grown crown often extends beyond its leader.
      const radius=h*radial*spread*(1+lateralBias*Math.cos(angle-yaw))*(.75+.40*random())*(1-t*.66)
      const base=fork.clone().lerp(leader,t*.95)
      const knee=base.clone().add(new THREE.Vector3(Math.sin(angle)*radius*.50,h*(.075+.04*random()),Math.cos(angle)*radius*.50))
      const crownY=sapling?.60:columnar?.42:shrub?.47:willow?.49:slender?.57:.54
      const tip=new THREE.Vector3(fork.x+Math.sin(angle)*radius,h*(crownY+(.85-crownY)*t+random()*.045),fork.z+Math.cos(angle)*radius)
      const gauge=habit?.58:1
      branch(base,knee,h*(.015-.009*t)*gauge)
      branch(knee,tip,h*(.008-.004*t)*gauge)
      const span=h*(.31+.13*random())*(sapling?.69:columnar?.52:shrub?1.24:1)
      for(let arm=0;arm<2;arm++){
        const side=angle+(arm?1:-1)*(.58+.60*random())
        const end=knee.clone().lerp(tip,.78).add(new THREE.Vector3(Math.sin(side)*span*.28,span*(willow?.06:.22),Math.cos(side)*span*.28))
        branch(knee.clone().lerp(tip,.38),end,h*.0047)
        foliage(end,side,span,false)
        if(willow){
          end.y-=span*.31
          foliage(end,side+.65,span,true)
        }
      }
      foliage(tip,angle+.96,span*.98,false)
      foliage(knee.clone().lerp(tip,.50),angle+.31,span*.86,willow)
      if(!shrub && i%2===0) foliage(knee.clone().lerp(tip,.69),angle+2.9,span*.83,false)
    }

    // Build the distant representation after the near branches so the deterministic
    // branch/leaf variations used for close inspections are preserved.
    const width=h*(sapling?.13:columnar?.095:shrub?.51:slender?.24:willow?.35:.31)
    const palette=new THREE.Color(willow?0xe5e6c3:slender?0xd5ddca:0xdadcc0)
    const crownBase=shrub?.57:willow?.59:.64
    for(let i=0;i<5;i++){
      const top=i===4
      const angle=yaw+i*2.4, offset=top ? .13 : .60+.10*random()
      const layer=columnar?.43+.103*i:sapling?.60+.064*i:top?.80:crownBase+.10*random()
      object.position.set(fork.x+Math.sin(angle)*width*offset,h*layer,fork.z+Math.cos(angle)*width*offset)
      object.rotation.set(.16*(random()-.5),angle,.3*(random()-.5))
      object.scale.set(width*(.56+.16*random()),h*(sapling?.12:columnar?.15:shrub?.28:willow?.24:.22),width*(.54+.15*random()))
      object.updateMatrix()
      cell.crowns.push({matrix:object.matrix.clone(),color:palette.clone().multiplyScalar(.91+.18*random())})
    }
  }
  function finish(group:THREE.Group) {
    const cellsForReflections:THREE.LOD[]=[]
    for (const [key,cell] of cells) {
      const [cx,cz]=key.split(',').map(Number)
      const lod=new THREE.LOD(), near=new THREE.Group(), far=new THREE.Group()
      lod.name='校园种植 '+key
      lod.position.set((cx+.5)*75,4,(cz+.5)*70)
      // Instance matrices use absolute campus coordinates. Offset the two batches
      // by the cell origin so THREE.LOD can measure from that origin in each pass.
      near.position.copy(lod.position).negate()
      far.position.copy(near.position)
      batch(near,limb,wood,'校园树皮与分叉 '+key,cell.wood)
      batch(near,twig,leaves,'校园落叶树枝叶 '+key,cell.sprays)
      cell.garden?.addTo(near,key,gardenWood,gardenLeaves)
      batch(far,limb,wood,'远景树干 '+key,cell.trunks)
      batch(far,crownGeometry,crowns,'远景树冠 '+key,cell.crowns)
      lod.addLevel(near,0)
      lod.addLevel(far,175,.10)
      group.add(lod)
      cellsForReflections.push(lod)
    }
    return cellsForReflections
  }
  return {tree,finish}
}
