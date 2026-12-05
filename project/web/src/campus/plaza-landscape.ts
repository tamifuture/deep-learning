import { addCaughtLeaves } from './forecourt-litter.ts'
import { castGullyIron } from './drain-iron.ts'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Footprint } from '../movement.ts'
import { exteriorTexture } from './exterior-finishes.ts'
import { addForecourtBeds } from './plaza-planting.ts'
import { gardenTexture } from './garden-trees.ts'

type Plant = (x:number,z:number,height:number,index:number,shrub?:boolean,forecourt?:boolean)=>void

function rectangle(x:number,z:number,width:number,depth:number) {
  const left=x-width/2,right=x+width/2,near=-(z-depth/2),far=-(z+depth/2)
  return new THREE.Shape([
    new THREE.Vector2(left,near),new THREE.Vector2(right,near),
    new THREE.Vector2(right,far),new THREE.Vector2(left,far),
  ])
}

function surface(shapes:THREE.Shape[],material:THREE.Material,height:number,name:string) {
  const mesh=new THREE.Mesh(new THREE.ShapeGeometry(shapes),material)
  mesh.rotation.x=-Math.PI/2
  mesh.position.y=height
  mesh.receiveShadow=true
  mesh.name=name
  return mesh
}

/** A16, B05 and B10 show an open centre with small planting beds at its flanks.
 * Individual plants, stone cutting and the drainage line are visual estimates. */
export function addPlazaLandscape(group:THREE.Group,solids:Footprint[],plant:Plant) {
  const oldBeds:THREE.Shape[]=[],frontBeds:THREE.Shape[]=[],inlays:THREE.Shape[]=[]
  const curbs:THREE.Matrix4[]=[],twigBeds:{x:number;z:number;treeZ:number}[]=[]
  const poses=new THREE.Object3D()
  const rim=.19,curbHeight=.18

  function planter(x:number,z:number,width:number,depth:number,forecourt=false) {
    const list=forecourt?frontBeds:oldBeds
    list.push(rectangle(x,z,width-rim*2,depth-rim*2))
    const halfX=width/2,halfZ=depth/2
    solids.push({minX:x-halfX,maxX:x+halfX,minZ:z-halfZ,maxZ:z+halfZ})
    function coping(cx:number,cz:number,length:number,across:boolean) {
      const count=Math.ceil(length/1.0),pitch=length/count
      for(let i=0;i<count;i++) {
        const along=(i+.5)*pitch-length/2
        poses.position.set(cx+(across?0:along),curbHeight/2,cz+(across?along:0))
        poses.rotation.set(0,across?Math.PI/2:0,0)
        poses.scale.set(pitch-.009,1,1)
        poses.updateMatrix();curbs.push(poses.matrix.clone())
      }
    }
    for(const side of [-1,1]) {
      coping(x,z+side*(halfZ-rim/2),width,false)
      coping(x+side*(halfX-rim/2),z,depth-rim*2,true)
    }
  }

  for(const side of [-1,1]) {
    for(const [index,z] of [19,39].entries()) {
      const x=side*(index===0?26:24)
      planter(x,z,3.6,6.3,true)
      plant(x,z-.95,3.15+.45*index,31+index,false,true)
      plant(x,z+1.20,1.25,45+index,true,true)
      twigBeds.push({x,z,treeZ:z-.95})
    }
    const edgeX=side<0?-22.4:24.0
    for(const [index,z] of [80,108,146,179].entries()) {
      planter(edgeX,z,3.8,5)
      plant(edgeX,z+.4,4.2+(index%3)*.6,index+(side<0?12:22))
      inlays.push(rectangle(side*16.2,z-3.1,side<0?19.6:23.2,.92))
    }
  }

  const soil=new THREE.MeshStandardMaterial({map:gardenTexture('soil'),normalMap:gardenTexture('soilRelief'),
    normalScale:new THREE.Vector2(.68,.68),roughness:.90})
  soil.onBeforeCompile=shader=>{
    shader.uniforms.bedCentres={value:twigBeds.map(b=>new THREE.Vector2(b.x,b.treeZ))}
    shader.vertexShader='varying vec2 bedPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbedPoint=vec2(position.x,-position.y);')
    shader.fragmentShader='varying vec2 bedPoint;uniform vec2 bedCentres[4];\n'+shader.fragmentShader.replace(
      '#include <aomap_fragment>',`
      #include <aomap_fragment>
      float groundSky=1.;
      for(int i=0;i<4;i++){
        vec2 delta=bedPoint-bedCentres[i];
        float trunk=dot(delta,delta), shrub=dot(delta-vec2(0.,2.15),delta-vec2(0.,2.15));
        groundSky-=.36*exp(-trunk*21.)+.17*exp(-trunk*.78)+.24*exp(-shrub*3.8);
      }
      reflectedLight.indirectDiffuse*=groundSky;
    `)
  }
  group.add(
    surface(oldBeds,new THREE.MeshStandardMaterial({map:exteriorTexture('turf'),color:0x939b82,roughness:.94}),
      .135,'A16/B10 广场树池'),
    surface(frontBeds,soil,
      .122,'A16/B10 前坪树池土与落叶'),
    surface(inlays,new THREE.MeshStandardMaterial({map:exteriorTexture('granite'),color:0xc39081,roughness:.83}),
      .034,'A16 广场红褐石材镶带'),
  )
  const curbMaterial=new THREE.MeshStandardMaterial({color:0xbbafa0,roughness:.68})
  curbMaterial.onBeforeCompile=shader=>{
    shader.uniforms.copingScan={value:exteriorTexture('entryStone')}
    shader.vertexShader='varying vec3 curbPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',
      'curbPoint=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>')
    shader.fragmentShader='varying vec3 curbPoint; uniform sampler2D copingScan;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec4 mineral=texture2D(copingScan,vec2(curbPoint.x*.91+curbPoint.y*1.4,curbPoint.z*.91+curbPoint.y));
        float splash=1.-smoothstep(.035,.137,curbPoint.y+mineral.r*.014);
        diffuseColor.rgb*=(.72+.52*mineral.r)*(1.-.27*splash);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=.43+.42*mineral.a-splash*.12;
      `)
  }
  curbMaterial.customProgramCacheKey=()=> 'chamfered-rain-garden-rim'
  const stone=new THREE.InstancedMesh(new RoundedBoxGeometry(1,curbHeight,rim,1,.012),curbMaterial,curbs.length)
  stone.name='A16/B10 树池石缘'
  curbs.forEach((matrix,index)=>{
    stone.setMatrixAt(index,matrix)
    stone.setColorAt(index,new THREE.Color().setScalar(.88+.12*(.5+.5*Math.sin(index*34.59))))
  })
  stone.castShadow=stone.receiveShadow=true
  stone.computeBoundingSphere()
  group.add(stone)
  addForecourtBeds(group,twigBeds)
  addCrossroadDrain(group,curbMaterial)
  addCaughtLeaves(group)
}

function addCrossroadDrain(group:THREE.Group,stone:THREE.Material) {
  // North verge of OSM way 1263691257. Keep the central crossing entirely open.
  // Slotted metal is flush to the street; no new walking collision.
  const grateParts:THREE.Matrix4[]=[], troughs:THREE.Matrix4[]=[],setts:THREE.Matrix4[]=[],pins:THREE.Matrix4[]=[]
  const collars:THREE.Shape[]=[]
  const catches:THREE.Matrix4[]=[]
  const box=(list:THREE.Matrix4[],x:number,z:number,w:number,d:number,y:number,h:number)=>{
    list.push(new THREE.Matrix4().makeScale(w,h,d).setPosition(x,y,z))
  }
  for(const side of [-1,1]) {
    for(let i=0;i<48;i++) box(setts,side*(7.7+i*.85),47.73,.841,.20,.046,.036)
  }
  for(const x of [-38.4,-20.7,14.8,28.7,42.6]) {
    const z=47.99
    // Where an inlet cuts through asphalt, the repair band meets the original
    // aggregate at an irregular edge. The iron bears on a narrow inner seat.
    const boundary=new THREE.Shape()
    const corners=[[-.49,-.28],[-.22,-.30],[.39,-.27],[.49,-.22],[.47,.18],
      [.43,.25],[.18,.27],[-.37,.27],[-.48,.23],[-.46,-.04]]
    for(const [i,[dx,dz]] of corners.entries()){
      const picked=x+dx+.021*Math.sin(i*.85+x)
      const depth=-(z+dz+.017*Math.sin(i*2.1+x))
      if(i===0) boundary.moveTo(picked,depth)
      else boundary.lineTo(picked,depth)
    }
    boundary.closePath()
    boundary.holes.push(new THREE.Path(rectangle(x,z,.74,.35).getPoints()))
    collars.push(boundary)
    box(troughs,x,z,.78,.40,.016,.004)
    // Seat the grate on a recessed, dark iron channel. Shoe-level views can
    // see the lower ledge and the two catch ribs through the real slots.
    for(const side of [-1,1]) {
      box(troughs,x+side*.367,z,.023,.38,.033,.033)
      box(troughs,x,z+side*.174,.72,.019,.033,.033)
      box(catches,x+.18*side,z,.020,.34,.028,.017)
    }
    for(const side of [-1,1]) {
      box(grateParts,x+side*.373,z,.025,.39,.053,.012)
      box(grateParts,x,z+side*.184,.74,.025,.053,.012)
    }
    box(grateParts,x,z,.723,.024,.054,.016)
    // The paired cast bars leave a continuous channel along either seat.
    for(let i=0;i<12;i++) {
      const xx=x+(i-5.5)*.054
      for(const side of [-1,1]) {
        const pose=new THREE.Matrix4().makeRotationY(-side*.19)
        pose.scale(new THREE.Vector3(.022,.016,.170))
        pose.setPosition(xx+side*.010,.054,z+side*.087);grateParts.push(pose)
      }
    }
    for(const a of [-1,1]) for(const b of [-1,1])
      pins.push(new THREE.Matrix4().makeScale(.013,.006,.013).setPosition(x+a*.353,.0625,z+b*.167))
  }
  const mortar=new THREE.MeshStandardMaterial({map:exteriorTexture('granite'),
    color:0x87847a,roughness:.87})
  group.add(surface(collars,mortar,.040,'南横路 · 箅框嵌缝与修补砂浆'))
  const geometry=new THREE.BoxGeometry()
  const cast=castGullyIron()
  const rounded=new RoundedBoxGeometry(1,1,1,1,.055)
  const settShape=new RoundedBoxGeometry(.841,.036,.20,1,.0045)
  settShape.scale(1/.841,1/.036,1/.20)
  for(const [stamps,material,label] of [
    [setts,stone,'流水缘石'],
    [troughs,new THREE.MeshStandardMaterial({color:0x282721,roughness:.92}),'泄水孔'],
    [catches,cast,'沟底横撑'],[grateParts,cast,'横向箅条'],
  ] as const) {
    const mesh=new THREE.InstancedMesh(stamps===setts?settShape:material===cast?rounded:geometry,material,stamps.length)
    stamps.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.receiveShadow=true
    mesh.castShadow=material===cast;mesh.computeBoundingSphere();mesh.name='南横路 '+label;group.add(mesh)
  }
  const pinMesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,6),new THREE.MeshStandardMaterial({
    color:0x77766c,metalness:.65,roughness:.46}),pins.length)
  pins.forEach((m,i)=>pinMesh.setMatrixAt(i,m));pinMesh.computeBoundingSphere()
  pinMesh.name='南横路 · 箅框固定钉';pinMesh.receiveShadow=true;group.add(pinMesh)
}
