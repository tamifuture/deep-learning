import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { SitePoint } from './site-plan.ts'
import { exteriorTexture } from './exterior-finishes.ts'

// The M004 outline is the eaves envelope. A60 and R015 show glazing curving
// around its southwest corner. Heights, offsets and the corner radius are estimates.
const cornerRadius = 8
const eave = 14.5
const red = 0x91544d, shadeRed = 0x73423e, plinth = 0x988f85
const frame = 0x3c484d, aluminium = 0xc2c5be, pane = 0x778f99
// Measured along the mapped west eave, from the north corner. The C26–29
// sequence shows the recesses, but their depth and bay spacing are estimates.
const westDoor = {from:29.4,to:41.8,depth:2.4}
const westWindow = {from:45.1,to:51.8,depth:1.55}

function cornerPoints(ring: SitePoint[]): SitePoint[] {
  const [sw, se] = ring, nw = ring[ring.length - 1]
  const southLength = Math.hypot(se[0] - sw[0], se[1] - sw[1])
  const westLength = Math.hypot(nw[0] - sw[0], nw[1] - sw[1])
  // In ring order, from the west tangent to the south tangent.
  return Array.from({length: 9}, (_, i) => {
    const theta = Math.PI * i / 16
    const u = cornerRadius * (1 - Math.cos(theta)) / southLength
    const v = cornerRadius * (1 - Math.sin(theta)) / westLength
    return [sw[0] + u * (se[0]-sw[0]) + v * (nw[0]-sw[0]),
      sw[1] + u * (se[1]-sw[1]) + v * (nw[1]-sw[1])]
  })
}

export function sportsWallOutline(ring: SitePoint[]): SitePoint[] {
  const [nx,nz]=ring[ring.length-1], [sx,sz]=ring[0]
  const length=Math.hypot(sx-nx,sz-nz), tx=(sx-nx)/length, tz=(sz-nz)/length
  function westPoint(along:number,inside:number):SitePoint {
    return [nx+along*tx+inside*tz,nz+along*tz-inside*tx]
  }
  const outline=[...cornerPoints(ring),...ring.slice(1)]
  for(const {from,to,depth} of [westDoor,westWindow]) {
    outline.push(westPoint(from,0),westPoint(from,depth),westPoint(to,depth),westPoint(to,0))
  }
  return outline
}

function surfaceMap(kind: 'wall' | 'block' | 'roof' | 'brick') {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#faf8f5'
  g.fillRect(0, 0, 128, 128)
  const blockGlass=kind==='block'
  const rows = blockGlass ? 8 : 4, cols = blockGlass ? 8 : 2
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = i * 128 / cols, y = j * 128 / rows
    const tone = 225 + ((i*17 + j*7) % 18)
    g.fillStyle = 'rgb(' + [tone,tone,tone].join(',') + ')'
    g.fillRect(x+1, y+1, 128 / cols-1, 128 / rows-1)
    g.fillStyle = blockGlass ? '#aab7b6' : '#c6c0bd'
    g.fillRect(x, y, 128 / cols, 1)
    g.fillRect(x, y, 1, 128 / rows)
    if (blockGlass) {
      g.fillStyle = '#f9ffff'
      g.fillRect(x+2, y+2, 1, 11)
    }
  }
  if (kind==='roof') {
    // Faint laps in broad weathered sheets give the otherwise unlit expanse
    // scale from above. Their pitch and finish are illustrative.
    for(let j=0;j<128;j+=2) for(let i=0;i<128;i+=2){
      const value=225+((i*11+j*7+(i*j)%13)%20)
      g.fillStyle='rgb('+[value,value,value].join(',')+')'
      g.fillRect(i,j,2,2)
    }
    g.fillStyle='rgba(61,64,66,.25)'
    for(let x=0;x<128;x+=32) {
      g.fillRect(x,0,1,128)
      g.fillRect(x,(x/32%2)*64,32,1)
    }
  }
  if(kind==='brick') {
    g.fillStyle='#aba6a0'; g.fillRect(0,0,128,128)
    for(let row=0;row<16;row++) for(let col=-1;col<4;col++) {
      const x=col*32+(row%2)*16,y=row*8
      const tone=218+((row*17+((col+4)%4)*13)%26)
      g.fillStyle='rgb('+[tone,tone-2,tone-4].join(',')+')'
      g.fillRect(x+1,y+1,31,7)
      g.fillStyle='rgba(242,238,227,.19)'
      g.fillRect(x+1,y+1,30,1)
    }
  }
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.setScalar(kind==='roof' ? .11 : kind==='brick' ? .93 : blockGlass ? .62 : .4)
  texture.anisotropy = 4
  return texture
}

type Finish = 'wall' | 'glass' | 'door' | 'block' | 'metal' | 'brick' | 'shelteredGlass'
type Box = (finish: Finish, x: number, y: number, z: number, w: number, h: number, d: number, tint: number, tilt?: number) => void

/** Work along an actual mapped wall in metres. Local +z faces the pavement. */
function faceFrame([ax,az]: SitePoint, [bx,bz]: SitePoint) {
  return new THREE.Matrix4().makeRotationY(-Math.atan2(bz-az,bx-ax)).setPosition(ax,0,az)
}

function glazing(box: Box, left: number, right: number, bottom: number, top: number,
                 depth: number, bays: number, courses: number) {
  const h = top-bottom, w = right-left, mid = (left+right)/2
  for(let i=0;i<bays;i++) {
    const x=left+w*(i+.5)/bays
    box('glass', x, (top+bottom)/2, depth-.06, w/bays, h, .12,
      [pane,0x697e8c,0x708793,0x85969b][i%4])
  }
  for (let i=0; i<=bays; i++)
    box('metal', left+w*i/bays, bottom+h/2, depth+.025, .085, h, .12, frame)
  for (let j=0; j<=courses; j++)
    box('metal', mid, bottom+h*j/courses, depth+.03, w+.07, .09, .13, frame)
}

function portal(box: Box, center: number, width: number) {
  const half=width/2, left=center-half, right=center+half
  // At walking height the closed door leaves meet the collision line. Above
  // the transom the curtain wall steps back under the deep masonry reveal.
  glazing(box,left,right,3.1,eave-1.12,-1.07,6,6)
  box('wall',left-.10,7,-.53,.23,14,1.10,shadeRed)
  box('wall',right+.10,7,-.53,.23,14,1.10,shadeRed)
  box('metal',center,eave-.80,-.56,width+.12,.66,1.24,frame)
  box('metal',center,3.07,-.47,width,.14,1.2,aluminium)
  box('metal',center,3.29,-.92,width,.34,.30,0x313d43)
  const pitch=width/6
  for (let i=0; i<6; i++) {
    const x=left+(i+.5)*pitch
    box('door',x,1.49,-.10,pitch-.075,2.97,.13,i%3 ? 0x384a51 : 0x324147)
    box('metal',x-pitch/2,1.50,-.005,.084,3,.095,frame)
    box('metal',x+(i%2 ? -.32 : .32)*pitch,1.12,.055,.05,.74,.11,aluminium)
    box('metal',x,.19,-.018,pitch-.08,.22,.065,0x506066)
  }
  box('metal',center,2.56,0,width,.085,.10,frame)
  box('metal',center,.042,-.04,width,.084,.29,plinth)
}

function glassRibs(box: Box, width: number, bays: number) {
  const pitch=width/bays, h=eave-.45
  for (let i=0; i<bays; i++) {
    const left=i*pitch
    box('block',left+pitch*.23,h/2,-.10,pitch*.46,h,.19,0xb3b6ad)
    glazing(box,left+pitch*.46,left+pitch,0,h,-.14,1,6)
    box('metal',left+.10,h/2,-.01,.22,h,.31,aluminium)
    // Top-hung opening lights are visible among the narrow strips in R015.
    const x=left+pitch*.73, y=h*2/3
    box('metal',x,y-.31,.035,pitch*.51,.63,.08,frame,-.32)
    box('glass',x,y-.31,.079,pitch*.45,.54,.05,0x677b80,-.32)
  }
}

function westBrickWing(box:Box) {
  const end=westDoor.from, half=.79, tone=0x96685a
  const centres=[3.28,6.52,12.58,15.82,21.98,25.22]
  function masonry(start:number,stop:number,bottom:number,top:number){
    box('brick',(start+stop)/2,(bottom+top)/2,-.30,stop-start,top-bottom,.60,tone)
  }
  masonry(0,end,0,1.02); masonry(0,end,4.22,5.58); masonry(0,end,8.60,10.15)
  for(const [bottom,top] of [[1.02,4.22],[5.58,8.60]]) {
    let start=0
    for(const x of centres) {
      masonry(start,x-half,bottom,top)
      glazing(box,x-half,x+half,bottom,top,-.26,1,2)
      box('metal',x,bottom+.028,-.10,1.69,.08,.34,0xaaa39a)
      start=x+half
    }
    masonry(start,end,bottom,top)
  }
  glazing(box,0,end,10.15,14.14,-.23,15,2)
  for(const x of [4.9,10.78,16.66,22.54,26.46])
    box('metal',x,11.2,-.12,1.75,.065,.18,0x6d7779)
  box('metal',end/2,10.12,-.06,end,.13,.22,0x968f87)
}

function westRecesses(box:Box,westLength:number){
  const {from,to,depth}=westDoor, center=(from+to)/2
  // C26–28: the deep glazing sees the shadowed soffit rather than open sky.
  // Keep the street-facing curved wall on the bright reflection material.
  const sheltered:Box=(finish,x,y,z,w,h,d,tint,tilt)=>{
    const surface=finish==='glass'?'shelteredGlass':finish
    const color=finish==='glass'?new THREE.Color(tint).multiplyScalar(.43).getHex():tint
    box(surface,x,y,z,w,h,d,color,tilt)
  }
  const recessed:Box=(finish,x,y,z,w,h,d,tint,tilt)=>sheltered(finish,x,y,z-depth,w,h,d,tint,tilt)
  portal(recessed,center,to-from)
  // The thick side walls shade both the upper curtain wall and eye-level doors.
  for(const [edge,side] of [[from,-1],[to,1]]) {
    box('brick',edge+side*.10,7.07,-depth/2,.20,14.14,depth,0x5e483f)
    box('metal',edge-side*.04,7.05,-.22,.19,14.10,.46,0x776f68)
  }
  for(const y of [5.0,8.9]) {
    recessed('metal',center,y,-.85,to-from-.24,.40,.43,0x525e60)
    recessed('metal',center,y-.20,-.67,to-from-.18,.095,.20,0x919a99)
  }
  for(const [i,tint] of [0x979187,0x89827a,0x7a756e,0x716d66].entries())
    box('metal',center,.038,-(i+.5)*depth/4,to-from-.06,.012,depth/4,tint)
  const reveal=westWindow
  box('brick',(to+reveal.from)/2,7.07,-.36,reveal.from-to,14.14,.72,0x855a4d)
  for(const [edge,side] of [[reveal.from,-1],[reveal.to,1]])
    box('brick',edge+.09*side,7.07,-reveal.depth/2,.18,14.14,reveal.depth,0x5f493f)
  glazing(sheltered,reveal.from,reveal.to,0,14.14,-reveal.depth,3,6)
  for(const y of [4.05,8.05]) {
    box('metal',(reveal.from+reveal.to)/2,y,-reveal.depth+.12,reveal.to-reveal.from,.43,.32,0x697578)
    box('metal',(reveal.from+reveal.to)/2,y+.22,-reveal.depth+.22,reveal.to-reveal.from,.09,.20,0xb4b9b4)
  }
  // In C25–27 these tall pale square piers read individually at street level;
  // R015 shows glass-block and top-hung lights between structural members.
  const southEnd=westLength-cornerRadius, pitch=(southEnd-reveal.to)/3
  for(let i=0;i<3;i++){
    const left=reveal.to+i*pitch
    box('block',left+pitch*.20,7.02,-.23,pitch*.40,14.04,.46,0xb1ada4)
    glazing(box,left+pitch*.40,left+pitch,.12,14.04,-.30,1,7)
    box('metal',left+.13,7.04,-.075,.26,14.08,.26,0xb8b9ad)
  }
  box('metal',to+.19,7.09,-.06,.37,14.18,.18,0x8f9a96)
  box('glass',to+.46,7.07,-.035,.34,14.14,.14,0x768b98)
  // One continuous pale fascia caps the dark soffit. The lower face extends
  // into the deep bays; short ribs make the overhang legible from below.
  box('metal',westLength/2,14.17,-1.46,westLength+.32,.28,4.70,0x504f49)
  box('metal',westLength/2,14.43,.75,westLength+.40,.50,.36,0xc9c9bb)
  box('metal',westLength/2,14.18,.88,westLength+.45,.07,.18,0x656867)
  for(let s=from+.6;s<westLength;s+=2.6)
    box('metal',s,14.01,-1.38,.12,.14,4.48,0x4c4a44)
}

function nameplate(matrix: THREE.Matrix4) {
  if (typeof document === 'undefined') return
  const c = document.createElement('canvas')
  c.width=192; c.height=576
  const g=c.getContext('2d')!
  g.textAlign='center'; g.textBaseline='middle'
  g.font='bold 150px "KaiTi","Microsoft YaHei",serif'
  for (const [i,ch] of ['体','育','馆'].entries()) {
    g.fillStyle='#604333'; g.fillText(ch,99,100+i*186)
    g.fillStyle='#d7b77a'; g.fillText(ch,95,96+i*186)
  }
  const map=new THREE.CanvasTexture(c)
  map.colorSpace=THREE.SRGBColorSpace
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(1.52,4.56),
    new THREE.MeshStandardMaterial({map, transparent:true,alphaTest:.25,
      roughness:.56,emissive:0x4e3e27,emissiveIntensity:.19}))
  sign.name='体育馆 · R014 竖排馆名'
  sign.position.set(35.6,8.62,.046)
  sign.applyMatrix4(matrix)
  return sign
}

export function addSportsHall(building: THREE.Group, ring: SitePoint[], dusk:{value:number}) {
  const solids: Record<Finish, THREE.BufferGeometry[]> = {wall:[], glass:[], door:[], block:[], metal:[],brick:[],shelteredGlass:[]}
  const south=faceFrame(ring[0],ring[1])
  const toLocal=south.clone().invert()
  const local=ring.map(([x,z]):SitePoint=>{
    const p=new THREE.Vector3(x,0,z).applyMatrix4(toLocal)
    return [p.x,p.z]
  })
  const curve=cornerPoints(local)
  building.applyMatrix4(south)
  // Batch adjacent bays by finish. UVs are in metres, including on
  // angled returns, so panel joints and glass blocks keep a consistent scale.
  function onFace(matrix: THREE.Matrix4): Box {
    return (finish,x,y,z,w,h,d,tint,tilt=0)=>{
      const g=new THREE.BoxGeometry(w,h,d)
      const pos=g.getAttribute('position'), uv=g.getAttribute('uv'), n=g.getAttribute('normal')
      const colors:number[]=[], c=new THREE.Color(tint)
      for (let i=0;i<pos.count;i++) {
        const u=Math.abs(n.getX(i))>.5 ? pos.getZ(i)+z : pos.getX(i)+x
        uv.setXY(i,u,Math.abs(n.getY(i))>.5 ? pos.getZ(i)+z : pos.getY(i)+y)
        colors.push(c.r,c.g,c.b)
      }
      g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
      g.rotateX(tilt).translate(x,y,z).applyMatrix4(matrix)
      solids[finish].push(g)
    }
  }
  const floorBox=onFace(new THREE.Matrix4())
  const west=onFace(faceFrame(local[17],local[0]))
  const westLength=Math.hypot(...local[17])
  function redPanel(box: Box, a: number, b: number, slots: number) {
    const w=b-a, mid=(a+b)/2
    box('wall',mid,6.38,-.21,w,12.76,.42,red)
    box('wall',mid,.55,-.022,w,1.1,.07,plinth)
    glazing(box,a,b,12.75,14.15,-.16,Math.max(2,Math.round(w/2.8)),1)
    for (let i=0;i<slots;i++) {
      const x=a+w*(i+.5)/slots
      box('metal',x,6.2,.015,.86,2.54,.06,shadeRed)
      box('glass',x,6.2,.052,.64,2.32,.04,0x52646b)
    }
  }
  westBrickWing(west)
  westRecesses(west,westLength)
  for(let i=0;i<curve.length-1;i++){
    const a=curve[i], b=curve[i+1]
    glassRibs(onFace(faceFrame(a,b)),Math.hypot(b[0]-a[0],b[1]-a[1]),1)
  }
  const southStart=curve[curve.length-1]
  glassRibs(onFace(faceFrame(southStart,local[1])),22.4-southStart[0],6)
  portal(floorBox,28,11.2)
  // R014 shows the name on an upper opaque wall over a recessed, barred base.
  const nameEnd=59.5
  floorBox('wall',(33.6+nameEnd)/2,9.12,-.24,nameEnd-33.6,10.26,.48,red)
  floorBox('wall',(33.6+nameEnd)/2,2,-.59,nameEnd-33.6,4,.40,plinth)
  glazing(floorBox,33.6,40.3,12.85,14.15,.023,3,1)
  for(let i=0;i<6;i++){
    const x=36+i*4.12
    floorBox('glass',x,1.95,-.37,.92,1.73,.06,0x4c5759)
    for(let j=-2;j<=2;j++) floorBox('metal',x+j*.16,1.95,-.305,.032,1.75,.055,aluminium)
    floorBox('metal',x,1.93,-.305,.95,.042,.05,aluminium)
  }
  const sign=nameplate(new THREE.Matrix4())
  if(sign) building.add(sign)
  redPanel(floorBox,nameEnd,local[1][0],8)

  // The east and track-side openings are poorly documented. Keep a restrained
  // envelope, with the lower north annex following the mapped jagged perimeter.
  for(let i=1;i<17;i++){
    const a=local[i], b=local[i+1], len=Math.hypot(b[0]-a[0],b[1]-a[1])
    const box=onFace(faceFrame(a,b))
    const high=i===1 || i===16, h=high ? eave : 9.1
    box('wall',len/2,h/2,-.15,len,h,.30,high?red:shadeRed)
    box('wall',len/2,.61,-.045,len,1.22,.16,plinth)
    if(len>12) glazing(box,1.1,len-1.1,h-2.25,h-.55,.03,Math.round(len/3.5),1)
    box('metal',len/2,h,-.04,len,.24,.38,aluminium)
  }

  const roofMap=surfaceMap('roof')
  function deck(name:string, points:SitePoint[], height:number, color:number){
    const shape=new THREE.Shape(points.map(([x,z])=>new THREE.Vector2(x,-z)))
    // The square soffit closes the overhang above the curved glass corner.
    const geometry=new THREE.ExtrudeGeometry(shape,{depth:.26,bevelEnabled:false})
    geometry.rotateX(-Math.PI/2).translate(0,height-.26,0)
    const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,map:roofMap,roughness:.87}))
    mesh.name=name; mesh.receiveShadow=true; building.add(mesh)
  }
  deck('体育馆 · 北侧低屋顶',[...local.slice(2,16),[50.7,-50.5]],9.05,0x8e8982)
  const split=59.5
  const flat:SitePoint[]=[local[0],[split,0],[split,-50.5],[50.7,-50.5],local[15],local[16],local[17]]
  deck('体育馆 · 西侧深灰屋面',flat,eave,0x838587)
  for(const [i,a] of flat.entries()){
    const b=flat[(i+1)%flat.length], len=Math.hypot(b[0]-a[0],b[1]-a[1])
    const box=onFace(faceFrame(a,b))
    box('metal',len/2,eave+.02,-.04,len+.12,.32,.64,aluminium)
    if (i===2 || i===3 || i===4) box('wall',len/2,11.72,-.12,len,5.55,.25,shadeRed)
  }
  // Raised roof lights, with metal upstands and individually framed panes.
  for(const x of [14.2,30.4,46.6]){
    floorBox('metal',x,eave+.23,-37.6,8.6,.55,4.9,0xa9aaa3)
    floorBox('glass',x,eave+.57,-37.6,8.22,.17,4.5,0x93abb0)
    for(let i=-3;i<=3;i++) floorBox('metal',x+i*1.13,eave+.68,-37.6,.08,.07,4.54,frame)
    floorBox('metal',x,eave+.68,-37.6,8.28,.07,.10,frame)
  }
  floorBox('wall',9.8,eave+.81,-25.8,9.2,1.62,3.65,shadeRed)
  floorBox('metal',9.8,eave+1.68,-25.8,9.56,.18,3.92,0xb5b5ac)

  // The pale eastern roof has a hipped silhouette. The three parallel roof
  // lights sit on its slopes; imagery supplies their arrangement, not the pitch.
  const right=local[1][0], depth=50.5, rise=3.1
  const middle=(right+split)/2
  function roofY(x:number,z:number) {
    return eave+rise*Math.min((x-split)/((right-split)/2),(right-x)/((right-split)/2),
      -z/17,(z+depth)/17,1)
  }
  const roofVerts:number[]=[], lightVerts:number[]=[]
  function patch(target:number[],a:SitePoint,b:SitePoint,c:SitePoint,offset=0) {
    for (const [x,z] of [a,b,c]) target.push(x,roofY(x,z)+offset,z)
  }
  const s:SitePoint=[middle,-17], n:SitePoint=[middle,17-depth]
  const sw:SitePoint=[split,0], se:SitePoint=[right,0], ne:SitePoint=[right,-depth], nw:SitePoint=[split,-depth]
  patch(roofVerts,sw,se,s); patch(roofVerts,s,se,ne); patch(roofVerts,s,ne,n)
  patch(roofVerts,ne,nw,n); patch(roofVerts,n,nw,sw); patch(roofVerts,n,sw,s)
  for (const z of [-16,-23,-30]) for(let j=0;j<12;j++) for (let k=0;k<2;k++) {
    const x=middle-10.3+j*1.72, zz=z+k*1.20
    const a:SitePoint=[x,zz], b:SitePoint=[x+1.62,zz], c:SitePoint=[x+1.62,zz+1.08], d:SitePoint=[x,zz+1.08]
    patch(lightVerts,a,d,c,.085); patch(lightVerts,a,c,b,.085)
  }
  for(const [name,vertices,tone] of [
    ['体育馆 · 东侧浅色坡屋面',roofVerts,0xc7c3b9],
    ['体育馆 · 东侧三排屋面条带',lightVerts,0x859899],
  ] as const) {
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3)); g.computeVertexNormals()
    const uvs:number[]=[]
    for(let i=0;i<vertices.length;i+=3) uvs.push(vertices[i],vertices[i+2])
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
    const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:tone,map:vertices===roofVerts?roofMap:null,roughness:.71,side:THREE.DoubleSide}))
    mesh.name=name; mesh.receiveShadow=true; building.add(mesh)
  }
  for(const [a,b] of [[sw,se],[se,ne],[ne,nw]]){
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]), box=onFace(faceFrame(a,b))
    box('metal',len/2,eave+.02,-.045,len+.1,.33,.56,aluminium)
    if (a===ne) box('wall',len/2,11.7,-.12,len,5.6,.25,shadeRed)
  }
  const wall=new THREE.MeshStandardMaterial({vertexColors:true,map:surfaceMap('wall'),roughness:.83})
  const glass=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.29,metalness:.16})
  // From the opposite pavement, the low west windows pick up the actual
  // treeline and lamp row. Project an offline view onto the opposite verge
  // for parallax across the bays; outside its field the sky takes over.
  glass.onBeforeCompile=shader=>{
    shader.uniforms.hallSky={value:exteriorTexture('sky')}
    shader.uniforms.hallStreet={value:exteriorTexture('gymStreet')}
    shader.uniforms.hallDusk=dusk
    shader.vertexShader='varying vec3 hallWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
      'hallWorld=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>')
    shader.fragmentShader='varying vec3 hallWorld; uniform sampler2D hallSky, hallStreet; uniform float hallDusk;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 dir = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec2 skyUV = vec2(atan(dir.z,dir.x)*0.159155+.5,asin(clamp(dir.y,-1.,1.))*.31831+.5);
      float grazing = pow(1.-abs(dot(normalize(vViewPosition),normal)),2.);
      vec3 sky=texture2D(hallSky,skyUV).rgb;
      float west=hallDusk*smoothstep(.85,.98,-inverseTransformDirection(normal,viewMatrix).x);
      float travel=(hallWorld.x-198.)/max(.01,-dir.x);
      vec3 samplePoint=hallWorld+dir*travel-vec3(228.,5.,-42.);
      // 16:9 capture from (228,5,-42), vertical fov 95 degrees.
      vec2 uv=.5+.5*vec2(-samplePoint.z,samplePoint.y)/vec2(58.203,32.739);
      vec2 border=min(uv,1.-uv);
      float inPlate=west*smoothstep(.03,.15,-dir.x)*smoothstep(0.,.085,min(border.x,border.y));
      vec3 street=texture2D(hallStreet,clamp(uv,0.,1.)).rgb;
      outgoingLight*=1.-.72*inPlate;
      outgoingLight+=mix(sky*(.19+.28*grazing),street*(.46+.50*grazing),inPlate);
      #include <opaque_fragment>
    `)
  }
  const door=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.34,metalness:.10})
  const finishes={wall,glass,door,brick:new THREE.MeshStandardMaterial({vertexColors:true,map:surfaceMap('brick'),roughness:.91}),
    shelteredGlass:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.37,metalness:.20}),
    block:new THREE.MeshStandardMaterial({vertexColors:true,map:surfaceMap('block'),roughness:.48}),
    metal:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.54,metalness:.22})}
  for(const finish of Object.keys(solids) as Finish[]){
    const mesh=new THREE.Mesh(mergeGeometries(solids[finish])!,finishes[finish])
    mesh.name='体育馆外壳 · '+finish
    mesh.castShadow=finish==='wall'||finish==='brick'; mesh.receiveShadow=true; building.add(mesh)
  }
}
