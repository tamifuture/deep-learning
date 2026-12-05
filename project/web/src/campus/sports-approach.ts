import * as THREE from 'three'
import type { Footprint } from '../movement.ts'
import type { SitePoint } from './site-plan.ts'

interface ApproachSurface {
  name: string
  finish: 'paving' | 'lawn' | 'stone'
  y: number
  ring: SitePoint[]
}

// M004 fixes the hall, court perimeters and two service-road centrelines.
// A60/A66.7 shows light paving between the road and the west frontage.
// The garden returns, widths, threshold positions and links are estimates.
export const sportsApproach: ApproachSurface[] = [
  {
    name: '羽毛球场南沿至广场横路 · 估算步道',
    finish: 'paving', y: .022,
    ring: [[166.8,37.7],[171.2,37.7],[171.2,49.1],[166.8,49.1]],
  },
  {
    name: '篮球场边至体育馆西侧路口 · 估算步道',
    finish: 'paving', y: .022,
    ring: [[195.6,-28],[202.9,-28],[202.9,-24],[195.6,-24]],
  },
  {
    name: '体育馆球场侧前坪 A60 · 边界估算',
    finish: 'paving', y: .021,
    ring: [[211.8,-61.8],[230.3,-61.6],[230,4.9],[293.8,5.3],[293.6,15.0],
           [218.6,15.2],[211.8,19.0]],
  },
  {
    name: '体育馆田径场端贴墙绿带 · 边界估算',
    finish: 'lawn', y: .031,
    ring: [[224.1,-60.1],[230.2,-60.1],[230.2,-38.0],[224.1,-38.3]],
  },
  {
    name: '体育馆西南转角弧形绿带 · 边界估算',
    finish: 'lawn', y: .031,
    ring: [[227.8,-13.1],[230.1,-13.1],[230.0,4.9],[244.8,5.0],[244.8,7.1],
           [236.1,7.0],[231.5,6.6],[228.2,5.5],[226.1,3.8],[225.2,1.1],
           [225.1,-3.3],[225.8,-6.7]],
  },
  {
    name: '体育馆球场侧门槛 C27 · 进深估算',
    finish: 'stone', y: .037,
    ring: [[228.6,-32.2],[232.6,-32.17],[232.6,-19.79],[228.6,-19.83]],
  },
  {
    name: '体育馆有馆名门厅前沿 R014 · 位置估算',
    finish: 'stone', y: .037,
    ring: [[253.4,5.0],[262.6,5.1],[262.6,6.45],[253.4,6.4]],
  },
  {
    name: '体育馆园地侧砖铺接道 R014 · 位置估算',
    finish: 'paving', y: .020,
    ring: [[255.7,22.1],[260.3,22.1],[260.3,39.8],[255.7,39.8]],
  },
]

type PlantTree = (x:number, z:number, height:number, index:number) => void

// Three freestanding glazed cases are visible in C28–30 against the north
// window bays. The printed notices cannot be read in the supplied recording.
function noticeCases(group:THREE.Group,solids:Footprint[]){
  const boxes:{x:number;y:number;z:number;d:number;h:number;w:number;tone:number}[]=[]
  const add=(x:number,y:number,z:number,d:number,h:number,w:number,tone:number)=>
    boxes.push({x,y,z,d,h,w,tone})
  for(const [i,z] of [-55.7,-52.4,-49.1].entries()){
    const x=225.2
    for(const stop of [-1.50,1.50]) add(x,.98,z+stop,.11,1.96,.12,0x5e5b53)
    add(x,1.39,z,.18,1.34,3.08,0x6f6258)
    add(x-.104,1.53,z,.035,.98,2.92,i%2?0x687b77:0xb1aa8d)
    add(x-.13,1.92,z,.04,.28,2.93,0x9a4942)
    add(x,2.11,z,.44,.10,3.22,0x796458)
    for(let j=0;j<7;j++) {
      const poster=z+(j-3)*.36
      add(x-.134,1.38,poster,.026,.55,.29,(i+j)%4 ? 0xd1c8aa : 0x98afad)
      add(x-.15,1.55,poster,.02,.036,.21,0x8e8269)
      for(let k=0;k<3;k++) add(x-.15,1.46-.075*k,poster,.02,.017,.19-.03*((k+j)%3),0xa8a592)
    }
    solids.push({minX:x-.21,maxX:x+.21,minZ:z-1.59,maxZ:z+1.59})
  }
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.60,metalness:.17}),boxes.length)
  const matrix=new THREE.Matrix4()
  for(const [i,b] of boxes.entries()){
    matrix.makeScale(b.d,b.h,b.w).setPosition(b.x,b.y,b.z)
    mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new THREE.Color(b.tone))
  }
  mesh.name='体育馆西侧 · C29 三座公告栏';mesh.castShadow=mesh.receiveShadow=true
  group.add(mesh)
}

// A seamless patch of overlapping, pointed leaves. Pigment and the two sides of
// each folded blade vary together within a sprig. Drawn once at load time.
function hedgeLeafTexture() {
  const size=256, pixels=new Uint8Array(size*size*4)
  let seed=4703
  const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296}
  for(let i=0;i<pixels.length;i+=4){
    const shade=9*random()
    pixels.set([37+shade,46+shade,32+shade,255],i)
  }
  for(let sprig=0;sprig<320;sprig++){
    const ox=random()*size, oy=random()*size, branchAngle=random()*Math.PI*2
    const dx=Math.cos(branchAngle), dy=Math.sin(branchAngle), pigment=23*random()
    for(let leaf=0;leaf<8;leaf++){
      const side=leaf%2?1:-1, along=Math.floor(leaf/2)*4
      const yaw=branchAngle+side*(.50+random()*.50), c=Math.cos(yaw), s=Math.sin(yaw)
      const halfLength=4.6+4*random(), halfWidth=2.1+1.7*random()
      const cx=ox+along*dx+halfLength*c, cy=oy+along*dy+halfLength*s
      const light=18+pigment+53*random()
      for(let y=Math.floor(cy-halfLength);y<=cy+halfLength;y++){
        for(let x=Math.floor(cx-halfLength);x<=cx+halfLength;x++){
          const u=((x-cx)*c+(y-cy)*s)/halfLength
          const v=(-(x-cx)*s+(y-cy)*c)/halfWidth
          if(Math.abs(u)>1 || Math.abs(v)>1-Math.pow(Math.abs(u),1.55)) continue
          const tone=light+(v>0?8:-7)-4*u+(Math.abs(v)<.14?8:0)
          const i=4*((y&255)*size+(x&255))
          pixels[i]=43+tone*.85; pixels[i+1]=55+tone; pixels[i+2]=32+tone*.60
        }
      }
    }
  }
  const map=new THREE.DataTexture(pixels,size,size)
  map.colorSpace=THREE.SRGBColorSpace
  map.wrapS=map.wrapT=THREE.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=THREE.LinearMipmapLinearFilter
  map.magFilter=THREE.LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

/** Use the existing campus tree geometry for street and garden planting. Low
 * clipped hedges share one draw call and one collision rectangle per bed. */
export function addSportsPlanting(group:THREE.Group, plantTree:PlantTree) {
  // OSM 1263980842 records the court-side tree row. Keep breaks for both
  // pedestrian approaches; individual stems and heights are estimates.
  for (const [i,z] of [-49,-41,-34,-18,-10,-2,6,15,24,33,40].entries()) {
    plantTree(197.35+.15*Math.sin(i),z,6.2+(i%4)*.63,i+34)
  }
  for(const [i,[x,z,h]] of [
    [244.6,12.4,7.1],[274.0,12.8,6.9],
    [247.0,25.3,8.8],[269.0,26.0,7.6],[249.5,38.9,8.0],[273.5,39.4,9.1],
    [225.6,-59.6,6.4],
  ].entries()) plantTree(x,z,h,52+i)

  const positions:number[]=[], uvs:number[]=[], colors:number[]=[], indices:number[]=[], solids:Footprint[]=[]
  // Cross section of a trimmed hedge with a darker foot and rounded shoulders.
  const profile=[[-.40,.03],[-.49,.20],[-.50,.66],[-.45,.90],[-.30,.98],
                 [0,1],[.30,.98],[.45,.90],[.50,.66],[.49,.20],[.40,.03]]
  function bed(x:number,z:number,length:number,depth:number,height:number) {
    solids.push({minX:x-length/2,maxX:x+length/2,minZ:z-depth/2,maxZ:z+depth/2})
    const alongX=length>depth
    const span=Math.max(length,depth), width=Math.min(length,depth), rows=Math.ceil(span/.24)
    const start=positions.length/3, stride=profile.length
    const perimeter=[0]
    for(let k=1;k<stride;k++) perimeter.push(perimeter[k-1]+Math.hypot(
      (profile[k][0]-profile[k-1][0])*width,(profile[k][1]-profile[k-1][1])*height))
    for(let i=0;i<=rows;i++){
      const along=span*i/rows-span/2, topWave=.019*Math.sin(along*2.4+z)
      for(let k=0;k<stride;k++){
        const [cross,h]=profile[k]
        const scatter=Math.sin(13.7*i+19.4*k+z*x)
        const side=cross*width+.021*scatter, y=.036+h*height+(topWave+.016*scatter)*h
        positions.push(x+(alongX?along:-side),y,z+(alongX?side:along))
        uvs.push((along+x*.37)/.83,(perimeter[k]+z*.23)/.83)
        const tone=.55+.38*h+.065*scatter
        colors.push(tone,tone,tone)
        if(i<rows && k<stride-1){
          const a=start+i*stride+k, b=a+stride
          indices.push(a,a+1,b,a+1,b+1,b)
        }
      }
    }
    // Give the tips independent UVs so individual leaves continue onto the
    // short faces a walker sees when approaching a break in a hedge.
    for(const row of [0,rows]){
      const cap=positions.length/3
      for(let k=0;k<stride;k++){
        const point=(start+row*stride+k)*3
        positions.push(positions[point],positions[point+1],positions[point+2])
        colors.push(colors[point],colors[point+1],colors[point+2])
        uvs.push(profile[k][0]*width/.83,profile[k][1]*height/.83)
      }
      for(let k=1;k<stride-1;k++){
        if(row===0) indices.push(cap,cap+k+1,cap+k)
        else indices.push(cap,cap+k,cap+k+1)
      }
    }
  }
  // West hedge reads as a continuous strip in A60 with an estimated passage
  // opposite the hall recess. At the south door, keep the sign and axes open.
  // C33–40 follows a hedge on the tennis-garden side. Leave gaps at
  // the pedestrian crossing and side-road corners.
  bed(197.0,-229,1.0,17,.52)
  bed(197.0,-254,1.0,14,.51)
  bed(198.9,-108.5,1.05,34,.70)
  bed(198.9,-150.0,1.05,38,.72)
  bed(198.9,-181.9,1.05,18,.69)
  bed(197.4,-43.0,1.0,21,.82)
  bed(197.4,6.4,1.0,54.4,.83)
  bed(226.0,-49.5,1.28,17,.65)
  bed(227.9,-5.8,.90,7.5,.64)
  bed(239.9,6.0,7.6,.78,.56)
  bed(245.5,12.2,7.1,1.15,.58)
  bed(271.8,12.4,6.8,1.05,.68)
  bed(254.6,31.0,1.12,13.0,.66)
  bed(261.4,31.0,1.12,13.0,.75)

  const shrub=new THREE.BufferGeometry()
  shrub.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  shrub.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  shrub.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  shrub.setIndex(indices)
  shrub.computeVertexNormals()
  shrub.computeBoundingSphere()
  const foliage=new THREE.MeshStandardMaterial({map:hedgeLeafTexture(),vertexColors:true,roughness:.95})
  const hedge=new THREE.Mesh(shrub,foliage)
  hedge.name='体育馆球场侧及南门厅低篱 · 修剪高度推定'
  hedge.castShadow=hedge.receiveShadow=true
  group.add(hedge)
  noticeCases(group,solids)
  return solids
}
