import * as THREE from 'three'
import { polygonBlocker, type SitePoint } from './site-plan.ts'
import { dormEight, dormNine } from './dormitory-plan.ts'

// © OpenStreetMap contributors, ODbL 1.0. Source nodes, versions, projection
// and the separate image-derived L outline are in references/sports-street/.
export const streetLBlock:SitePoint[]=[
  [130.5,-205.5],[187.8,-205.5],[188.1,-216.2],[195.5,-216.2],
  [195.5,-265.4],[178,-265.4],[178,-226.7],[130.5,-223.4],
]
const greenhouse:SitePoint[]=[
  [216.1,-316.2],[216.2,-301.7],[295.4,-301.8],[295.4,-316.2],[278.2,-316.2],[217.4,-316.2],
]
const podium:SitePoint[]=[[80.2,-423.4],[80.2,-393.3],[80.2,-389.5],[367.9,-389.1],[367.8,-423.1]]
const towers:SitePoint[][]=[
  [[90.7,-415.8],[90.7,-389.6],[154.8,-389.5],[154.7,-415.7]],
  [[179.3,-389.6],[179.3,-407.5],[221.5,-407.5],[221.5,-389.5]],
  [[243.8,-415.3],[243.8,-389.5],[276.1,-389.4],[276.1,-415.3]],
  [[315.5,-389.3],[355.9,-389.2],[356.5,-414.9],[315.8,-415.3]],
]

type Point=[number,number,number]
type UV=readonly [number,number]
const unitUV:UV[]=[[0,0],[1,0],[1,1],[0,1]]

// Each independently visible group of buildings has one opaque surface batch.
// Only the far towers and the dorm use a separate repeated window material.
function surfaces(){
  const positions:number[]=[],colors:number[]=[],uvs:number[]=[],indices:number[]=[]
  const color=new THREE.Color()
  function face(points:Point[],tone:number,tex:UV[]=unitUV){
    const first=positions.length/3
    color.setHex(tone)
    for(const [i,p] of points.entries()){
      positions.push(...p);colors.push(color.r,color.g,color.b);uvs.push(...tex[i])
    }
    indices.push(first,first+1,first+2)
    if(points.length===4)indices.push(first,first+2,first+3)
  }
  function finish(group:THREE.Group,name:string,map:THREE.Texture|null=null){
    const geom=new THREE.BufferGeometry()
    geom.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
    geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
    geom.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
    geom.setIndex(indices); geom.computeVertexNormals();geom.computeBoundingSphere()
    const mesh=new THREE.Mesh(geom,new THREE.MeshStandardMaterial({
      vertexColors:true,map,roughness:.79,side:THREE.DoubleSide,
    }))
    mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh)
  }
  return {face,finish}
}
type Surfaces=ReturnType<typeof surfaces>

function horizontal(surface:Surfaces,ring:SitePoint[],h:number,color:number){
  const contour=ring.map(([x,z])=>new THREE.Vector2(x,-z))
  for(const tri of THREE.ShapeUtils.triangulateShape(contour,[]))
    surface.face(tri.map(i=>[ring[i][0],h,ring[i][1]]),color)
}
function alongWall(ring:SitePoint[],index:number) {
  const [ax,az]=ring[index], [bx,bz]=ring[(index+1)%ring.length]
  const length=Math.hypot(bx-ax,bz-az), tx=(bx-ax)/length,tz=(bz-az)/length
  const sign=THREE.ShapeUtils.isClockWise(ring.map(([x,z])=>new THREE.Vector2(x,z)))?1:-1
  const point=(s:number,y:number,d=0):Point=>[ax+s*tx-d*tz*sign,y,az+s*tz+d*tx*sign]
  const rect=(left:number,right:number,bottom:number,top:number,d=0)=>
    [point(left,bottom,d),point(right,bottom,d),point(right,top,d),point(left,top,d)]
  return {length,point,rect}
}

// C41.5–45.5 shows two offset volumes, alternating red end walls and pale
// bays, a low plinth and rectangular punched windows. Heights are estimates.
function addLBlock(group:THREE.Group){
  const skin=surfaces(), floors=5, height=18.35
  for(let side=0;side<streetLBlock.length;side++){
    const {rect,point,length}=alongWall(streetLBlock,side)
    const count=Math.max(2,Math.round(length/3.48)),pitch=length/count
    skin.face(rect(0,length,.00,.50),0x8f867b)
    skin.face(rect(0,length,.50,.66,.035),0xc3b9a5)
    for(let j=0;j<count;j++){
      const a=j*pitch,b=a+pitch,t=(j+.5)/count
      const panel=side===3 ? (t<.36?0xc4aa8d:t<.69?0xab7163:0xb5b3a8) :
        side===0 ? (t<.66?0xb9b5aa:0xb37d68) : side===2||side===4?0xa46758:0xb89e8f
      for(let k=0;k<floors;k++){
        const y=.66+k*3.45, left=a+pitch*.20,right=b-pitch*.20
        if(side===2 || (side===1 && j!==0)){
          skin.face(rect(a,b,y,y+3.45),k===4?0xb3a194:panel)
          continue
        }
        const sill=y+.73,top=y+2.36,d=-.17
        skin.face(rect(a,b,y,sill),panel);skin.face(rect(a,b,top,y+3.45),panel)
        skin.face(rect(a,left,sill,top),panel);skin.face(rect(right,b,sill,top),panel)
        skin.face([point(left,sill),point(left,top),point(left,top,d),point(left,sill,d)],0x796e64)
        skin.face([point(right,sill,d),point(right,top,d),point(right,top),point(right,sill)],0x968878)
        skin.face([point(left,top,d),point(right,top,d),point(right,top),point(left,top)],0x70675d)
        skin.face([point(left,sill,.04),point(right,sill,.04),point(right,sill,d),point(left,sill,d)],0xbab0a0)
        skin.face(rect(left,right,sill,top,d),0x434c50)
        skin.face(rect(left+.065,right-.065,sill+.065,top-.065,d+.013),
          [0x798991,0x6e808b,0x60727b,0x849096,0x74848b][(j+2*k+side)%5])
        const mid=left+(right-left)*((j%3===1)?.40:.55)
        skin.face(rect(mid-.025,mid+.025,sill+.07,top-.07,d+.025),0x505858)
        skin.face(rect(left+.06,right-.06,top-.49,top-.45,d+.028),0x545d5c)
      }
    }
    skin.face(rect(0,length,17.91,height),0xb7ada0)
    skin.face(rect(0,length,height,height+.15,.06),0xd0c6b6)
  }
  horizontal(skin,streetLBlock,height,0xb6b1a5)
  // Two sets of dark roof strips can be distinguished in the overhead image.
  // Their use and the subdivision of the arrays are not identified.
  function rooftop(x:number,z:number,w:number,d:number,nx:number,nz:number){
    for(let ix=0;ix<nx;ix++) for(let iz=0;iz<nz;iz++) {
      const xx=x+ix*w/nx,zz=z+iz*d/nz
      const x2=xx+w/nx-.12,z2=zz+d/nz-.16
      skin.face([[xx,height+.13,zz],[xx,height+.13,z2],[x2,height+.13,z2],[x2,height+.13,zz]],
        (ix+iz)%4===2?0x5a666c:0x515d62)
    }
  }
  rooftop(132,-213.4,52,6.2,16,3);rooftop(139,-220.7,37,5.2,12,2)
  rooftop(180.2,-251.6,12.4,15.9,5,6)
  skin.finish(group,'C42–45 体育街西侧 L 形楼 · 影像墙基估算')
}

function windowTile(kind:'tower'|'dorm'){
  if(typeof document==='undefined')return null
  const c=document.createElement('canvas');c.width=c.height=256
  const ctx=c.getContext('2d')!
  for(let y=0;y<4;y++)for(let x=0;x<4;x++){
    const u=x*64,v=y*64,tower=kind==='tower'
    ctx.fillStyle=tower?['#d8d3c8','#d1d0c8','#d6d3ca','#c4c5be'][x]:'#c0bbb3'
    ctx.fillRect(u,v,64,64)
    if(tower){
      ctx.fillStyle='#dcd7ca';ctx.fillRect(u,v,7,64)
      ctx.fillStyle='#9e9d95';ctx.fillRect(u+7,v,3,64)
    }
    const left=tower?12:13,top=tower?5:16,w=tower?45:39,h=tower?51:29
    ctx.fillStyle='#525e63';ctx.fillRect(u+left-1,v+top-1,w+2,h+3)
    const c1=['#74848e','#8c989b','#687b86','#7f8c91'][(x+3*y)%4]
    const grad=ctx.createLinearGradient(0,v+top,0,v+top+h)
    grad.addColorStop(0,c1);grad.addColorStop(1,'#657479')
    ctx.fillStyle=grad;ctx.fillRect(u+left,v+top,w,h)
    ctx.fillStyle='#a1a6a5';ctx.fillRect(u+left+w*.48,v+top,2,h)
    ctx.fillStyle='#737e7d';ctx.fillRect(u+left,v+top+h*.72,w,2)
    ctx.fillStyle=tower?'#a8a79e':'#b1ada6';ctx.fillRect(u+left-2,v+top+h+2,w+4,2)
  }
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4
  return map
}

function simpleBlock(walls:Surfaces,trim:Surfaces,ring:SitePoint[],bottom:number,top:number,
  floors:number,bay:number,tones:number[],cornice:number,detailed?:ReadonlySet<number>){
  for(let i=0;i<ring.length;i++){
    const {rect,length}=alongWall(ring,i)
    const repeat=Math.max(1,Math.round(length/bay))/4
    if(!detailed?.has(i))
      walls.face(rect(0,length,bottom,top),tones[i%tones.length],[[0,0],[repeat,0],[repeat,floors/4],[0,floors/4]])
    trim.face(rect(0,length,top,top+.29,.025),cornice)
  }
  horizontal(trim,ring,top+.29,0xa29f97)
}

function dormBrickMap() {
  if (typeof document==='undefined') return null
  const tile=new THREE.TextureLoader().load(new URL('./surfaces/dorm-brick.webp',import.meta.url).href)
  tile.colorSpace=THREE.SRGBColorSpace
  tile.wrapS=tile.wrapT=THREE.RepeatWrapping
  tile.anisotropy=4
  return tile
}

// C048 shows a particularly plain brick corner carrying the number disc.
// C049–051 also shows projecting pale jambs, a parapet band and deep glazing
// on the opposite wing. Only faces reached on the new street need this mesh.
function addDormitories(group:THREE.Group) {
  const distant=surfaces(),brick=surfaces(),trim=surfaces(),glass=surfaces()
  const height=18.2
  for(const [ring,isNine] of [[dormNine,true],[dormEight,false]] as const) {
    const near=new Set(isNine?[0,1,15,18,19]:[0,8,9,10])
    simpleBlock(distant,trim,ring,0,height,5,3.60,[0xc2ae9a,0xb88f7d,0xd4c5af],0xbdb0a1,near)
    for(const edge of near){
      const {rect,point,length}=alongWall(ring,edge)
      const gable=isNine&&(edge===18||edge===1)
      const red=gable||(!isNine&&edge===10)||(isNine&&edge===15)
      const bays=Math.max(1,Math.round(length/(gable?3.16:3.56))),pitch=length/bays
      function wall(a:number,b:number,low:number,high:number,tone:number){
        brick.face(rect(a,b,low,high),tone,[[a/.96,low/.56],[b/.96,low/.56],
          [b/.96,high/.56],[a/.96,high/.56]])
      }
      trim.face(rect(0,length,0,.49,.025),red?0x94897d:0xa89c89)
      trim.face(rect(0,length,.49,.60,.046),0xb8ac98)
      for(let j=0;j<bays;j++){
        const a=j*pitch,b=(j+1)*pitch
        const projection=!red && (j%4===0||j%4===3)
        const paleHead=!red && !projection
        const base=red?0xb57b66:projection?0xc5baab:0xcfad98
        for(let level=0;level<5;level++){
          const low=.60+level*3.42,high=low+3.42
          // The plaque stands on an uninterrupted brick pier, clearly visible in C048.
          if(gable && j>=Math.ceil(bays*.58)){
            wall(a,b,low,high,base);continue
          }
          const left=a+pitch*(red?.26:.17),right=b-pitch*(red?.23:.15)
          const sill=low+(level===0?.70:.75),head=low+2.58,recess=red?-.18:-.30
          wall(a,left,sill,head,base);wall(right,b,sill,head,base)
          wall(a,b,low,sill,base);wall(a,b,head,high,paleHead&&level===4?0xdcd0b7:base)
          trim.face([point(left,sill),point(left,head),point(left,head,recess),point(left,sill,recess)],0x857667)
          trim.face([point(right,sill,recess),point(right,head,recess),point(right,head),point(right,sill)],0x9c8e7f)
          trim.face([point(left,head,recess),point(right,head,recess),point(right,head),point(left,head)],0x706762)
          trim.face([point(left,sill,.07),point(right,sill,.07),point(right,sill,recess),point(left,sill,recess)],0xb4ad9e)
          trim.face(rect(left,right,sill,sill+.07,.055),0xa2998b)
          trim.face(rect(left,right,sill,head,recess),0x454e50)
          const mull=left+(right-left)*(.43+.09*(j%2)),top=head-.45
          const panes=[0x71838a,0x849397,0x62727a,0x70818a,0x8a9595]
          for(const [u,v] of [[left+.052,mull-.025],[mull+.025,right-.052]]){
            glass.face(rect(u,v,sill+.059,top-.021,recess+.014),panes[(2*j+level+edge)%5])
            glass.face(rect(u,v,top+.021,head-.06,recess+.014),panes[(j+level+edge)%5])
          }
          if(projection){
            const l=a+.07,r=a+.30,depth=.24
            trim.face(rect(l,r,low,high,depth),0xd5cbb9)
            trim.face([point(r,low,depth),point(r,high,depth),point(r,high),point(r,low)],0xada28f)
            trim.face([point(l,low),point(l,high),point(l,high,depth),point(l,low,depth)],0xb7ac99)
          }
        }
      }
      wall(0,length,17.70,18.2,red?0xb27e68:0xd7c9b0)
      trim.face(rect(0,length,17.61,17.78,.10),red?0xb79079:0xc8bda9)
    }
  }
  distant.finish(group,'8、9 号楼折翼 · 远侧窗带',windowTile('dorm'))
  brick.finish(group,'C048 宿舍沿街面 · 红砖和窗间墙',dormBrickMap())
  trim.finish(group,'8、9 号宿舍 · 窗洞侧壁、浅色翼墙与屋顶')
  glass.finish(group,'8、9 号宿舍 · 退进窗格')
  let face:THREE.Texture|null=null
  if(typeof document!=='undefined'){
    const c=document.createElement('canvas');c.width=c.height=128
    const ctx=c.getContext('2d')!
    ctx.fillStyle='#304f77';ctx.fillRect(0,0,128,128)
    ctx.beginPath();ctx.arc(64,64,56,0,2*Math.PI);ctx.strokeStyle='#a7b9c6';ctx.lineWidth=2;ctx.stroke()
    ctx.fillStyle='#ecebe1';ctx.font='bold 74px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('9',64,68)
    face=new THREE.CanvasTexture(c);face.colorSpace=THREE.SRGBColorSpace;face.anisotropy=4
  }
  const badge=new THREE.Mesh(new THREE.CircleGeometry(.60,36),new THREE.MeshStandardMaterial({
    map:face,color:face?0xffffff:0x45658b,roughness:.65,metalness:.12,
  }))
  badge.name='C048 蓝色 9 号牌 · 尺寸与安装位置估算'
  badge.position.set(184.6,4.15,-286.25+.04);badge.rotation.y=.0055;badge.receiveShadow=true
  group.add(badge)
}

// C45.8: a small number of full-height shadowed window stacks, separated
// by pale vertical piers. The ordinary sash grid stays within these bands.
function addTower(walls:Surfaces,trim:Surfaces,ring:SitePoint[],top:number,index:number){
  const low=9.39
  for(let j=0;j<ring.length;j++){
    const {rect,point,length}=alongWall(ring,j),next=ring[(j+1)%ring.length]
    const broad=Math.abs(next[0]-ring[j][0])>Math.abs(next[1]-ring[j][1])
    const bays=Math.max(5,Math.round(length/2.88)),pitch=length/bays
    for(let k=0;k<bays;k++){
      const t=(k+.5)/bays,shift=.018*(index%3-1)
      const bank=broad ? (t>.18+shift&&t<.33+shift)||(t>.55-shift&&t<.71-shift)||(t>.84&&t<.91) :
        t>.34&&t<.63
      const base=broad?(bank?0x899ca6:0xe0d0b7):(bank?0x778890:0xb5ac98)
      const d=bank?-.64:0, a=k*pitch,b=a+pitch
      walls.face(rect(a,b,low,top,d),base,[[k/4,0],[(k+1)/4,0],[(k+1)/4,5.5],[k/4,5.5]])
      if(bank){
        trim.face([point(a,low),point(a,top),point(a,top,d),point(a,low,d)],0x837f73)
        trim.face([point(b,low,d),point(b,top,d),point(b,top),point(b,low)],0x9c9788)
        trim.face(rect(a-.06,a+.06,low,top,.04),0xc8c0ad)
      }
    }
    // Shallow floor-height changes at the crown and a coherent roof band.
    trim.face(rect(0,length,top-.21,top+.29,.07),broad?0xbeb69f:0xa9a18f)
  }
  horizontal(trim,ring,top+.29,0xa29f97)
}

// Glazing is rendered opaque for the exterior-only model. Faded interior
// rails, fine shade, and reflected sky remain legible through the long panes.
function greenhouseGlass(){
  if(typeof document==='undefined')return null
  const c=document.createElement('canvas');c.width=192;c.height=128
  const ctx=c.getContext('2d')!,sky=ctx.createLinearGradient(0,0,0,128)
  sky.addColorStop(0,'#dce2d9');sky.addColorStop(.46,'#c4cfc9')
  sky.addColorStop(.67,'#8d9d96');sky.addColorStop(.73,'#b0bbb0');sky.addColorStop(1,'#73857c')
  ctx.fillStyle=sky;ctx.fillRect(0,0,192,128)
  ctx.fillStyle='rgba(78,93,86,.33)';ctx.fillRect(0,91,192,4);ctx.fillRect(0,99,192,2)
  for(let i=0;i<8;i++){
    ctx.fillStyle=i%3?'rgba(216,225,219,.13)':'rgba(65,81,76,.18)'
    ctx.fillRect(i*27-2,0,2+(i%4)*3,128)
  }
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4
  return map
}

function addGreenhouse(group:THREE.Group){
  const frame=surfaces(),panes=surfaces(), xmin=216.15,xmax=295.4,front=-301.75,back=-316.2
  const eave=3.55,ridge=5.35,nx=28,pitch=(xmax-xmin)/nx
  for(const z of [front,back]){
    const ledge=z===front?z+.05:z-.05
    frame.face([[xmin,0,z],[xmax,0,z],[xmax,.61,z],[xmin,.61,z]],0x97968b)
    for(let i=0;i<nx;i++){
      const x=xmin+i*pitch,x2=x+pitch
      panes.face([[x,.61,z],[x2,.61,z],[x2,eave,z],[x,eave,z]],i%3===0?0xaebeb8:0xa0b5b5)
      const width=i%4?.095:.15
      frame.face([[x,.61,ledge],[x+width,.61,ledge],[x+width,eave,ledge],[x,eave,ledge]],0xbec6be)
      frame.face([[x,1.72,ledge],[x2,1.72,ledge],[x2,1.80,ledge],[x,1.80,ledge]],0xb7c0b6)
    }
    frame.face([[xmin,eave-.12,z],[xmax,eave-.12,z],[xmax,eave+.10,ledge],[xmin,eave+.10,ledge]],0xc9cac0)
  }
  const gutter=(front+back)/2
  const rows=[[front,eave],[(front+gutter)/2,ridge],[gutter,eave],[ (gutter+back)/2,ridge],[back,eave]]
  for(let j=0;j<rows.length-1;j++){
    const [z,h]=rows[j],[z2,h2]=rows[j+1]
    frame.face([[xmin,h,z],[xmax,h,z],[xmax,h2,z2],[xmin,h2,z2]],j%2?0x96a7a1:0xb4c0b8)
    for(let i=0;i<=nx;i++){
      const x=xmin+i*pitch
      frame.face([[x,h+.035,z],[x+.075,h+.035,z],[x+.075,h2+.035,z2],[x,h2+.035,z2]],0xc2c9be)
    }
    for(const x of [xmin,xmax]){
      const outer=x===xmin?x-.05:x+.05
      frame.face([[x,0,z],[x,0,z2],[x,.60,z2],[x,.60,z]],0x968f81)
      for(let k=0;k<3;k++){
        const za=z+(z2-z)*k/3,zb=z+(z2-z)*(k+1)/3
        const ha=h+(h2-h)*k/3,hb=h+(h2-h)*(k+1)/3
        panes.face([[x,.6,za],[x,.6,zb],[x,hb,zb],[x,ha,za]],(j+k)%3===0?0xaebdb4:0xa3b5af)
        frame.face([[outer,.6,za],[outer,.6,za-.095],[outer,ha,za-.095],[outer,ha,za]],0xc4cbbf)
      }
      for(const level of [1.73,3.46])
        frame.face([[outer,level,z],[outer,level,z2],[outer,level+.065,z2],[outer,level+.065,z]],0xb9c0b6)
      frame.face([[outer,h-.1,z],[outer,h2-.1,z2],[outer,h2+.06,z2],[outer,h+.06,z]],0xc9c9bb)
    }
  }
  frame.finish(group,'C46 道路尽端温室 · OSM 1263803740')
  panes.finish(group,'C46 温室 · 玻璃分格',greenhouseGlass())
}

export function addStreetBuildings(group:THREE.Group){
  addLBlock(group)
  addDormitories(group)
  addGreenhouse(group)
  const towersWalls=surfaces(),trim=surfaces()
  simpleBlock(towersWalls,trim,podium,0,9.1,3,5.5,[0xd1c1ad],0xbeb19f)
  for(const [i,ring] of towers.entries()){
    const top=[77.9,78.4,77.5,77][i]
    addTower(towersWalls,trim,ring,top,i)
  }
  towersWalls.finish(group,'银河时代广场 · OSM 裙房与四组上部轮廓',windowTile('tower'))
  trim.finish(group,'银河时代广场 · 竖向构件与屋顶')
  return polygonBlocker([streetLBlock,dormEight,dormNine,greenhouse,podium])
}
