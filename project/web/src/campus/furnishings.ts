import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Footprint } from '../movement.ts'
import { roomGraphics, roomPicture, washroomMirror } from './room-surfaces.ts'
import { brushedMetal, roomDaylight, veneeredWood } from './classroom-surfaces.ts'
import { printedStudyNotes, teachingJoinery } from './teaching-joinery.ts'
import { makeSampleFurnitureFinishes } from './sample-interior-surfaces.ts'
import { floorY, FLOOR_ONE, FLOOR_TWO, FLOOR_THREE, type DoorId, type Storey } from './interior-layout.ts'

// Draw many desks, chairs and fittings in batches local to a single room. A room
// can therefore be hidden independently, without rebuilding materials or geometry.
export type FurnitureZone = {
  room: DoorId
  floor: Storey
  bounds: Footprint
  group: THREE.Group
  solids: Footprint[]
}

const matte = (color: number, roughness = 0.73, metalness = 0) =>
  new THREE.MeshStandardMaterial({color, roughness, metalness})
const materials = {
  oak: veneeredWood(0xffe7c9),
  plywood: veneeredWood(0xf0d8ad),
  frame: brushedMetal(0x424b4a, .49, .31),
  alloy: brushedMetal(0xa2aaa6, .36, .59),
  edge: veneeredWood(0xbd9474),
  seat: matte(0x62776d, 0.64),
  fabric: matte(0x6b7778, 0.91),
  drape: new THREE.MeshStandardMaterial({color:0x74837b, roughness:.94, side:THREE.DoubleSide}),
  bag: matte(0x997759,.94),
  coat: matte(0x40545b,.96),
  ochre: matte(0xa8784c, 0.49),
  notebook: matte(0x385c60),
  canvas: matte(0xcdc5ae, .86),
  graphite: matte(0x303a3b, .45),
  sage: matte(0x648784, .42),
  soap: matte(0xaad1b6, .34),
  chalkboard: matte(0x304e45, 0.92),
  chalk: matte(0xd8d9c5),
  paper: matte(0xe7e1ce),
  studyNotes: printedStudyNotes(),
  porcelain: matte(0xe7e8df, 0.25),
  stall: matte(0xadbfba, 0.48),
  joinery: matte(0xaba799, 0.65),
  glass: matte(0x97aaa8, 0.20, 0.32),
  quartz: matte(0xc9c7b8,.43),
  enamel: matte(0xd2d4c8,.47),
  light: new THREE.MeshStandardMaterial({color: 0xfff2d8, emissive: 0xffe6be, emissiveIntensity: 0.72}),
}
type Finish = keyof typeof materials

// Roller cloth is fixed behind the sash. The sky probe lights its outer face
// and a smaller transmitted component keeps the inward face readable.
materials.canvas.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 clothMetres;\n'+shader.vertexShader.replace('#include <project_vertex>',
    'clothMetres=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xy;\n#include <project_vertex>')
  shader.fragmentShader='varying vec2 clothMetres;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    float tension=sin(clothMetres.x*13.2+.31*sin(clothMetres.y*3.1));
    vec2 thread=clothMetres*vec2(2450.,3430.);
    vec2 weave=cos(thread)*(1.-smoothstep(vec2(.3),vec2(3.),fwidth(thread)));
    diffuseColor.rgb*=.97+.065*tension+.042*(weave.x+weave.y);
  `).replace('#include <aomap_fragment>',`
    #include <aomap_fragment>
    #ifdef USE_LIGHT_PROBES
      vec3 skyIrradiance=getLightProbeIrradiance(lightProbe,normalize(mat3(viewMatrix)*vec3(0.,.5,.86)));
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*skyIrradiance*.13*(1.+.10*tension);
    #endif
  `)
}
materials.coat.side=THREE.DoubleSide
for(const mat of Object.values(materials)) roomDaylight(mat)

function lathe(profile: number[][]) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28)
}
// An unattended lightweight jacket folds over one backrest. The two hems,
// collar rise and vertically tapering folds follow the back's actual width.
function drapedJacket() {
  const vertices:number[]=[],indices:number[]=[]
  const columns=24,rows=30
  for(let row=0;row<=rows;row++) for(let col=0;col<=columns;col++) {
    const u=col/columns*2-1,v=row/rows
    const shoulder=Math.sqrt(Math.max(0,1-u*u))
    const fold=Math.sin(u*16+.58*Math.sin(v*6))+.42*Math.sin(u*32-v*4)
    let y:number,z:number
    if(v<.29) {
      const t=v/.29
      y=.553+.286*t+.017*Math.cos(u*5)*(1-t)
      z=.158+.033*t+.009*fold*(1-t)
    } else if(v<.39) {
      const a=(v-.29)/.10*Math.PI
      y=.839+.031*Math.sin(a)+.016*shoulder
      z=.214-.027*Math.cos(a)
    } else {
      const t=(v-.39)/.61
      y=.839-.463*t+.018*Math.cos(u*7+1)*t
      z=.242+.038*t+.013*fold*Math.sqrt(t)
    }
    vertices.push(u*(.215+.031*v),y-.050*Math.abs(u)**3,z-.025*u*u)
    if(col && row) {
      const i=row*(columns+1)+col
      indices.push(i-columns-2,i-1,i,i-columns-2,i,i-columns-1)
    }
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  g.setIndex(indices);g.computeVertexNormals()
  return g
}
const shapes = {
  ...teachingJoinery,
  jacket:drapedJacket(),
  box: new THREE.BoxGeometry(),
  round: new RoundedBoxGeometry(1, 1, 1, 1, 0.045),
  tube: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  faucet: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,0,0),new THREE.Vector3(0,.13,0),new THREE.Vector3(0,.196,.012),
    new THREE.Vector3(0,.209,.067),new THREE.Vector3(0,.211,.129),new THREE.Vector3(0,.186,.16),
  ]),20,.014,10,false),
  basin: lathe([[0.12, 0], [0.36, 0.18], [0.49, 0.74], [0.5, 0.95], [0.49, 1],
    [0.447, 1], [0.433, 0.94], [0.39, 0.68], [0.29, 0.37], [0.12, 0.26], [0, 0.26]]),
  seatRing: lathe([[0.40, 0], [0.49, 0], [0.5, 0.7], [0.49, 1], [0.37, 1],
    [0.355, 0.55], [0.37, 0], [0.40, 0]]),
}
type Shape = keyof typeof shapes

const contactPlane = new THREE.PlaneGeometry().rotateX(-Math.PI / 2)
function contactMaterial() {
  const n = 64, pixels = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = Math.max(0, 1 - ((x + .5) / n * 2 - 1) ** 2)
    const b = Math.max(0, 1 - ((y + .5) / n * 2 - 1) ** 2)
    pixels.set([255,255,255,Math.round(255 * a * a * b * b)], (y*n+x)*4)
  }
  const map = new THREE.DataTexture(pixels, n, n)
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return new THREE.MeshBasicMaterial({map, color: 0x392f26, transparent: true, opacity: 0.26, depthWrite: false})
}
const contacts = contactMaterial()

type WorkshopZone = Pick<FurnitureZone,'group'|'solids'> & {room:DoorId|'teachingSample'}
function assembler(zone: WorkshopZone, finishes = materials) {
  const batches = new Map<string, { shape: Shape; finish: Finish; matrices: THREE.Matrix4[] }>()
  const part = new THREE.Object3D()
  function put(shape: Shape, finish: Finish, x: number, y: number, z: number,
    w: number, h: number, d: number, yaw = 0, tilt = 0) {
    part.position.set(x, y, z)
    part.rotation.set(tilt, yaw, 0, 'YXZ')
    part.scale.set(w, h, d)
    part.updateMatrix()
    const key = shape + '/' + finish
    let batch = batches.get(key)
    if (!batch) {
      batch = { shape, finish, matrices: [] }
      batches.set(key, batch)
    }
    batch.matrices.push(part.matrix.clone())
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, mat: Finish,
    yaw = 0, shape: Shape = 'box', tilt = 0) {
    put(shape, mat, x, y, z, w, h, d, yaw, tilt)
  }
  function solid(x: number, z: number, w: number, d: number, yaw = 0) {
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw))
    const dx = (w * c + d * s) / 2, dz = (w * s + d * c) / 2
    zone.solids.push({minX: x - dx, maxX: x + dx, minZ: z - dz, maxZ: z + dz})
  }
  function finish() {
    for (const [key, {shape, finish: mat, matrices}] of batches) {
      const mesh = new THREE.InstancedMesh(shapes[shape], finishes[mat], matrices.length)
      mesh.name = zone.room + ' · ' + key
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
      mesh.receiveShadow = true
      mesh.castShadow = zone.room === 'teachingSample'
      zone.group.add(mesh)
    }
    // Soft contact beneath each furniture footprint. One transparent floor
    // batch stays local to this room, including the small desk/chair feet.
    if(zone.room==='lecture' || zone.room==='studio') return
    const shadows = new THREE.InstancedMesh(contactPlane, contacts, zone.solids.length)
    zone.solids.forEach((rect, i) => {
      part.position.set((rect.minX + rect.maxX)/2, 0.009, (rect.minZ + rect.maxZ)/2)
      part.rotation.set(0,0,0)
      part.scale.set(rect.maxX - rect.minX + 0.49, 1, rect.maxZ - rect.minZ + 0.48)
      part.updateMatrix()
      shadows.setMatrixAt(i,part.matrix)
    })
    shadows.computeBoundingSphere()
    zone.group.add(shadows)
  }
  return {zone, box, solid, put, finish}
}
type Workshop = Pick<ReturnType<typeof assembler>, 'box' | 'solid' | 'put'>

// Give each furniture module its own origin and forward direction. Its colliders
// go through the same transform as its meshes.
function frame(parent: Workshop, x: number, z: number, yaw: number): Workshop {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const wx = (dx: number, dz: number) => x + c * dx + s * dz
  const wz = (dx: number, dz: number) => z - s * dx + c * dz
  return {
    box(dx, y, dz, w, h, d, mat, turn = 0, shape = 'box', tilt = 0) {
      parent.box(wx(dx, dz), y, wz(dx, dz), w, h, d, mat, yaw + turn, shape, tilt)
    },
    solid(dx, dz, w, d, turn = 0) {
      parent.solid(wx(dx, dz), wz(dx, dz), w, d, yaw + turn)
    },
    put(shape, mat, dx, y, dz, w, h, d, turn = 0, tilt = 0) {
      parent.put(shape, mat, wx(dx, dz), y, wz(dx, dz), w, h, d, yaw + turn, tilt)
    },
  }
}

// The back of a chair is local +Z. Keep the actual feet, book shelf, edge
// lipping and bent tubular underframe visible from a standing person's view.
function chair(room: Workshop, x: number, z: number, yaw: number, upholstered=false, coat=false) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  function part(dx: number, y: number, dz: number, w: number, h: number, d: number,
    mat: Finish, shape: Shape = 'round', tilt = 0) {
    room.box(x + dx * c + dz * s, y, z - dx * s + dz * c, w, h, d, mat, yaw, shape, tilt)
  }
  part(0,0,0,1,1,1,'frame','chairFrame')
  for(const side of [-1,1]) for(const end of [-1,1]) {
    part(side*.194,.015,end*.179,.034,.030,.037,'graphite','tube')
  }
  if(upholstered) part(0,.452,0,.432,.068,.405,'fabric')
  else {
    part(0,.441,0,1,1,1,'plywood','shellSeat')
    // Flush rivet heads pass through the veneer into the backrest uprights.
    for(const side of [-1,1]) for(const y of [.659,.753]) {
      part(side*.157,y,.220+(y-.66)*.119,.013,.004,.013,'alloy','tube',Math.PI/2)
    }
  }
  part(0, 0.72, 0.201, 0.421, upholstered ? 0.211 : 0.235, upholstered?.035:.015, upholstered ? 'fabric' : 'plywood', upholstered ? 'round' : 'backrest', 0.095)
  if(coat) {
    room.put('jacket','coat',x,0,z,1,1,1,yaw)
    part(.182,.602,.198,.081,.36,.062,'coat','round',-.061)
  }
  room.solid(x, z, 0.43, 0.41, yaw)
}

function desk(room: Workshop, x: number, z: number, coat=false) {
  room.box(x, 0.733, z, 1.35, 0.035, 0.565, 'edge', 0, 'round')
  room.box(x, 0.750, z, 1.344, 0.010, 0.558, 'oak', 0, 'round')
  for (const side of [-1, 1]) {
    const leg=x+side*.59
    room.box(leg,.38,z-.018,.052,.666,.075,'frame',0,'box',-.043)
    room.box(leg,.033,z,.066,.042,.473,'frame',0,'round')
    for(const end of [-1,1]){
      room.box(leg,.015,z+end*.219,.078,.030,.065,'graphite',0,'round')
      room.box(leg,.030,z+end*.238,.062,.035,.008,'graphite')
    }
    room.box(leg,.695,z,.068,.041,.45,'frame')
    room.box(leg-side*.036,.525,z-.011,.024,.235,.267,'joinery')
  }
  // Bent steel apron, with a rolled hem and a wire book basket behind it.
  room.box(x,.562,z-.177,1.158,.257,.022,'joinery')
  room.box(x,.438,z-.176,1.16,.013,.032,'alloy')
  for(const side of [-1,1]) room.box(x+side*.535,.625,z-.191,.017,.017,.009,'alloy',0,'box')
  for(const depth of [-.136,.094]) room.box(x,.463,z+depth,1.125,.014,.014,'frame')
  for(let i=0;i<10;i++) room.box(x-.51+.113*i,.47,z-.021,.013,.010,.235,'frame')
  room.solid(x, z, 1.35, 0.565)
  for (const side of [-1, 1]) {
    const placement=Math.sin(x*3.14+z*1.71+side*2.13)
    chair(room,x+side*.32+.024*placement,z+.54+.069*placement,.095*placement,false,coat && side===1)
  }
}

export type DeskStyle = 'plain' | 'openBook' | 'satchel' | 'notes' | 'jacket' | 'flask'
type Placement = {x:number; z:number; yaw?:number}
export type TeachingFurniturePlan = {
  desks: (Placement & { style?:DeskStyle })[]
  lectern?: Placement
  board?: Placement
  shelves?: Placement[]
  windows?: (Placement & {width:number; height:number; variant?:number})[]
}

function studyObjects(f:Workshop,style:DeskStyle) {
  const top=.755
  if(style==='openBook' || style==='satchel') {
    const book=frame(f,style==='openBook'?.139:-.35,.018,-.16)
    book.box(0,top+.003,0,.345,.006,.241,'notebook',0,'round')
    for(const hand of [-1,1]) {
      book.box(hand*.082,top+.008,0,.164,.008,.231,'paper')
    }
    book.put('pages','studyNotes',0,top+.012,0,1,1,1)
    book.box(.207,top+.005,.035,.010,.010,.144,'graphite',.14,'round')
    book.box(.215,top+.006,.092,.012,.011,.033,'alloy',.14,'round')
    book.box(-.110,top+.012,.126,.018,.002,.033,'ochre',-.11)
  } else if(style==='notes' || style==='flask') {
    const books=frame(f,-.30,.027,.16)
    books.box(0,top+.005,0,.185,.01,.25,'ochre',0,'round')
    books.box(0,top+.017,0,.179,.014,.244,'paper')
    books.box(-.005,top+.027,.003,.181,.006,.242,'notebook',-.038)
    books.box(-.085,top+.030,0,.013,.006,.249,'fabric')
  }
  if(style==='satchel') {
    const pack=frame(f,.305,-.021,.37)
    pack.put('satchel','bag',0,top,0,1,1,1)
    pack.put('satchelHandle','fabric',0,top,0,1,1,1)
    pack.put('satchelPiping','graphite',0,top,0,1,1,1)
    pack.box(0,top+.108,.089,.206,.135,.045,'bag',0,'round',-.04)
    pack.box(-.001,top+.171,.112,.181,.009,.005,'fabric')
    pack.box(.052,top+.163,.117,.008,.019,.005,'alloy')
    pack.box(-.040,top+.104,.114,.049,.019,.005,'canvas')
  }
  if(style==='flask'){
    const x=.308,z=-.08
    f.put('tube','sage',x,top+.102,z,.081,.196,.081)
    f.put('tube','alloy',x,top+.204,z,.075,.016,.075)
    f.put('tube','graphite',x,top+.22,z,.078,.020,.078)
    f.put('tube','graphite',x,top+.004,z,.077,.008,.077)
  }
}

function gatheredCurtains(f:Workshop,width:number,head:number,variant:number) {
  const rodLength=width+.27
  const widths=[[.27,.11],[.12,.39],[.19,.17],[.33,.14]]
  const arrangement=widths[((Math.floor(variant)%4)+4)%4]
  f.box(0,head+.030,.207,rodLength,.040,.041,'alloy',0,'round')
  for(const side of [-1,1]){
    const railEnd=side*(rodLength/2-.025)
    f.box(railEnd,head+.029,.112,.039,.041,.212,'alloy')
    f.box(railEnd,head+.023,.013,.087,.12,.025,'joinery')
    f.box(railEnd,head+.03,.208,.043,.057,.055,'graphite',0,'round')
    const origin=side*(width/2+.037), openness=arrangement[side<0?0:1]
    const spread=width*openness, length=Math.max(.52,head-.80+.083*Math.sin(variant*.96+side*1.28))
    const wide=openness>.22
    const shape=side<0?(wide?'curtainWideLeft':'curtainLeft'):(wide?'curtainWideRight':'curtainRight')
    f.put(shape,'drape',origin,head-.028,.181,spread,length,1)
    const carriers=wide?6:5
    for(let i=0;i<carriers;i++){
      f.box(origin-side*spread*i/(carriers-1),head+.006,.209,.014,.065,.012,'joinery')
    }
  }
}

function studyShelf(f:Workshop) {
  f.box(0,.042,0,1.42,.084,.352,'frame')
  f.box(0,.949,-.169,1.51,1.72,.030,'joinery')
  for(const side of [-1,1]) f.box(side*.752,.958,0,.034,1.75,.394,'oak')
  for(const y of [.103,.738,1.080,1.431,1.821]) f.box(0,y,0,1.51,.031,.394,'oak')
  for(const side of [-1,1]){
    f.box(side*.367,.423,.193,.723,.578,.038,'oak')
    f.box(side*.083,.563,.220,.013,.098,.024,'alloy',0,'round')
  }
  const finishes:Finish[]=['notebook','ochre','sage','canvas','fabric','graphite']
  for(const [shelfIndex,y] of [.754,1.096,1.447].entries()){
    let x=shelfIndex===1?-.248:-.681
    const count=[11,7,9][shelfIndex]
    for(let i=0;i<count;i++){
      const h=.214+.057*(1+Math.sin(9*i+5*shelfIndex))*.5
      const w=.033+.027*((i*7+3*shelfIndex)%9)/9
      const front=.124+.024*Math.sin(i*9+shelfIndex)
      f.box(x+w/2,y+h/2,front-.092,w,h,.180,'paper')
      const mat=finishes[(i+3*shelfIndex)%finishes.length]
      for(const side of [-1,1]) f.box(x+w/2+side*(w/2-.001),y+h/2,front-.092,.003,h+.004,.184,mat)
      f.box(x+w/2,y+h/2,front,w,.002+h,.007,mat)
      f.box(x+w/2,y+h*.22,front+.004,w*.82,.020,.003,'paper')
      x+=w+.003
    }
    f.box(x+.012,y+.062,.010,.013,.124,.17,'alloy')
    f.box(x+.045,y+.004,.010,.080,.008,.17,'alloy')
  }
  f.solid(0,0,1.54,.395)
}

function lectern(room: Workshop, x: number, z: number, monitor = false) {
  const f = frame(room, x, z, 0)
  f.box(0, 0.035, 0, 1.58, 0.07, 0.60, 'frame')
  for (const side of [-1, 1]) {
    f.box(side * 0.77, 0.48, 0, 0.042, 0.89, 0.59, 'oak')
  }
  f.box(0, 0.49, 0.251, 1.53, 0.84, 0.049, 'oak')
  f.box(0, 0.91, 0, 1.68, 0.053, 0.69, 'edge', 0, 'round')
  f.box(0, 0.943, 0, 1.68, 0.023, 0.69, 'oak', 0, 'round')
  f.box(0,.460,.283,1.42,.694,.019,'edge')
  for(const side of [-1,1]){
    const panel=side*.352
    f.box(panel,.463,.300,.686,.661,.016,'oak')
    f.box(panel-side*.235,.665,.317,.099,.016,.023,'alloy',0,'round')
  }
  for (let i = 0; i < 5; i++) f.box(-0.45, 0.24 + i * 0.033, 0.311, 0.32, 0.011, 0.008, 'frame')
  if (monitor) {
    f.box(0.36, 0.966, -0.08, 0.30, 0.018, 0.17, 'frame', 0, 'round')
    f.box(0.36, 1.08, -0.08, 0.047, 0.22, 0.045, 'frame')
    f.box(0.36, 1.30, -0.08, 0.51, 0.31, 0.035, 'frame', 0, 'round', 0.06)
  } else {
    f.box(-0.24, 0.966, 0, 0.26, 0.017, 0.22, 'paper', -0.14)
  }
  f.solid(0, 0, 1.68, 0.69)
}

function addBoard(group:THREE.Group, room:Workshop, placement:Placement, upper:boolean) {
  const width = 6.15, height = 1.28
  const {x,z,yaw=0}=placement
  const f=frame(room,x,z,yaw)
  f.box(0,1.64,.065,width+.13,height+.12,.095,'alloy')
  f.box(0,1.64,.116,width,height,.026,'chalkboard')
  const board = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    roomGraphics().boards[Number(upper)])
  board.position.set(x+Math.sin(yaw)*.132,1.64,z+Math.cos(yaw)*.132)
  board.rotation.y=yaw
  board.receiveShadow=true
  group.add(board)
  for(const panel of [-1.053,.887]){
    f.box(panel,1.64,.133,.017,height,.018,'frame')
    f.box(panel+.008,1.64,.143,.007,height-.02,.008,'alloy')
  }
  for(const side of [-1,1]){
    f.box(0,1.64+side*(height/2+.017),.131,width+.056,.032,.029,'frame')
    f.box(side*(width/2+.014),1.64,.135,.024,height+.027,.031,'alloy')
  }
  f.box(0,.918,.173,width+.2,.045,.207,'alloy')
  f.box(0,.949,.266,width+.21,.028,.019,'alloy',0,'round')
  f.box(-1.41,.953,.190,.142,.025,.079,'fabric',0,'round')
  f.box(-1.41,.982,.190,.145,.034,.074,'edge',0,'round')
  for(const [i,dx] of [-.83,-.74,1.65].entries())
    f.box(dx,.948,.19+i*.008,.068-i*.011,.014,.014,'chalk',.15*i,'round')
}

function ceilingLight(room: Workshop, x: number, z: number, ceiling: number, width = 1.44) {
  room.box(x,ceiling-.033,z,width,.065,.204,'enamel',0,'round')
  for(const side of [-1,1]) {
    room.box(x,ceiling-.077,z+side*.053,width-.088,.040,.047,'light',0,'round')
    room.box(x+side*(width/2-.04),ceiling-.078,z,.057,.041,.162,'porcelain',0,'round')
    room.box(x,ceiling-.059,z+side*.099,width-.04,.025,.014,'alloy')
  }
}

let sampleFinishes:typeof materials | undefined

/** All placements are room-local metres, floor Y=0. A seated reader looks
 * toward -Z. The board, shelves and window fabric face +Z into the room. */
export function buildTeachingFurniture(plan:TeachingFurniturePlan):THREE.Group {
  const group=new THREE.Group()
  group.name='教学样板 · 家具陈设'
  sampleFinishes ??= {...materials,...makeSampleFurnitureFinishes()}
  const zone:WorkshopZone={room:'teachingSample',group,solids:[]}
  const room=assembler(zone,sampleFinishes)
  for (const {x,z,yaw=0,style='plain'} of plan.desks){
    const f=frame(room,x,z,yaw)
    desk(f,0,0,style==='jacket')
    studyObjects(f,style)
  }
  if(plan.board) addBoard(group,room,plan.board,false)
  if(plan.lectern){
    const {x,z,yaw=0}=plan.lectern
    const f=frame(room,x,z,yaw)
    lectern(f,0,0,true)
    f.box(-.192,.965,.033,.312,.019,.141,'graphite',0,'round')
    for(let row=0;row<4;row++) for(let col=0;col<11;col++) {
      f.box(-.316+.025*col,.979,-.009+.024*row,.020,.008,.017,'frame')
    }
    f.box(.021,.974,.058,.046,.034,.078,'graphite',0,'round')
    const panel=new THREE.Group()
    panel.position.set(x,0,z)
    panel.rotation.y=yaw
    roomPicture(panel,roomGraphics().display,[.36,1.298,-.101],[.474,.265],Math.PI)
    group.add(panel)
  }
  for(const {x,z,yaw=0,width,height,variant=0} of plan.windows??[]){
    gatheredCurtains(frame(room,x,z,yaw),width,height,variant)
  }
  for(const {x,z,yaw=0} of plan.shelves??[]) studyShelf(frame(room,x,z,yaw))
  room.finish()
  // The caller can use the same transformed desk/seat footprints as the room.
  group.userData.furnitureFootprints=zone.solids
  return group
}
const lowerCeiling = FLOOR_TWO - FLOOR_ONE - 0.194
const upperCeiling = FLOOR_THREE - FLOOR_TWO - 0.22

function lecture(room: ReturnType<typeof assembler>, upper: boolean) {
  const centreZ = -5.27
  const group = room.zone.group
  const graphics = roomGraphics()
  const teaching = frame(room, -13.20, centreZ, Math.PI / 2)
  const arrangements:Record<number,DeskStyle>=upper
    ? {0:'flask',2:'notes',4:'openBook',9:'notes',11:'satchel',13:'openBook'}
    : {1:'notes',5:'openBook',7:'flask',10:'notes',11:'satchel',14:'openBook'}
  let deskNumber = 0
  for (const row of [-3.6, -1.7, 0.2, 2.1, 4.0]) {
    for (const column of [-2.95, 0, 2.95]) {
      desk(teaching, column, row,deskNumber===(upper?5:13))
      if(arrangements[deskNumber]) studyObjects(frame(teaching,column,row,0),arrangements[deskNumber])
      deskNumber++
    }
  }
  addBoard(room.zone.group, room, {x:-21.64,z:centreZ,yaw:Math.PI/2}, upper)
  const lecternZ = upper ? -2.7 : 1.87
  lectern(teaching, lecternZ, -6.57, true)
  const podium=frame(teaching,lecternZ,-6.57,0)
  podium.box(-.10,.96,.005,.29,.015,.15,'graphite',0,'round')
  for(let row=0;row<4;row++) for(let col=0;col<11;col++)
    podium.box(-.22+.023*col,.972,-.059+.026*row,.018,.005,.018,'frame',0,'round')
  podium.box(.15,.972,.02,.041,.028,.081,'graphite',0,'round')
  // Screen faces the lecturer, near side of the podium faces the audience.
  const screenX=-13.20-6.57-.103
  roomPicture(group,graphics.display,[screenX,1.301,centreZ-lecternZ-.36],[.47,.264],-Math.PI/2)
  podium.box(-.49,.964,-.008,.244,.016,.306,'paper',-.14)
  podium.box(-.47,.978,.005,.221,.01,.287,'notebook',-.10)

  room.box(-21.48,2.62,centreZ, .23,.091,6.38,'alloy',0,'round')
  room.box(-21.405,2.582,centreZ, .14,.021,6.18,'light')
  room.box(-21.47,2.69,-1.58,.45,.10,.45,'frame',Math.PI/2,'tube',Math.PI/2)
  roomPicture(group,graphics.clock,[-21.404,2.69,-1.58],[.397,.397],Math.PI/2,true)
  room.box(-10.1,1.70,-10.265,2.74,1.05,.07,'oak')
  roomPicture(group,graphics.notice,[-10.1,1.7,-10.222],[2.63,.946])
  // The roller blinds terminate above sight level. The actual shell glazing
  // remains open to the plaza. Centers use the existing 3.55 m facade bays.
  for(const [i,globalX] of [-56.375,-52.825,-49.275,-45.725].entries()) {
    const x=globalX+37.9
    const head=upper?3.74:3.27
    const length=(upper?[.44,.93,.29,.70]:[1.20,.49,.91,.34])[i]
    room.box(x,head,.665,2.47,.084,.104,'alloy',0,'round')
    room.box(x,head-length/2-.045,.66,2.34,length,.025,'canvas')
    room.box(x,head-length-.047,.65,2.36,.029,.035,'alloy',0,'round')
    room.box(x+1.19,head-.51,.65,.009,.92,.008,'joinery')
    room.box(x,.695,.71,2.44,.057,.12,'joinery')
    if(i!==1) gatheredCurtains(frame(room,x,.79,Math.PI),2.40,head+.073,i+Number(upper))
    // Compact wall radiator is inside the existing sill collision allowance.
    room.box(x,.36,.658,1.57,.42,.09,'enamel',0,'round')
    for(let fin=0;fin<16;fin++) room.box(x-.727+fin*.097,.356,.603,.081,.412,.045,'enamel',0,'round')
    room.box(x+.78,.22,.63,.16,.032,.034,'alloy')
    room.box(x+.857,.19,.63,.061,.092,.062,'enamel',0,'tube')
  }
  for (const x of [-18.5,-13.5,-8.6]) {
    for (const z of [-2.71,-7.75]) ceilingLight(room, x, z, upper ? upperCeiling : lowerCeiling, 1.85)
  }
  const ceiling=upper?upperCeiling:lowerCeiling
  room.box(-16.55,ceiling-.194,centreZ,.045,.388,.045,'alloy')
  room.box(-16.55,ceiling-.436,centreZ,.33,.123,.39,'porcelain',0,'round')
  room.box(-16.728,ceiling-.44,centreZ+.098,.071,.035,.071,'glass',Math.PI/2,'tube',Math.PI/2)
  for(let i=0;i<8;i++) room.box(-16.55+(i-3.5)*.027,ceiling-.43,centreZ-.198,.016,.045,.005,'frame')
  // Retracted projection screen hung above the still-readable chalkboard.
  room.box(-21.39,ceiling-.36,centreZ,.175,.11,3.12,'enamel',0,'round')
  for(const side of [-1,1]) room.box(-21.48,ceiling-.33,centreZ+side*1.49,.22,.075,.105,'alloy')
}

function seminar(room: Workshop) {
  for (const x of [11.4, 16.85]) {
    for (const z of [-7.70, -3.08]) {
      room.box(x, 0.735, z, 2.48, 0.038, 1.18, 'edge', 0, 'round')
      room.box(x, 0.76, z, 2.48, 0.017, 1.18, 'oak', 0, 'round')
      for (const end of [-1, 1]) {
        room.box(x + end * 0.89, 0.044, z, 0.15, 0.081, 0.89, 'frame', 0, 'round')
        room.box(x + end * 0.89, 0.386, z, 0.14, 0.65, 0.13, 'alloy', 0, 'round')
        for (const col of [-0.77, 0, 0.77]) {
          chair(room, x + col, z + end * 0.84, end === 1 ? 0 : Math.PI, true)
        }
      }
      room.box(x, 0.773, z, 0.39, 0.015, 0.104, 'frame', 0, 'round')
      room.box(x - 0.65, 0.777, z + 0.17, 0.211, 0.01, 0.287, 'paper', 0.14)
      room.solid(x, z, 2.48, 1.18)
    }
  }
  for (const x of [10.4, 15.0, 19.65]) {
    for (const z of [-2.7,-7.75]) ceilingLight(room, x, z, lowerCeiling, 1.85)
  }
  // Wall-mounted dry-erase boards and a waist-high archive cabinet.
  const board = frame(room, 21.58, -5.25, -Math.PI / 2)
  for (const side of [-1,1]) {
    board.box(side * 1.365, 1.62, 0, 2.71, 1.26, 0.060, 'alloy')
    board.box(side * 1.365, 1.62, 0.038, 2.62, 1.18, 0.032, 'porcelain')
    board.box(side * 1.365, 0.976, 0.064, 2.61, 0.036, 0.12, 'alloy')
  }
  for (const x of [6.7,7.4,8.1,8.8]) {
    room.box(x, 0.43, -10.03, 0.69, 0.81, 0.48, 'oak', 0, 'round')
    room.box(x, 0.445, -9.773, 0.662, 0.74, 0.031, 'joinery')
    room.box(x + 0.23, 0.66, -9.738, 0.098, 0.018, 0.04, 'frame')
  }
  room.solid(7.75,-10.03,2.80,0.53)
}

function ceramic(floor:boolean) {
  const n = 160, bytes = new Uint8Array(n * n * 4)
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const seam = x < 2 || y < 2
    const bevel = x === 2 || y === 2 ? 7 : 0
    const variation = ((x * 3581 + y * 941) % 37) / 12
    const tone = seam ? -35 : bevel + variation
    bytes.set(floor ? [169+tone,181+tone,175+tone,255] : [216+tone,222+tone,214+tone,255],4*(y*n+x))
  }
  const map = new THREE.DataTexture(bytes,n,n)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  map.anisotropy=4
  return new THREE.MeshStandardMaterial({map,roughness:floor?.60:.37})
}
const ceramicWall=ceramic(false), ceramicFloor=ceramic(true)
function tileFinish(room:ReturnType<typeof assembler>) {
  const group=room.zone.group
  const height=2.4
  function span(x: number,z: number,w: number,yaw: number) {
    const geometry = new THREE.PlaneGeometry(w,height)
    const uv = geometry.attributes.uv
    for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*w/.42,uv.getY(i)*height/.26)
    const panel = new THREE.Mesh(geometry,ceramicWall)
    panel.position.set(x,height/2,z)
    panel.rotation.y=yaw
    panel.receiveShadow=true
    group.add(panel)
  }
  span(14.99,-23.72,13.42,0)
  span(21.69,-19.48,8.46,-Math.PI/2)
  span(8.285,-19.48,8.46,Math.PI/2)
  const floor=new THREE.PlaneGeometry(13.40,8.47)
  const uv=floor.attributes.uv
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*13.40/.30,uv.getY(i)*8.47/.30)
  const finish=new THREE.Mesh(floor,ceramicFloor)
  finish.position.set(14.99,.012,-19.47)
  finish.rotation.x=-Math.PI/2
  finish.receiveShadow=true
  group.add(finish)
  for(const y of [1.05,2.39]) {
    room.box(14.99,y,-23.704,13.40,.032,.022,'sage')
    for(const x of [8.298,21.679]) room.box(x,y,-19.47,.023,.032,8.46,'sage')
  }
}

function washroom(room: ReturnType<typeof assembler>) {
  tileFinish(room)
  const back = -23.62, front = -21.15
  const edges = [12.60,14.40,16.10,17.80,20.30]
  for (const x of edges) {
    const depth = front - back
    room.box(x, 1.165, (back + front) / 2, 0.042, 1.94, depth, 'stall')
    room.box(x, 2.16, (back + front) / 2, 0.053, 0.046, depth, 'alloy')
    room.box(x, 0.115, front - 0.078, 0.054, 0.23, 0.054, 'alloy', 0, 'tube')
    room.solid(x, (back + front) / 2, 0.05, depth)
  }
  for (let i = 1; i < edges.length; i++) {
    const left = edges[i-1], right = edges[i], x = (left + right) / 2
    const door = i === edges.length - 1 ? 1.11 : 0.92
    const wing = (right - left - door) / 2
    for (const sign of [-1,1]) {
      const wingX = x + sign * (door + wing) / 2
      room.box(wingX, 1.17, front, wing, 1.95, 0.047, 'stall')
      room.solid(wingX, front, wing, 0.054)
    }
    room.box(x, 2.162, front, right - left, 0.045, 0.061, 'alloy')
    const open = i !== 2
    const hinge = x - door / 2
    const leaf = frame(room, hinge, front - 0.052, open ? Math.PI / 2 : 0)
    leaf.box(door / 2, 1.116, 0, door - 0.026, 1.82, 0.033, 'stall')
    leaf.box(door - 0.125, 1.01, 0.030, 0.118, 0.024, 0.049, 'frame', 0, 'round')
    leaf.solid(door / 2, 0, door - 0.026, 0.04)
    for (const y of [.47,1.80]) leaf.box(.047,y,.022,.077,.098,.024,'alloy')
    leaf.box(door-.128,1.06,.023,.079,.147,.018,'alloy',0,'round')
    leaf.box(door-.126,1.103,.036,.04,.024,.012,open?'sage':'ochre')
    if(i===4) {
      // The wider end stall also has two wall-supported grab bars.
      room.box(right-.072,.77,back+1.01,.052,.052,.87,'alloy',0,'round')
      for(const dz of [.64,1.38]) room.box(right-.047,.77,back+dz,.095,.057,.058,'alloy')
      room.box(x-.43,.75,back+.6,.053,.052,.77,'alloy',0,'round')
      room.box(x-.43,.58,back+.26,.063,.34,.069,'alloy',0,'round')
    }
    // Porcelain pedestal, hollow vitreous bowl, separate seat and low cistern.
    room.box(x, 0.09, back + 0.52, 0.267, 0.18, 0.39, 'porcelain', 0, 'round')
    room.put('basin','porcelain',x,0.13,back + 0.57,0.427,0.27,0.625)
    room.put('seatRing','porcelain',x,0.403,back + 0.58,0.418,0.039,0.603)
    room.box(x, 0.513, back + 0.195, 0.435, 0.65, 0.177, 'porcelain', 0, 'round')
    room.box(x, 0.85, back + 0.195, 0.45, 0.027, 0.19, 'porcelain', 0, 'round')
    room.box(x + 0.11, 0.868, back + 0.195, 0.088, 0.008, 0.038, 'alloy', 0, 'round')
    room.solid(x, back + 0.49, 0.46, 0.89)
    room.box(left + 0.073, 0.78, back + 1.23, 0.12, 0.16, 0.18, 'alloy', 0, 'round')
  }

  // Elliptical cutouts follow the outer ceramic waist; the counter never
  // cuts across the hollow bowl at an oblique standing viewpoint.
  const mid = 10.52, z = -23.23
  const outline=new THREE.Shape()
  outline.moveTo(-1.64,-.31);outline.lineTo(1.64,-.31)
  outline.lineTo(1.64,.31);outline.lineTo(-1.64,.31);outline.closePath()
  for(const index of [-1,0,1]) {
    const hole=new THREE.Path()
    hole.absellipse(index*1.09,0,.312,.209,0,Math.PI*2,false,0)
    outline.holes.push(hole)
  }
  const counter=new THREE.Mesh(new THREE.ExtrudeGeometry(outline,{
    depth:.042,bevelEnabled:true,bevelSize:.004,bevelThickness:.004,bevelSegments:2,curveSegments:24,
  }),materials.quartz)
  counter.position.set(mid,.802,z)
  counter.rotation.x=-Math.PI/2
  counter.receiveShadow=true
  room.zone.group.add(counter)
  room.box(mid,0.49,z-0.055,3.28,0.28,0.43,'joinery')
  room.box(mid,0.58,z+0.248,3.28,0.47,0.034,'joinery')
  room.solid(mid,z,3.38,0.7)
  for (const index of [-1,0,1]) {
    const x = mid + index * 1.09
    room.put('basin','porcelain',x,0.645,z,0.65,0.26,0.447)
    room.box(x,.718,z,.049,.009,.049,'alloy',0,'tube')
    room.box(x,.724,z,.020,.006,.020,'graphite',0,'tube')
    room.put('faucet','alloy',x,.85,z-.234,1,1,1)
    room.box(x,.865,z-.234,.052,.036,.052,'alloy',0,'tube')
    room.box(x,.868,z-.234,.043,.035,.043,'alloy',0,'tube')
    room.box(x+.031,.978,z-.235,.085,.012,.026,'alloy',0,'round')
    room.box(x,1.035,z-.074,.034,.018,.034,'alloy',0,'tube')
    room.box(x,.58,z+.28,1.064,.43,.035,'oak',0,'round')
    room.box(x,.73,z+.307,.285,.018,.036,'alloy',0,'round')
    room.box(x-.34,.896,z-.08,.075,.095,.067,'soap',0,'round')
    room.box(x-.34,.951,z-.08,.033,.034,.037,'alloy',0,'tube')
    room.box(x-.323,.971,z-.08,.065,.014,.024,'frame')
    room.box(x,1.61,back+.04,1.095,.89,.069,'alloy')
    for(const dx of [-.54,.54]) room.box(x+dx,1.61,back+.096,.019,.85,.016,'alloy')
  }
  washroomMirror(room.zone.group,mid,1.61,back+.086)
  room.box(mid,2.094,back+.081,3.30,.067,.125,'alloy',0,'round')
  room.box(mid,2.057,back+.115,3.24,.015,.070,'light')
  room.box(8.316,1.66,-21.75,.058,.54,.82,'alloy')
  roomPicture(room.zone.group,roomGraphics().timetable,[8.35,1.66,-21.75],[.77,.49],Math.PI/2)
  for(const x of [11.0,19.4]) {
    room.box(x,.019,-20.4,.18,.008,.18,'alloy')
    for(let slot=0;slot<5;slot++) room.box(x,.025,-20.461+slot*.03,.145,.003,.009,'frame')
  }
  for (const x of [10.1,14.7,19.2]) {
    ceilingLight(room,x,-18.9,lowerCeiling)
    ceilingLight(room,x,-22.05,lowerCeiling,.96)
  }
  room.box(12.23,1.39,back+0.085,0.261,0.34,0.12,'alloy',0,'round')
  room.box(12.23,1.195,back+0.135,0.195,0.12,0.027,'paper')
}

export function buildFurnishings(): { zones: FurnitureZone[] } {
  const zones: FurnitureZone[] = []
  // Each furniture template has its own drafting origin. Apply exactly the same
  // rigid placement to its mesh group and physical rectangles in the actual annex.
  function make(room: DoorId, floor: Storey, x:number,z:number, turned:boolean, bounds:Footprint,
    furnish:(batch:ReturnType<typeof assembler>)=>void) {
    const group=new THREE.Group()
    group.name='推定附楼家具 · '+room
    const zone:FurnitureZone={room,floor,bounds,group,solids:[]}
    const batch=assembler(zone)
    furnish(batch)
    batch.finish()
    group.position.set(x,floorY(floor),z)
    group.rotation.y=turned?Math.PI:0
    for(const b of zone.solids) {
      if(turned) {
        const {minX,maxX,minZ,maxZ}=b
        Object.assign(b,{minX:x-maxX,maxX:x-minX,minZ:z-maxZ,maxZ:z-minZ})
      } else {
        b.minX+=x; b.maxX+=x; b.minZ+=z; b.maxZ+=z
      }
    }
    zones.push(zone)
  }
  const xfClass={minX:-59.65,maxX:-41.5,minZ:20.1,maxZ:31.4}
  make('lecture',1,-37.9,30.5,false,xfClass,room=>lecture(room,false))
  make('studio',2,-37.9,30.5,false,xfClass,room=>lecture(room,true))
  make('seminar',1,37.9,30.5,false,{...xfClass,minX:41.5,maxX:59.65},seminar)
  for(const side of [-1,1]) {
    const offset=side<0?-52.3:82.25
    make(side<0?'xfWC':'dfWC',1,offset,4.9,true,
      {minX:offset-21.75,maxX:offset-8.2,minZ:20.1,maxZ:28.65},washroom)
  }
  return {zones}
}
