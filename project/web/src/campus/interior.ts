import * as THREE from 'three'
import { EYE_HEIGHT, WALKER_RADIUS, type Footprint } from '../movement.ts'
import { buildFurnishings } from './furnishings.ts'
import { brushedMetal, roomDaylight, terrazzoFloor, veneeredWood } from './classroom-surfaces.ts'
import { corridorReflectionStats, corridorWings, createCorridorReflection, polishedTerrazzo, publishCorridorReflectionStats, researchPoster,
  wayfindingPlate, type CorridorWingId } from './df-corridor.ts'
import { mountPrint } from './hall-graphics.ts'
import { finishHallSurfaces } from './hall-surfaces.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { doors, DOOR_HEIGHT, DOOR_WIDTH, floorY, FLOOR_ONE, FLOOR_TWO, FLOOR_THREE, groundHeight, inSample, CROSSING, storeys,
  roomAt, STAIR, storeyAt, TOP, type DoorId, type Storey } from './interior-layout.ts'

const brick = (color: number, roughness = 0.82, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness })
const cube = new THREE.BoxGeometry()
const shaft = new THREE.CylinderGeometry(1, 1, 1, 10)
const colors = {
  wall: brick(0xddd8cc), plaster: brick(0xf6f3e8), dado: brick(0xb7c5bc,.52),
  trim: brick(0xd8c6a5,.55), deep: brick(0x395b50), wood: veneeredWood(0xedcc9e,true),
  rail: brushedMetal(0x89938d,.39,.56), frame: brick(0x483f36), ceiling: brick(0xe0dfd4),
  stone: brick(0xc0b5a0), stair: brick(0xcac9bf,.59), nosing: brick(0x646c67),
  inlay: brick(0x7a8881,.46), steel: brushedMetal(0x9aa4a4,.36,.52), enamel: brick(0x964c42,.43),
  reveal: brick(0xb7b8ae), louvre: brick(0x657773), ivory: brick(0xf1ebe1,.43),
  cabinet: brick(0x798887,.54,.24), cabinetTrim:brick(0x404b4c,.48,.32), bin:brick(0xa89879,.89),
  // 东附一楼走廊专用：低饱和灰绿哑光护墙、规整踢脚线与金属压条、深灰门套。
  dado1F: brick(0xa7b6ac,.84), nosing1F: brick(0x6f7673,.66), trim1F: brushedMetal(0x8f9894,.42,.56),
  casing: brick(0x4d5358,.58),
  glow: new THREE.MeshStandardMaterial({color: 0xfff3d8, emissive: 0xffe6ba, emissiveIntensity: 1.5}),
}
type Finish = keyof typeof colors
finishHallSurfaces([colors.plaster,colors.dado,colors.ceiling],colors.stair)
for(const mat of Object.values(colors)) roomDaylight(mat)
// A low indirect component represents interreflection from the lit teaching wing.
colors.plaster.emissive.setHex(0x655e53);colors.plaster.emissiveIntensity=.32
colors.dado.emissive.setHex(0x546258);colors.dado.emissiveIntensity=.30
colors.stair.emissive.setHex(0x5f615c);colors.stair.emissiveIntensity=.26
const rect = (x1: number, z1: number, x2: number, z2: number): Footprint =>
  ({ minX: x1, maxX: x2, minZ: z1, maxZ: z2 })

function acousticMaterial() {
  const n = 96
  const bytes = new Uint8Array(n * n * 4)
  let seed = 4827
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    const v = (seed >>> 22) / 1024
    const joint = x === 0 || y === 0
    const offset=joint ? -52 : x===1 || y===1 ? 7 : v<.09 ? -24 : v*6-3
    bytes.set([229+offset,226+offset,215+offset,255],(x+y*n)*4)
  }
  const texture = new THREE.DataTexture(bytes, n, n)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  const mat=new THREE.MeshStandardMaterial({map:texture,roughness:.94,emissive:0xaba79d,emissiveIntensity:.23})
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float lot=fract(sin(dot(floor(vMapUv),vec2(53.31,17.42)))*3137.41);
      diffuseColor.rgb*=.953+lot*.074;`)
  }
  return mat
}

const observationGlass=new THREE.MeshStandardMaterial({color:0xc4d6d1,transparent:true,opacity:.18,
  depthWrite:false,roughness:.24,metalness:.10,forceSinglePass:true})
observationGlass.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
    diffuseColor.a=mix(.13,.49,grazing*grazing);`)
}

function label(group: THREE.Group, text: string, x: number, y: number, z: number,
  width: number, height: number, yaw = 0, accent = false) {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = Math.round(canvas.width * height / width)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = accent ? '#e8e2d5' : '#314d42'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = accent ? '#355044' : '#f4f0e1'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '600 ' + Math.floor(canvas.height * 0.57) + 'px "Microsoft YaHei",sans-serif'
  ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width * 0.92)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({map: texture, roughness: 0.88, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.10}))
  sign.position.set(x,y,z)
  sign.rotation.y = yaw
  group.add(sign)
}

export function buildInterior() {
  const group = new THREE.Group()
  group.name = '东附与西附 · 三层可探索样板'
  const solids: Record<Storey, Footprint[]> = {1: [], 2: [], 3: []}
  const batches = new Map<string, { shape: THREE.BufferGeometry; finish: Finish; matrices: THREE.Matrix4[] }>()
  const temp = new THREE.Object3D()
  function stamp(shape: THREE.BufferGeometry, finish: Finish) {
    const key = shape.uuid + finish
    let batch = batches.get(key)
    if (!batch) {
      batch = {shape, finish, matrices: []}
      batches.set(key, batch)
    }
    temp.updateMatrix()
    batch.matrices.push(temp.matrix.clone())
  }
  function box(x: number, y: number, z: number, width: number, height: number, depth: number, finish: Finish) {
    temp.position.set(x, y, z)
    temp.rotation.set(0,0,0)
    temp.scale.set(width,height,depth)
    stamp(cube, finish)
  }
  const up = new THREE.Vector3(0,1,0)
  function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, finish: Finish) {
    const delta = b.clone().sub(a)
    temp.position.copy(a).lerp(b,0.5)
    temp.quaternion.setFromUnitVectors(up, delta.clone().normalize())
    temp.scale.set(radius,delta.length(),radius)
    stamp(shaft,finish)
  }
  const tile=terrazzoFloor(), acoustic=acousticMaterial()
  // 两翼各一套地坪反射：贴图、投影矩阵、裁剪盒与启停状态都按翼分开管理。
  const reflections: Record<CorridorWingId, ReturnType<typeof createCorridorReflection>> = {
    df: createCorridorReflection(corridorWings.df),
    xf: createCorridorReflection(corridorWings.xf),
  }
  const polished: Record<CorridorWingId, THREE.MeshStandardMaterial> = {
    df: polishedTerrazzo(reflections.df),
    xf: polishedTerrazzo(reflections.xf),
  }
  roomDaylight(tile,true)
  roomDaylight(acoustic)
  const finishes = new Map<string, { material:THREE.Material; pieces:THREE.BufferGeometry[] }>()
  const polishedMeshes: Partial<Record<CorridorWingId, THREE.Mesh>> = {}
  type Polish = CorridorWingId | false
  function finishPlane(x1:number,z1:number,x2:number,z2:number,y:number,down:boolean,polish:Polish=false) {
    const geometry = new THREE.PlaneGeometry(x2-x1,z2-z1)
    geometry.rotateX(down ? Math.PI/2 : -Math.PI/2)
    geometry.translate((x1+x2)/2,y,(z1+z2)/2)
    const positions = geometry.attributes.position
    const cellX = down ? .60 : 2., cellZ = down ? 1.20 : 2.
    for (let i=0;i<positions.count;i++) geometry.attributes.uv.setXY(i,positions.getX(i)/cellX,positions.getZ(i)/cellZ)
    const key = [Math.sign(x1+x2),Math.round(y),down,polish].join('/')
    const entry = finishes.get(key) ?? {
      material: polish ? polished[polish] : down ? acoustic : tile, pieces: [],
    }
    entry.pieces.push(geometry)
    finishes.set(key,entry)
  }
  // tops 允许把一块楼板的面层拆成若干矩形，其中一部分用抛光水磨石。
  function slab(x1: number,z1: number,x2: number,z2: number, y: number,
    tops?: readonly (readonly [number,number,number,number,Polish])[]) {
    const w = x2-x1, d = z2-z1, thickness = 0.19
    box((x1+x2)/2, y-thickness/2-0.004, (z1+z2)/2, w,thickness,d,'ceiling')
    if(tops) for(const [a,b,c,e,polish] of tops) finishPlane(a,b,c,e,y,false,polish)
    else finishPlane(x1,z1,x2,z2,y,false)
    if(y>FLOOR_ONE) finishPlane(x1,z1,x2,z2,y-thickness-.009,true)
  }
  // Cut each elevated slab only where its incoming flight actually penetrates it.
  // tops 用正坐标描述，按 side 镜像后再交给 slab，西附才不会被画到东附一侧。
  function spanSlab(side:number, a:number,z0:number,b:number,z1:number,y:number,
    tops?: readonly (readonly [number,number,number,number,Polish])[]) {
    const mirrored = tops?.map(([p,q,r,s,polish]) =>
      [Math.min(side*p,side*r),q,Math.max(side*p,side*r),s,polish] as const)
    slab(Math.min(side*a,side*b),z0,Math.max(side*a,side*b),z1,y,mirrored)
  }
  for(const f of storeys) {
    const y=floorY(f)
    for(const side of [-1,1]) {
      // 东附 DF 与西附 XF 一楼只把三段同高通道拆成抛光水磨石批次，教室、卫生间和楼梯间沿用原地面。
      const oneF: Polish = f===1 ? (side>0 ? 'df' : 'xf') : false
      spanSlab(side,20,-7,53.05,-2,y,oneF?[[20,-7,53.05,-2,oneF]]:undefined)
      spanSlab(side,44.15,-2,53.05,16,y,oneF?[[44.15,-2,53.05,16,oneF]]:undefined)
      spanSlab(side,40.5,16,82.8,31.58,y,oneF?[[40.5,16,82.8,20,oneF],[40.5,20,82.8,31.58,false]]:undefined)
      if(f===1) spanSlab(side,32.25,-18,44.5,-7,y)
      else {
        const stairX=f===2?STAIR.firstX:STAIR.secondX
        spanSlab(side,32.25,-18,44.5,STAIR.far,y)
        spanSlab(side,32.25,STAIR.near,44.5,-7,y)
        spanSlab(side,32.25,STAIR.far,stairX-STAIR.halfWidth,STAIR.near,y)
        spanSlab(side,stairX+STAIR.halfWidth,STAIR.far,44.5,STAIR.near,y)
      }
    }
  }
  // Only the third storey has an accessible cross-building corridor.
  // The shell's structural soffit already ends at the third-floor datum.
  // Mount only the terrazzo finish above it, with no coincident slab faces.
  finishPlane(-20,CROSSING.far,20,CROSSING.near,FLOOR_THREE+.010,false)
  finishPlane(-20,CROSSING.far,20,CROSSING.near,TOP-.20,true)
  for(const side of [-1,1]) {
    for(const [a,z0,b,z1] of [[20,-7,53.05,-2],[44.15,-2,53.05,16],[40.5,16,82.8,31.58],[32.25,-18,44.5,-7]])
      finishPlane(Math.min(side*a,side*b),z0,Math.max(side*a,side*b),z1,TOP-.20,true)
  }
  for (const {material,pieces} of finishes.values()) {
    const mesh=new THREE.Mesh(mergeGeometries(pieces)!,material)
    mesh.receiveShadow=true
    group.add(mesh)
    for(const [id,mat] of Object.entries(polished)) if(material===mat) polishedMeshes[id as CorridorWingId]=mesh
    for(const piece of pieces) piece.dispose()
  }
  const layerHeight=(f:Storey)=>(f===1?FLOOR_TWO:f===2?FLOOR_THREE:TOP)-floorY(f)-.19
  /** 一楼走廊护墙：'auto' 沿用东附整层规则，'corridor' 只在显式指定的走廊墙面加。 */
  type WallTone = 'auto' | 'corridor'
  /**
   * clad=0 两面都贴（东附现状）；clad=±1 只贴指定一侧，教室、卫生间和楼梯间那一面
   * 保持原有抹灰。薄板以墙面为中心，走廊侧的凸出量与双面做法相同。
   */
  function wall(floor: Storey, x1: number,z1: number,x2: number,z2: number, tone: WallTone = 'auto', clad: 0|1|-1 = 0) {
    const fy = floorY(floor), w = x2-x1, d = z2-z1, h = layerHeight(floor)
    const x=(x1+x2)/2,z=(z1+z2)/2
    // 东附一楼走廊改用低饱和灰绿哑光护墙、规整踢脚线和金属压条。
    const corridor1F = tone==='corridor' || (floor===1&&x1>0)
    box(x,fy+h/2,z,w,h,d,'plaster')
    const alongX = w>=d, thickness = alongX?d:w
    const cladBox = (extra:number, height:number, y:number, finish:Finish) => {
      if(!clad) box(x,y,z,w+extra,height,d+extra,finish)
      else if(alongX) box(x,y,z+clad*thickness/2,w+extra,height,extra,finish)
      else box(x+clad*thickness/2,y,z,extra,height,d+extra,finish)
    }
    cladBox(.016,1.04,fy+.52,corridor1F?'dado1F':'dado')
    cladBox(.025,.035,fy+1.04,corridor1F?'trim1F':'trim')
    if(corridor1F) cladBox(.032,.12,fy+.06,'nosing1F')
    else cladBox(.025,.15,fy+.075,'nosing')
    solids[floor].push(rect(x1,z1,x2,z2))
  }
  const names = {outside:'室外',tunnel:'开放风洞',bridge:'东西附楼连通廊',xfCorridor:'西附 XF 走廊',
    dfCorridor:'东附 DF 走廊',xfStairs:'西附 XF 楼梯',dfStairs:'东附 DF 楼梯',lecture:'西附讲授教室',
    seminar:'东附研讨教室',xfWC:'西附卫生间',dfWC:'东附卫生间',studio:'西附多媒体教室'}
  // Mutable collision cells follow the door leaf, including intermediate swing angles.
  const leaves = doors.map(spec => {
    const {floor,x,z} = spec
    const fy = floorY(floor)
    const leaf = new THREE.Group()
    leaf.name = spec.label + ' · 转轴门'
    leaf.position.set(x-DOOR_WIDTH/2,fy,z)
    const width = DOOR_WIDTH - 0.045
    // All the opaque parts of a leaf follow the same hinge. Submit one batch
    // per finish in the primary, shadow and wet-ground views.
    const pieces = new Map<Finish, THREE.Matrix4[]>()
    function piece(px: number, py: number, pz: number, w: number, h: number, d: number, mat: Finish) {
      const entries = pieces.get(mat) ?? []
      const matrix = new THREE.Matrix4().makeScale(w,h,d).setPosition(px,py,pz)
      entries.push(matrix)
      pieces.set(mat,entries)
    }
    // Slim observation light between two stiles, an opaque modesty panel on the washroom.
    if (spec.id === 'xfWC' || spec.id === 'dfWC') piece(width/2,1.14,0,width,2.28,.06,'deep')
    else {
      piece(width/2,.59,0,width,1.18,.06,'wood')
      piece(width/2,2.14,0,width,.28,.06,'wood')
      piece(.14,1.59,0,.28,.82,.06,'wood')
      piece((width+.55)/2,1.59,0,width-.55,.82,.06,'wood')
      const glass = new THREE.Mesh(cube,observationGlass)
      glass.position.set(.415,1.59,0); glass.scale.set(.27,.82,.014); leaf.add(glass)
      for(const face of [-1,1]) {
        for(const side of [-1,1]){
          piece(.415+side*.130,1.59,face*.026,.013,.822,.018,'frame')
          piece(.415,1.59+side*.402,face*.026,.260,.015,.018,'frame')
        }
      }
    }
    for(const s of [-1,1]) {
      piece(width/2,.17,s*.031,width-.12,.21,.008,'steel')
      for(const py of [.34,1.85]) piece(.020,py,s*.038,.030,.105,.021,'steel')
      piece(width-.16,1.02,s*.055,.085,.17,.045,'rail')
      piece(width-.22,1.03,s*.094,.19,.032,.038,'rail')
      if(spec.id==='lecture' || spec.id==='studio'){
        // Both glass beads sit on the leaf and travel with it. The glazing
        // channel and its lip show at eye level when the door stands ajar.
        for(const side of [-1,1]){
          piece(.415+side*.143,1.59,s*.034,.021,.85,.016,'rail')
          piece(.415,1.59+side*.415,s*.034,.278,.021,.016,'rail')
          piece(.415+side*.131,1.59,s*.033,.006,.811,.009,'frame')
          piece(.415,1.59+side*.403,s*.033,.263,.006,.009,'frame')
        }
        for(const px of [.102,width-.102]) for(const py of [.095,.246]){
          piece(px,py,s*.037,.011,.011,.006,'rail')
        }
        piece(width-.154,.976,s*.081,.017,.025,.010,'frame')
      }
    }
    for (const [finish,matrices] of pieces) {
      const mesh=new THREE.InstancedMesh(cube,colors[finish],matrices.length)
      matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
      mesh.castShadow=mesh.receiveShadow=true
      mesh.computeBoundingSphere()
      leaf.add(mesh)
    }
    group.add(leaf)
    for(const edge of [-1,1]) box(x+edge*(DOOR_WIDTH/2+.042),fy+DOOR_HEIGHT/2,z,.085,DOOR_HEIGHT,.24,'frame')
    box(x,fy+DOOR_HEIGHT+.045,z,DOOR_WIDTH+.17,.09,.24,'frame')
    box(x,fy+2.30,z+.040,DOOR_WIDTH,.052,.022,'frame')
    // 门牌落在门扇朝向走廊一侧的同一相对位置：西附镜像后仍贴着自家门洞。
    label(group,spec.label,x+Math.sign(x)*1.46,fy+1.65,z-.111,1.12,.31,Math.PI)
    const cells = Array.from({length:8},()=>rect(0,0,0,0))
    solids[floor].push(...cells)
    return {spec, leaf, width, angle:0, open:false, cells}
  })
  function wingWall(f:Storey,side:number,a:number,z0:number,b:number,z1:number,tone:WallTone='auto',clad:0|1|-1=0) {
    wall(f,Math.min(side*a,side*b),z0,Math.max(side*a,side*b),z1,tone,clad)
  }
  function glazedPerimeter(f:Storey,side:number,a:number,z0:number,b:number,z1:number) {
    const x0=Math.min(side*a,side*b),x1=Math.max(side*a,side*b),y=floorY(f)
    // The shell already owns the full-height jambs and glazing. A second
    // full opaque interior wall here previously turned the side windows white.
    // Keep the original collision line and return the finish below sill height.
    solids[f].push(rect(x0,z0,x1,z1))
    box((x0+x1)/2,y+.34,(z0+z1)/2,x1-x0,.68,z1-z0,'dado')
    box((x0+x1)/2,y+.052,(z0+z1)/2,x1-x0+.014,.104,z1-z0+.014,'nosing')
  }
  function horizontalWall(f:Storey,side:number,a:number,b:number,z:number,gaps:number[][],tone:WallTone='auto',clad:0|1|-1=0) {
    let edge=a
    for(const [left,right] of gaps) {
      if(left>edge) wingWall(f,side,edge,z-.10,left,z+.10,tone,clad)
      edge=right
    }
    if(b>edge) wingWall(f,side,edge,z-.10,b,z+.10,tone,clad)
  }
  function directionSign(text:string,x:number,y:number,z:number,w:number,yaw=0) {
    const endOn=Math.abs(Math.sin(yaw))>.9
    box(x,y,z,endOn?.07:w,.44,endOn?w:.07,'deep')
    label(group,text,x+.042*Math.sin(yaw),y,z+.042*Math.cos(yaw),w-.04,.38,yaw)
  }
  function wallPrint(kind:Parameters<typeof mountPrint>[1],x:number,y:number,z:number,w:number,h:number,side:number,text='') {
    box(x,y,z+side*.028,w+.055,h+.055,.056,kind==='fire'?'enamel':'steel')
    mountPrint(group,kind,x,y,z+side*.060,w,h,side>0?0:Math.PI,text)
  }
  function troffer(x:number,y:number,z:number,alongX:boolean,length=1.5) {
    const fit=(w:number,d:number)=>alongX?[w,d]:[d,w]
    const [w,d]=fit(length,.40),[iw,id]=fit(length-.065,.325)
    box(x,y-.025,z,w,.053,d,'steel')
    box(x,y-.06,z,iw,.032,id,'glow')
    for(const edge of [-1,1]) {
      const edgeOffset=edge*.179
      box(x+(alongX?0:edgeOffset),y-.064,z+(alongX?edgeOffset:0),alongX?length:.017,.022,alongX?.017:length,'rail')
      const delta=edge*(length/2-.05)
      box(x+(alongX?delta:0),y-.08,z+(alongX?0:delta),alongX?.036:.36,.014,alongX?.36:.036,'ivory')
      const screw=edge*(length/2-.017)
      box(x+(alongX?screw:0),y-.069,z+(alongX?0:screw),.015,.009,.015,'steel')
    }
  }
  function linearGroup(x:number,y:number,z:number,alongX:boolean,count:number,length:number,gap=.24) {
    for(let i=0;i<count;i++) {
      const offset=(i-(count-1)/2)*gap
      const px=alongX?x:x+offset, pz=alongX?z+offset:z
      box(px,y-.018,pz,alongX?length:.085,.036,alongX?.085:length,'steel')
      box(px,y-.040,pz,alongX?length-.07:.05,.014,alongX?.05:length-.07,'glow')
    }
  }
  for(const f of storeys) {
    const fy=floorY(f), h=layerHeight(f)
    for(const side of [-1,1]) {
      const wing=side<0?'西附 XF':'东附 DF'
      // The sill, jambs and lintel here bound a permanently open side entrance.
      const open=f===1?[-7,-3]:f===3?[CROSSING.far,CROSSING.near]:null
      const intervals=open?[[-26,open[0]],[open[1],0]]:[[-26,0]]
      for(const [z0,z1] of intervals) wingWall(f,side,20,z0,20.22,z1)
      if(f<3) box(side*20.11,fy+h+.095,-13,.22,.19,26,'plaster')
      if(f===1) {
        box(side*20.11,fy+(2.88+h)/2,-5,.22,h-2.88,4,'plaster')
        directionSign(side>0?'东附 DF · 1F':'西附 XF · 1F',side*19.96,side>0?fy+3.22:fy+3.12,-5.0,2.75,-side*Math.PI/2)
        for(const z of [-7,-3]) box(side*20.09,fy+1.43,z,.28,2.86,.11,'casing')
        // 深灰门套与暖白嵌灯：从风洞一侧认出本翼入口，门洞净宽仍为 4 米。
        for(const z of [-7.12,-2.88]) {
          box(side*19.95,fy+1.44,z,.10,2.88,.24,'casing')
          solids[1].push(rect(Math.min(side*19.90,side*20.0),z-.12,Math.max(side*19.90,side*20.0),z+.12))
        }
        box(side*19.95,fy+2.93,-5,.10,.10,4.48,'casing')
        box(side*19.894,fy+2.93,-5,.012,.045,3.6,'glow')
        for(const z of [-6.2,-5,-3.8]) {
          box(side*20.11,fy+2.868,z,.16,.02,.16,'steel')
          box(side*20.11,fy+2.860,z,.11,.012,.11,'glow')
        }
      }
      wingWall(f,side,52.87,-7,53.07,-2)
      horizontalWall(f,side,20.22,53.05,-2,[[46,51]],f===1?'corridor':'auto')
      // Keep the stair room separated from the wing hall. F2 also has an
      // independent level corridor along the outside of the switchback.
      const stairEntry=f===1?[[32.45,35.55]]:f===2?[[41.1,44.25]]:[[36.45,39.55]]
      // 西附一楼只给走廊这一面贴灰绿护墙，楼梯间内保持原有抹灰。
      const stairWallTone: WallTone = f===1&&side<0?'corridor':'auto'
      horizontalWall(f,side,20.22,53.05,-7,stairEntry,stairWallTone,f===1&&side<0?1:0)
      wingWall(f,side,32.25,-18,32.45,-7)
      wingWall(f,side,44.25,-18,44.45,-7)
      wingWall(f,side,32.25,-18,44.45,-17.8)
      if(f!==2) wingWall(f,side,40.85,-17.8,41.05,-7.1)
      directionSign(f===2?'二层平台':'楼梯  ↑',
        side*(stairEntry[0][1]+1.0),fy+1.90,-6.85,1.24)
      // The actual neck and forward annex retain their facade, including the
      // lower-storey windows. Interior walls terminate on its inside face.
      for(const x of [44.2,52.98]) {
        wingWall(f,side,x-.08,-2,x+.08,0)
        glazedPerimeter(f,side,x-.08,0,x+.08,16)
      }
      for(const x of [40.62,82.55]) glazedPerimeter(f,side,x-.09,16,x+.09,31.5)
      for(const [a,b] of [[40.6,44.1],[53.1,82.6]]) glazedPerimeter(f,side,a,16.06,b,16.26)
      horizontalWall(f,side,44.1,53.1,16.16,[[46,51]],f===1?'corridor':'auto')
      const roomDoors=doors.filter(d=>d.floor===f && Math.sign(d.x)===side)
      const gaps=roomDoors.map(d=>[Math.abs(d.x)-DOOR_WIDTH/2,Math.abs(d.x)+DOOR_WIDTH/2]).sort((a,b)=>a[0]-b[0])
      // 西附一楼教室与卫生间门外：走廊侧灰绿护墙，房间内保持原有材质。
      horizontalWall(f,side,40.6,82.6,20,gaps,f===1&&side<0?'corridor':'auto',f===1&&side<0?-1:0)
      for(const d of roomDoors)
        box(d.x,fy+DOOR_HEIGHT+(h-DOOR_HEIGHT)/2,20,DOOR_WIDTH,h-DOOR_HEIGHT,.20,'plaster')
      if(roomDoors.length) {
        for(const x of [41.60,59.69]) wingWall(f,side,x-.09,20.1,x+.09,31.48)
        if(f===1) {
          for(const x of [60.45,74.12]) wingWall(f,side,x-.09,20.1,x+.09,28.85)
          wingWall(f,side,60.45,28.67,74.12,28.87)
        }
      }
      directionSign(wing+'   ·   '+['一层','二层','三层'][f-1],side*48.55,fy+2.62,19.845,2.9,Math.PI)
      for(const x of [24,32,42,49]) troffer(side*x,fy+h,-4.6,true)
      for(const z of [1,7,13]) troffer(side*48.5,fy+h,z,false)
      for(const x of [43,50,57,64,71,78]) troffer(side*x,fy+h,18.15,true)
      // Inlaid terrazzo edge bands stay flush with the walking surface.
      for(const z of [16.56,19.54]) box(side*61.59,fy+.002,z,41.68,.004,.105,'inlay')
      wallPrint('notice',side*61.35,fy+1.60,16.274,2.14,1.12,1)
      const capX=side*40.73
      box(capX+side*.028,fy+1.62,18.14,.055,.94,.75,'steel')
      mountPrint(group,'floor',capX+side*.061,fy+1.62,18.14,.70,.89,side*Math.PI/2,f+'F')
      wallPrint('fire',side*58.1,fy+1.10,19.884,.68,.92,-1)
      box(side*58.37,fy+1.04,19.799,.025,.15,.046,'steel')
      if(side<0 && f<3){
        // Four-edge hardwood mounts, inset paper and shared hanging rail for
        // the teaching wing's two existing natural-science illustrations.
        const works=[[-62.0,'plants'],[-60.83,'waves']] as const
        box(-61.415,fy+2.32,19.875,2.48,.032,.041,'rail')
        for(const [x,art] of works){
          const back=19.873,w=.95,ht=1.17,cy=fy+1.60
          box(x,cy,back,w+.08,ht+.08,.052,'wood')
          box(x,cy,back-.031,w+.018,ht+.018,.014,'ivory')
          mountPrint(group,art,x,cy,back-.040,w,ht,Math.PI)
          for(const edge of [-1,1]) {
            box(x+edge*(w+.05)/2,cy,back-.035,.022,ht+.04,.026,'wood')
            box(x+edge*.27,fy+2.24,19.865,.012,.15,.013,'rail')
          }
        }
      }
      wallPrint('floor',side*34.5,fy+1.64,-17.791,.63,.85,1,f+'F')
      // Stair landing lights and grille sit on the actual end wall.
      troffer(side*35.65,fy+h-.015,-16.1,true,1.28)
      box(side*37.1,fy+1.85,-17.77,.82,.30,.065,'steel')
      for(let i=0;i<5;i++) box(side*37.1,fy+1.755+i*.046,-17.726,.73,.022,.027,'louvre')
      if(f===1&&side>0) {
        // ---- 东附 DF 一楼走廊：导视、展板、成组线性灯与窄长椅 ----
        // 主廊南墙（z=-2.10 面）挂三幅薄框原创校园科研展板，起点 x≈25.2。
        for(const [index,x] of [26.2,28.8,31.4].entries()) {
          const cy=fy+1.62,w=1.86,ht=1.24,back=-2.10
          box(x,cy,back-.016,w+.05,ht+.05,.032,'casing')
          box(x,cy,back-.034,w+.012,ht+.012,.010,'ivory')
          const panel=new THREE.Mesh(new THREE.PlaneGeometry(w,ht),researchPoster(index))
          panel.position.set(x,cy,back-.040)
          panel.rotation.y=Math.PI
          group.add(panel)
          // 展板上方一条洗墙灯，灯光与地面倒影形成层次。
          box(x,cy+ht/2+.13,back-.055,1.20,.030,.070,'steel')
          box(x,cy+ht/2+.112,back-.072,1.14,.012,.040,'glow')
        }
        // 楼梯口：楼层牌与局部洗墙光。
        wallPrint('floor',31.4,fy+1.64,-6.9,.63,.85,1,'1F')
        linearGroup(34,fy+h-.02,-6.45,true,1,2.8)
        // 玻璃转接廊转角短墙贴导视。
        for(const [x,face] of [[44.28,1],[52.90,-1]] as const) {
          box(x+face*.014,fy+1.66,-1.0,.028,.66,1.56,'steel')
          const plate=new THREE.Mesh(new THREE.PlaneGeometry(1.46,.56),wayfindingPlate('← 研讨教室 · 卫生间','主廊 · 楼梯 →'))
          plate.position.set(x+face*.031,fy+1.66,-1.0)
          plate.rotation.y=face*Math.PI/2
          group.add(plate)
        }
        // 教室与卫生间门外：深 0.40 米的窄长椅，贴 z=19.9 的连续实墙。
        const benchX=69,benchZ=19.70
        box(benchX,fy+0.445,benchZ,2.0,.05,.40,'wood')
        box(benchX,fy+0.405,benchZ,1.92,.04,.34,'steel')
        for(const dx of [-0.86,0.86]) {
          box(benchX+dx,fy+0.20,benchZ,.05,.40,.34,'steel')
          box(benchX+dx,fy+0.012,benchZ,.10,.024,.40,'steel')
        }
        box(benchX,fy+0.20,benchZ+.15,1.66,.04,.03,'steel')
        const benchFootprint=rect(68.0,19.50,70.0,19.90)
        solids[1].push(benchFootprint)
        // 沿吊顶分格安装成组线性灯：主廊、玻璃转接廊与教室门外。
        for(const x of [28.2,36.6,45.0]) linearGroup(x,fy+h-.02,-4.6,true,3,2.4)
        for(const z of [4,10]) linearGroup(48.5,fy+h-.02,z,false,3,2.4)
        for(const x of [53.5,67.5,74.5]) linearGroup(x,fy+h-.02,18.15,true,3,2.4)
      }
      if(f===1&&side<0) {
        // ---- 西附 XF 一楼走廊：与东附同一套展板、导视、成组线性灯与窄长椅 ----
        // 主廊南墙（z=-2.10 面）挂三幅薄框原创校园科研展板。
        for(const [index,x] of [-26.2,-28.8,-31.4].entries()) {
          const cy=fy+1.62,w=1.86,ht=1.24,back=-2.10
          box(x,cy,back-.016,w+.05,ht+.05,.032,'casing')
          box(x,cy,back-.034,w+.012,ht+.012,.010,'ivory')
          const panel=new THREE.Mesh(new THREE.PlaneGeometry(w,ht),researchPoster(index))
          panel.position.set(x,cy,back-.040)
          panel.rotation.y=Math.PI
          group.add(panel)
          // 展板上方一条洗墙灯，灯光与地面倒影形成层次。
          box(x,cy+ht/2+.13,back-.055,1.20,.030,.070,'steel')
          box(x,cy+ht/2+.112,back-.072,1.14,.012,.040,'glow')
        }
        // 楼梯口：楼层牌与局部洗墙光。灯与牌留在西侧原位，入口两排机械的通行宽度不变。
        wallPrint('floor',-31.4,fy+1.64,-6.9,.63,.85,1,'1F')
        linearGroup(-34,fy+h-.02,-6.45,true,1,2.8)
        // 玻璃转接廊转角短墙贴西附导视。箭头按站在牌前看墙的实际朝向落位：
        // 东侧短墙（x=-44.28，朝 -x，看牌时面朝 +x）右手是讲授教室与卫生间；
        // 西侧短墙（x=-52.90，朝 +x，看牌时面朝 -x）右手回主廊与楼梯。
        for(const [x,face,top,bottom] of [
          [-44.28,-1,'讲授教室 · 西附卫生间 →','← 主廊 · 楼梯'],
          [-52.90,1,'← 讲授教室 · 西附卫生间','主廊 · 楼梯 →'],
        ] as const) {
          box(x+face*.014,fy+1.66,-1.0,.028,.66,1.56,'steel')
          const plate=new THREE.Mesh(new THREE.PlaneGeometry(1.46,.56),wayfindingPlate(top,bottom))
          plate.position.set(x+face*.031,fy+1.66,-1.0)
          plate.rotation.y=face*Math.PI/2
          group.add(plate)
        }
        // 讲授教室与西附卫生间门外：深 0.40 米的窄长椅，贴 z=19.9 的连续实墙，
        // 距卫生间门扇最近边缘 2.2 米，门开向卫生间一侧，净空与碰撞和实物一致。
        const benchX=-69,benchZ=19.70
        box(benchX,fy+0.445,benchZ,2.0,.05,.40,'wood')
        box(benchX,fy+0.405,benchZ,1.92,.04,.34,'steel')
        for(const dx of [-0.86,0.86]) {
          box(benchX+dx,fy+0.20,benchZ,.05,.40,.34,'steel')
          box(benchX+dx,fy+0.012,benchZ,.10,.024,.40,'steel')
        }
        box(benchX,fy+0.20,benchZ+.15,1.66,.04,.03,'steel')
        const benchFootprint=rect(-70.0,19.50,-68.0,19.90)
        solids[1].push(benchFootprint)
        // 沿吊顶分格安装成组线性灯：主廊、玻璃转接廊与教室门外。
        for(const x of [-28.2,-36.6,-45.0]) linearGroup(x,fy+h-.02,-4.6,true,3,2.4)
        for(const z of [4,10]) linearGroup(-48.5,fy+h-.02,z,false,3,2.4)
        for(const x of [-53.5,-67.5,-74.5]) linearGroup(x,fy+h-.02,18.15,true,3,2.4)
      }
    }
  }
  for(const z of [CROSSING.near,CROSSING.far]) wall(3,-20,z-.10,20,z+.10)
  // A narrow service bay lies between the west washroom partition and the
  // south glass. At a normal viewing angle a real cabinet front, open shelving
  // and heating riser now sit at distinct depths behind the reflected trees.
  const serviceFace=28.875,baseY=FLOOR_ONE
  for(const cx of [-72.71,-71.56]) {
    const w=1.12,h=1.82
    box(cx,baseY+.058,serviceFace+.244,w-.10,.116,.405,'cabinetTrim')
    box(cx,baseY+.116+h/2,serviceFace+.229,w,h,.448,'cabinetTrim')
    for(const sign of [-1,1]) {
      const centre=cx+sign*.278,front=serviceFace+.468
      box(centre,baseY+1.018,front,.538,h-.048,.033,'cabinet')
      for(let row=0;row<6;row++) {
        const y=baseY+1.59+row*.030
        box(centre,y,front+.020,.303,.012,.012,'cabinetTrim')
        box(centre,y+.009,front+.025,.307,.009,.013,'cabinet')
      }
      box(cx+sign*.053,baseY+.98,front+.026,.035,.16,.025,'cabinetTrim')
      box(cx+sign*.054,baseY+1.01,front+.051,.018,.088,.030,'steel')
      box(centre,baseY+1.37,front+.025,.11,.047,.010,'cabinetTrim')
      box(centre,baseY+1.37,front+.032,.086,.029,.006,'ivory')
    }
    solids[1].push(rect(cx-w/2,serviceFace,cx+w/2,serviceFace+.488))
  }
  const rack=-69.72, rackDepth=.48
  for(const edge of [-1,1]) for(const end of [0,1])
    box(rack+edge*.74,baseY+.96,serviceFace+.048+end*rackDepth,.035,1.92,.035,'cabinetTrim')
  for(const [row,y] of [.12,.65,1.18,1.75].entries()) {
    box(rack,baseY+y,serviceFace+.288,1.54,.044,rackDepth+.035,'cabinet')
    if(row===3) continue
    for(const sign of [-1,1]) {
      const bx=rack+sign*(.33+.028*row),h=sign===1?.29:.36
      box(bx,baseY+y+.024+h/2,serviceFace+.292,.49,h,.33,'bin')
      box(bx,baseY+y+.028+h,serviceFace+.293,.50,.024,.339,'bin')
      box(bx,baseY+y+.046+h/2,serviceFace+.459,.104,.028,.009,'cabinetTrim')
    }
  }
  solids[1].push(rect(rack-.77,serviceFace,rack+.77,serviceFace+.552))
  for(const x of [-67.95,-67.74]) {
    const z=serviceFace+.105
    rod(new THREE.Vector3(x,baseY,z),new THREE.Vector3(x,4.35,z),.032,'reveal')
    for(const y of [.59,1.87,2.91]) box(x,baseY+y,z,.09,.024,.082,'steel')
  }
  for(const x of [-16,-8,0,8,16]) troffer(x,TOP-.21,-4.52,true)
  for(const x of [-12,13]) directionSign('← 西附 XF      三层连通廊      东附 DF →',x,FLOOR_THREE+2.19,-6.85,3.25)
  for(const z of [-6.62,-2.38]) box(0,FLOOR_THREE+.015,z,40,.006,.11,'inlay')
  for(const x of [-17,-9,-1,7,15]){
    box(x,TOP-.28,-4.5,.26,.15,4.77,'reveal')
    for(const [z,normal] of [[-6.895,1],[-2.105,-1]]){
      box(x,FLOOR_THREE+1.72,z+normal*.027,.24,3.44,.055,'plaster')
      box(x,FLOOR_THREE+.075,z+normal*.036,.25,.15,.07,'nosing')
    }
  }
  for(const [x,z,normal,kind] of [[-8,-6.884,1,'plants'],[-12,-2.116,-1,'waves'],[9,-6.884,1,'notice']] as const) {
    const width=kind==='notice'?2.0:1.29,height=kind==='notice'?1.10:1.05
    wallPrint(kind,x,FLOOR_THREE+1.67,z,width,height,normal)
    box(x,FLOOR_THREE+2.36,z+normal*.10,.64,.047,.18,'steel')
    box(x,FLOOR_THREE+2.33,z+normal*.13,.56,.019,.095,'glow')
  }
  // Both wings have independent physical stairs. Two parallel runs reverse
  // direction on the same 2F landing; no staircase occupies the central void.
  for(const side of [-1,1]) {
    for(const low of [1,2] as const) {
      const high=(low+1) as Storey
      const y0=floorY(low), y1=floorY(high), rise=(y1-y0)/STAIR.count
      const cx=side*(low===1?STAIR.firstX:STAIR.secondX)
      const start=low===1?STAIR.near:STAIR.far
      const sign=low===1?-1:1
      for(let i=0;i<STAIR.count;i++) {
        const z=start+sign*(i+.5)*STAIR.tread
        const top=y0+(i+1)*rise
        box(cx,(y0+top)/2,z,2*STAIR.halfWidth,top-y0,STAIR.tread,'stair')
        for(const offset of [.026,.058])
          box(cx,top+.003,z-sign*(STAIR.tread/2-offset),2*STAIR.halfWidth-.054,.006,.016,'nosing')
      }
      for(const edge of [-1,1]) {
        const x=cx+edge*STAIR.halfWidth
        for(const f of [low,high]) solids[f].push(rect(x-.05,STAIR.far,x+.05,STAIR.near))
        for(let i=0;i<=STAIR.count;i+=2) {
          const z=start+sign*i*STAIR.tread
          const top=y0+Math.min(i+1,STAIR.count)*rise
          box(x,top+.49,z,.046,.98,.046,'rail')
          box(x,top+.01,z,.096,.022,.103,'steel')
        }
        for(const h of [.52,1.02])
          rod(new THREE.Vector3(x,y0+rise+h,start),new THREE.Vector3(x,y1+h,start+sign*STAIR.count*STAIR.tread),h>1?.042:.019,h>1?'wood':'rail')
        // Guard the edge of the upper floor along the cut slab.
        for(let z=STAIR.far;z<STAIR.near;z+=.57) box(x,y1+.50,z,.035,1,.035,'rail')
        box(x,y1+1.02,(STAIR.far+STAIR.near)/2,.072,.065,STAIR.near-STAIR.far,'wood')
      }
      solids[high].push(rect(cx-STAIR.halfWidth,start-.05,cx+STAIR.halfWidth,start+.05))
      box(cx,y1+.53,start,2*STAIR.halfWidth,1.06,.10,'dado')
    }
  }
  for(const batch of batches.values()) {
    const mesh = new THREE.InstancedMesh(batch.shape,colors[batch.finish],batch.matrices.length)
    batch.matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
    mesh.castShadow = mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    group.add(mesh)
  }
  const {zones} = buildFurnishings()
  for(const zone of zones) {
    group.add(zone.group)
    solids[zone.floor as Storey].push(...zone.solids)
  }
  // 长椅按现有家具碰撞逻辑处理：行走碰撞已登记，射击判定也按家具高度计算。
  zones.find(zone=>zone.room==='dfWC')?.solids.push(rect(68.0,19.50,70.0,19.90))
  zones.find(zone=>zone.room==='xfWC')?.solids.push(rect(-70.0,19.50,-68.0,19.90))
  type Lamp = {x:number;z:number;feet:number;y:number;power:number;aimX:number;aimZ:number;aimY:number;score:number;teaching:boolean}
  const fixtures:Lamp[] = []
  function fixture(x:number,z:number,feet:number,height:number,power:number,aimX=x,aimZ=z,aimY=feet,teaching=false) {
    fixtures.push({x,z,feet,y:height,power,aimX,aimZ,aimY,score:0,teaching})
  }
  for(const z of zones) {
    const b=z.bounds, f=z.floor as Storey
    const cx=(b.minX+b.maxX)/2,cz=(b.minZ+b.maxZ)/2,y=floorY(f),ceiling=y+layerHeight(f)-.18
    if(z.room==='dfWC'||z.room==='xfWC'){
      const basinX=z.room==='dfWC'?71.73:-62.82
      fixture(cx-2,cz-.7,y,ceiling,26)
      fixture(cx+2,cz+.1,y,ceiling,26)
      fixture(basinX,26.7,y,ceiling,17,basinX,28.3,y+1.30)
    } else if(z.room==='lecture' || z.room==='studio') {
      // Six diffuse fixtures are located on the actual six lenses in these
      // rooms. The baked floor transmission uses this same arrangement.
      for(const x of [-56.4,-51.4,-46.5]) for(const z of [22.75,27.79]) fixture(x,z,y,ceiling,21,x,z,y,true)
    } else {
      for(const dx of [-4.2,4.2])
        fixture(cx+dx,cz,y,ceiling,46)
    }
  }
  for(const f of storeys) {
    for(const side of [-1,1]) {
      const y=floorY(f), ceiling=y+layerHeight(f)-.15
      fixture(side*36,-5,y,ceiling,33)
      fixture(side*34.8,-13.8,y,ceiling,28,side*34,-15.2,y+1.2)
      fixture(side*49,10,y,ceiling,27)
      for(const x of [49,61,73]) fixture(side*x,18.1,y,ceiling,28,side*x,18.05,y+.40)
      if(f===1&&side>0) {
        // 东附一楼新增灯具：入口嵌灯、展板洗墙、楼梯口洗墙与三段通道的成组线性灯。
        fixture(19.55,-5,y,y+2.80,24,19.55,-5,y)
        fixture(28.8,-3.5,y,ceiling,22,28.8,-2.12,y+1.5)
        fixture(34,-6.25,y,ceiling,20,34,-6.92,y+1.5)
        for(const x of [28.2,36.6,45.0]) fixture(x,-4.6,y,ceiling,20)
        for(const z of [4,10]) fixture(48.5,z,y,ceiling,20)
        for(const x of [53.5,67.5,74.5]) fixture(x,18.15,y,ceiling,20)
      }
      if(f===1&&side<0) {
        // 西附一楼沿用同一套灯具：入口嵌灯、展板洗墙、楼梯口洗墙与三段通道的成组线性灯。
        fixture(-19.55,-5,y,y+2.80,24,-19.55,-5,y)
        fixture(-28.8,-3.5,y,ceiling,22,-28.8,-2.12,y+1.5)
        fixture(-34,-6.25,y,ceiling,20,-34,-6.92,y+1.5)
        for(const x of [-28.2,-36.6,-45.0]) fixture(x,-4.6,y,ceiling,20)
        for(const z of [4,10]) fixture(-48.5,z,y,ceiling,20)
        for(const x of [-53.5,-67.5,-74.5]) fixture(x,18.15,y,ceiling,20)
      }
    }
  }
  for(const x of [-16,-8,0,8,16]) fixture(x,-4.5,FLOOR_THREE,TOP-.32,25,x,-4.5,FLOOR_THREE+.9)
  // Fragment shaders pay for every visible light even when its intensity is
  // zero. A stable light count avoids recompiling on doorways and stairs.
  const pool=Array.from({length:6},()=>{
    const light=new THREE.SpotLight(0xfff1db,0,15,1.35,.84,2)
    group.add(light,light.target)
    return light
  })
  const lastLightPosition=new THREE.Vector3(Infinity,Infinity,Infinity)
  function illuminate(position:THREE.Vector3,walking:boolean) {
    if(!walking) {
      for(const light of pool) light.intensity=0
      lastLightPosition.set(Infinity,Infinity,Infinity)
      return
    }
    if(position.distanceToSquared(lastLightPosition)<.0225) return
    lastLightPosition.copy(position)
    const feet=position.y-EYE_HEIGHT
    // While the room or its window is near, retain its six real ceiling lights
    // at stable power. Fade back into the shared pool through the corridor and
    // the court; the spotlight nearest the player's eye need not be brightest.
    const dx=Math.max(-59.7-position.x,position.x+41.4,0)
    const dz=Math.max(20.1-position.z,position.z-32.7,0)
    const roomWeight=1-THREE.MathUtils.smoothstep(Math.hypot(dx,dz),.55,6.5)
    const teachingFeet=Math.abs(feet-FLOOR_ONE)<Math.abs(feet-FLOOR_TWO)?FLOOR_ONE:FLOOR_TWO
    const blend=roomWeight*(1-THREE.MathUtils.smoothstep(Math.abs(feet-teachingFeet),1.04,2.1))
    for(const fixture of fixtures) {
      const distance=Math.hypot(position.x-fixture.x,position.z-fixture.z)
      const influence=(1-THREE.MathUtils.smoothstep(distance,4,19))*
        (1-THREE.MathUtils.smoothstep(Math.abs(feet-fixture.feet),.55,3.65))
      const sameRoom=fixture.teaching && fixture.feet===teachingFeet
      fixture.score=fixture.power*(influence*(1-blend)+(sameRoom?blend:0))
    }
    fixtures.sort((a,b)=>b.score-a.score)
    for(let i=0;i<pool.length;i++){
      const light=pool[i], s=fixtures[i]
      light.position.set(s.x,s.y,s.z)
      light.target.position.set(s.aimX,s.aimY,s.aimZ)
      // Keep the full cone below the ceiling, including lights aimed at a board.
      const tilt=Math.atan2(Math.hypot(s.aimX-s.x,s.aimZ-s.z),s.y-s.aimY)
      light.angle=Math.min(1.22,Math.PI/2-tilt-.09)
      light.intensity=s.score
    }
  }
  function advanceLeaf(door: typeof leaves[number], angle: number) {
    const {x,z} = door.spec
    const hinge = x-DOOR_WIDTH/2
    door.leaf.rotation.y = -angle
    door.angle = angle
    for(let i=0;i<door.cells.length;i++) {
      const a = door.width*i/door.cells.length, b = door.width*(i+1)/door.cells.length
      const az=z+a*Math.sin(angle), bz=z+b*Math.sin(angle)
      Object.assign(door.cells[i],rect(hinge+a*Math.cos(angle)-.035,Math.min(az,bz)-.035,
        hinge+b*Math.cos(angle)+.035,Math.max(az,bz)+.035))
    }
  }
  leaves.forEach(door=>advanceLeaf(door,0))
  function selected(position: THREE.Vector3,direction: THREE.Vector3) {
    const floor=storeyAt(position.y-EYE_HEIGHT)
    let nearest, best=Infinity
    for(const d of leaves) {
      if(d.spec.floor!==floor) continue
      const dx=d.spec.x-position.x, dz=d.spec.z-position.z, dist=Math.hypot(dx,dz)
      if(dist>2.25 || dist>=best || (dist>.06 && (dx*direction.x+dz*direction.z)/dist<.48)) continue
      nearest=d
      best=dist
    }
    return nearest
  }
  function interact(position: THREE.Vector3,direction: THREE.Vector3) {
    const door=selected(position,direction)
    if(door) door.open=!door.open
  }
  function interaction(position: THREE.Vector3,direction: THREE.Vector3) {
    const door=selected(position,direction)
    return door ? 'E  '+(door.open?'关门':'开门')+' · '+door.spec.label : null
  }
  function update(dt:number,position:THREE.Vector3,walking:boolean) {
    const feet=position.y-EYE_HEIGHT, floor=storeyAt(feet), inside=inSample(position.x,position.z)
    let movingDoor=false
    for(const door of leaves) {
      const target=door.open ? Math.PI/2 : 0
      const delta=THREE.MathUtils.clamp(target-door.angle,-dt*3.9,dt*3.9)
      if(!delta) continue
      const old=door.angle
      advanceLeaf(door,old+delta)
      if(walking && inside && door.spec.floor===floor && door.cells.some(b=>
        Math.hypot(Math.max(b.minX-position.x,0,position.x-b.maxX),Math.max(b.minZ-position.z,0,position.z-b.maxZ))<WALKER_RADIUS+.008)) {
        advanceLeaf(door,old)
        // Pause a closing door against the body and reopen, instead of trapping the walker.
        if(delta<0) door.open=true
      }
      movingDoor ||= door.angle!==old
    }
    const room = roomAt(position.x,feet,position.z)
    const ownDoor=leaves.find(d=>d.spec.id===room)
    const corridorInSight=room==='xfCorridor' || room==='dfCorridor' || (ownDoor && ownDoor.angle>.3 &&
      Math.hypot(position.x-ownDoor.spec.x,position.z-ownDoor.spec.z)<8)
    for(const zone of zones) {
      const b=zone.bounds
      const range=Math.hypot(Math.max(b.minX-position.x,0,position.x-b.maxX),Math.max(b.minZ-position.z,0,position.z-b.maxZ))
      // While walking the corridor, only opened doors or nearby vision panels
      // can reveal detailed furniture. From outdoors the facade windows govern visibility.
      const door=leaves.find(d=>d.spec.id===zone.room)
      const nearPanel=door && zone.room!=='xfWC' && zone.room!=='dfWC' &&
        Math.hypot(door.spec.x-position.x,door.spec.z-position.z)<3.5
      const throughHall=corridorInSight && (door?.angle || nearPanel)
      zone.group.visible=inside ? zone.floor===floor && (room===zone.room || Boolean(throughHall) && range<24)
        : Math.abs(position.y-floorY(zone.floor as Storey))<12 && range<42
    }
    illuminate(position,walking)
    return movingDoor
  }
  function state(position:THREE.Vector3) {
    const feet=position.y-EYE_HEIGHT
    const room=roomAt(position.x,feet,position.z)
    return {floor:room==='outside' ? null : storeyAt(feet), room,
      doors:Object.fromEntries(leaves.map(d=>[d.spec.id,d.open])) as Record<DoorId,boolean>,
      visibleZones:zones.filter(z=>z.group.visible).map(z=>z.room)}
  }
  const roomAtPosition=(p:THREE.Vector3)=>roomAt(p.x,p.y-EYE_HEIGHT,p.z)
  function location(position:THREE.Vector3,room=roomAtPosition(position)) {
    return room==='outside' ? '室外' : ['一层','二层','三层'][storeyAt(position.y-EYE_HEIGHT)-1]+' · '+names[room]
  }
  // 两翼一楼走廊地坪的局部平面反射。每翼只在主相机看得见本翼地坪时更新，
  // 且一帧至多一次反射场景绘制；两翼门控盒不相交，因此同时最多一翼在画。
  const reflectionList = Object.values(reflections)
  function updateReflection(renderer:THREE.WebGLRenderer, scene:THREE.Scene, camera:THREE.PerspectiveCamera,
    hide:readonly THREE.Object3D[]) {
    for(const id of ['df','xf'] as const) {
      const mesh=polishedMeshes[id]
      if(mesh) reflections[id].update(renderer, scene, camera, mesh, hide)
    }
    publishCorridorReflectionStats()
  }
  function prepareReflection(scene:THREE.Scene, hide:readonly THREE.Object3D[], statics:readonly THREE.Object3D[]) {
    for(const id of ['df','xf'] as const) {
      const mesh=polishedMeshes[id]
      if(mesh) reflections[id].prepare(scene, hide, mesh, statics)
    }
  }
  return {group,groundHeight,furnitureZones:zones,solidsAt:(feet:number)=>solids[storeyAt(feet)],state,location,roomAtPosition,update,interact,interaction,updateReflection,
    prepareReflection, reflectionStats: corridorReflectionStats,
    reflectionTarget:reflectionList[0]?.target, reflectionTargets:reflectionList.map(rig=>rig.target)}
}
