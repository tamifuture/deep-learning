import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Point = [number, number, number]

// Straight portions stay straight. Only the corner itself follows the die radius.
function bentTube(points: Point[], radius: number, bend: number) {
  const path = new THREE.CurvePath<THREE.Vector3>()
  const nodes = points.map(p => new THREE.Vector3(...p))
  let start = nodes[0]
  for (let i = 1; i < nodes.length - 1; i++) {
    const here = nodes[i]
    const incoming = nodes[i - 1].clone().sub(here)
    const outgoing = nodes[i + 1].clone().sub(here)
    const cut = Math.min(bend, incoming.length() / 2, outgoing.length() / 2)
    const a = here.clone().add(incoming.normalize().multiplyScalar(cut))
    const b = here.clone().add(outgoing.normalize().multiplyScalar(cut))
    path.add(new THREE.LineCurve3(start, a))
    path.add(new THREE.QuadraticBezierCurve3(a, here, b))
    start = b
  }
  path.add(new THREE.LineCurve3(start, nodes[nodes.length - 1]))
  const walls=new THREE.TubeGeometry(path, Math.max(16, nodes.length * 6), radius, 8, false)
  const front=new THREE.Vector3(0,0,1)
  const ends=[0,1].map(t=>{
    const normal=path.getTangentAt(t).multiplyScalar(t===0?-1:1)
    const cap=new THREE.CircleGeometry(radius,8)
    cap.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(front,normal))
    const centre=nodes[t===0?0:nodes.length-1]
    cap.translate(centre.x,centre.y,centre.z)
    return cap
  })
  return combined([walls,...ends])
}

function combined(pieces: THREE.BufferGeometry[]) {
  const result = mergeGeometries(pieces)!
  for (const piece of pieces) piece.dispose()
  return result
}

function chairFrame() {
  const pieces: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    pieces.push(bentTube([[s*.195,.016,-.178],[s*.163,.403,-.147],[s*.163,.403,.148],
      [s*.193,.016,.18]], .014, .031))
    pieces.push(bentTube([[s*.158,.40,-.112],[s*.158,.40,.207],
      [s*.158,.452,.232],[s*.158,.621,.205],[s*.158,.78,.223]], .012, .023))
  }
  pieces.push(bentTube([[-.171,.38,.125],[.171,.38,.125]], .013, 0))
  return combined(pieces)
}

function shellSeat() {
  const profile = new THREE.Shape()
  profile.moveTo(-.155,-.21)
  profile.quadraticCurveTo(-.218,-.209,-.224,-.153)
  profile.lineTo(-.212,.145)
  profile.quadraticCurveTo(-.205,.200,-.158,.203)
  profile.quadraticCurveTo(0,.222,.158,.203)
  profile.quadraticCurveTo(.205,.200,.212,.145)
  profile.lineTo(.224,-.153)
  profile.quadraticCurveTo(.221,-.209,.155,-.21)
  profile.quadraticCurveTo(0,-.22,-.155,-.21)
  // Radial rings give the dished centre real depth from oblique views.
  const contour = profile.getPoints(7)
  contour.pop() // Shape.getPoints includes its closing point.
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = []
  const surfaceY = (x:number,z:number) =>
    .014*Math.min(1,(x/.211)**2) + .021*(z/.218)**2 - .020*Math.exp(-((z+.215)**2)/.00064)
  const count = contour.length, rings = 5
  for (const level of [0,-.014]) {
    vertices.push(0,surfaceY(0,0)+level,0)
    uvs.push(.5,.5)
    const centre = vertices.length/3-1
    for (let r=1;r<=rings;r++) {
      for (const v of contour) {
        const x=v.x*r/rings,z=v.y*r/rings
        vertices.push(x,surfaceY(x,z)+level,z)
        uvs.push(.5+x/.47,.5+z/.46)
      }
      for (let col=0;col<count;col++) {
        const outer=centre+1+(r-1)*count+col, next=centre+1+(r-1)*count+(col+1)%count
        const faces = r===1 ? [centre,outer,next] : [outer-count,outer,next,next,next-count,outer-count]
        if (level===0) indices.push(...faces)
        else for (let i=0;i<faces.length;i+=3) indices.push(faces[i+2],faces[i+1],faces[i])
      }
    }
  }
  const top=1+(rings-1)*count, bottom=top+1+rings*count
  for(let col=0;col<count;col++) {
    const next=(col+1)%count
    indices.push(top+col,bottom+col,bottom+next,bottom+next,top+next,top+col)
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// Seams are built into the sectional shape of the canvas. Units are metres,
// origin at the footprint on the supporting desk, outward pocket toward +Z.
function canvasPack() {
  const layers = [
    [.000,.128,.073,-.002],[.016,.150,.085,0],[.046,.158,.094,.004],
    [.142,.153,.091,.002],[.227,.145,.084,-.005],[.298,.128,.071,-.016],
    [.342,.092,.045,-.023],[.352,.052,.026,-.026],
  ]
  const n=32, vertices:number[]=[],uvs:number[]=[],indices:number[]=[]
  for(const [y,w,d,offset] of layers) {
    for(let i=0;i<=n;i++) {
      const a=2*Math.PI*i/n, c=Math.cos(a), s=Math.sin(a)
      const wrinkle=1+.025*Math.sin(5*a+10*y)+.017*Math.cos(8*a-13*y)
      vertices.push(w*Math.sign(c)*Math.abs(c)**.74*wrinkle,y,offset+d*Math.sign(s)*Math.abs(s)**.76*wrinkle)
      uvs.push(i/n,y/.352)
    }
  }
  for(let row=1;row<layers.length;row++) for(let i=0;i<n;i++) {
    const a=(row-1)*(n+1)+i,b=a+n+1
    indices.push(a,b,a+1,a+1,b,b+1)
  }
  const last=(layers.length-1)*(n+1)
  for (let i=1;i<n-1;i++) indices.push(0,i,i+1,last,last+i+1,last+i)
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function pressedBack() {
  // Each band follows both the curved panel and the hand opening. An extruded
  // polygon cap would span the concavity with long, twisted triangles.
  const bands=[
    [0,-.30],[.012,-.445],[.035,-.50],[.14,-.50],[.33,-.50],[.54,-.50],
    [.74,-.50],[.91,-.50],[.98,-.50],[.994,-.438],[1,-.28],
    [1,.28],[.994,.438],[.98,.50],[.91,.50],[.74,.50],[.54,.50],
    [.33,.50],[.14,.50],[.035,.50],[.012,.445],[0,.30],
  ]
  const count=48, vertices:number[]=[],uvs:number[]=[],indices:number[]=[]
  for(const [outward,depth] of bands) for(let i=0;i<count;i++){
    const a=i/count*Math.PI*2, c=Math.cos(a),s=Math.sin(a)
    const outerX=.495*Math.sign(c)*Math.abs(c)**.41*(1+.023*s)
    const outerY=.49*Math.sign(s)*Math.abs(s)**.43+.021*(1-4*outerX*outerX)
    const innerX=.185*Math.sign(c)*Math.abs(c)**.73
    const innerY=.222+.072*Math.sign(s)*Math.abs(s)**.88
    const x=THREE.MathUtils.lerp(innerX,outerX,outward)
    const y=THREE.MathUtils.lerp(innerY,outerY,outward)
    vertices.push(x,y,depth-3.65*x*x+.37*y*y)
    uvs.push(x+.5,y+.5)
  }
  for(let row=0;row<bands.length;row++) for(let i=0;i<count;i++){
    const next=(i+1)%count,nextRow=(row+1)%bands.length
    const a=row*count+i,b=row*count+next,c=nextRow*count+i,d=nextRow*count+next
    indices.push(a,b,c,b,d,c)
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function gatheredCloth(hand:number, extended:boolean) {
  // The curtain hangs free from the carriers. Pleats flatten and drift as
  // the weight spreads toward the hem. Y is normalized to the hanging length.
  const w=42,h=20,vertices:number[]=[],uvs:number[]=[],indices:number[]=[]
  for(let j=0;j<=h;j++) for(let i=0;i<=w;i++) {
    const u=i/w,t=j/h
    const slack=t*t*(3-2*t)
    const wave=(extended?7.7:9.1)*Math.PI*u
    const phase=wave+(.39+.68*slack)*Math.sin(4.9*u+hand+.9*t)
      +.31*slack*Math.sin(1.4*wave+2*t)
    const flare=(extended?.08:.24)*slack
    const x=hand*(u*(1+flare)-.12*slack+.032*slack*Math.sin(u*5+hand*2.4*t))
    const y=-t+(.0032*Math.cos(.65*wave+.8)+.0019*Math.sin(u*11+hand))*t**6
    const amplitude=.030+.013*Math.sin(3.7*u+hand)-.005*slack
    const depth=.035+amplitude*Math.cos(phase)+.019*slack*Math.sin(u*8+1.6*t+hand)
    vertices.push(x,y,depth)
    uvs.push(u,t)
    if(i&&j) {
      const b=j*(w+1)+i
      if(hand>0) indices.push(b-w-2,b-1,b,b,b-w-1,b-w-2)
      else indices.push(b-w-2,b-w-1,b,b,b-1,b-w-2)
    }
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function openPages() {
  const g = new THREE.PlaneGeometry(.336,.234,30,6)
  g.rotateX(-Math.PI/2)
  const positions=g.attributes.position
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i),u=Math.abs(x)/.168
    const leaf=.003+.013*Math.sin(u*Math.PI)*Math.exp(-u*.4)
    const corner=.011*u**5*(.5+z/.234)**4*(x>0?1:.22)
    positions.setY(i,leaf+corner)
  }
  g.computeVertexNormals()
  return g
}

export function printedStudyNotes() {
  const paper=new THREE.MeshStandardMaterial({color:0xf1ead4,roughness:.90})
  if(typeof document==='undefined') return paper
  const canvas=document.createElement('canvas')
  canvas.width=768
  canvas.height=536
  const c=canvas.getContext('2d')!
  c.fillStyle='#f9f7f0'
  c.fillRect(0,0,768,536)
  for (const offset of [0,384]) {
    c.strokeStyle='#b0c1b9'
    c.lineWidth=1.5
    c.beginPath()
    for(let y=98;y<510;y+=22) {c.moveTo(offset+26,y);c.lineTo(offset+354,y)}
    c.stroke()
    c.fillStyle='#35615d'
    c.fillRect(offset+30,39,323,9)
    c.fillStyle='#ae573c'
    c.fillRect(offset+30,39,74,9)
  }
  c.fillStyle='#253e42'
  c.font='bold 30px "Microsoft YaHei", sans-serif'
  c.fillText('信号与系统',42,84)
  c.fillText('频谱观察',425,84)
  c.font='italic bold 25px Georgia, serif'
  c.fillText('x(t) = A sin (2π f t + φ)',53,132)
  c.fillText('T = 1/f',62,199)
  c.fillText('X(f)',442,150)
  c.fillText('n = 128',438,315)
  c.fillText('Δf = 1 / T',468,361)
  c.lineWidth=4
  c.strokeStyle='#26485e'
  c.beginPath()
  c.moveTo(48,345);c.lineTo(335,345)
  c.moveTo(64,270);c.lineTo(64,417)
  for(let k=0;k<263;k++){
    const y=345-44*Math.sin(k/24)
    if(k===0) c.moveTo(67+k,y)
    else c.lineTo(67+k,y)
  }
  c.moveTo(422,238);c.lineTo(716,238)
  for(let k=0;k<11;k++){
    const x=443+23*k,h=19+95*Math.exp(-((k-4)**2)*.42)
    c.moveTo(x,238);c.lineTo(x,238-h)
  }
  c.stroke()
  c.strokeStyle='#a95644'
  c.beginPath();c.arc(547,323,40,0,Math.PI*2);c.stroke()
  c.fillStyle='#9a503c'
  c.font='italic bold 24px Georgia, serif'
  c.fillText('Fig. 1',218,442)
  c.fillText('f = 1 kHz',456,454)
  const map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  map.anisotropy=4
  paper.map=map
  return paper
}

export const teachingJoinery = {
  backrest:pressedBack(),
  chairFrame: chairFrame(),
  shellSeat: shellSeat(),
  satchel: canvasPack(),
  satchelHandle: bentTube([[-.047,.332,-.024],[-.037,.388,-.027],[.026,.391,-.025],[.048,.337,-.019]],.007,.015),
  satchelPiping: bentTube([[-.144,.057,.055],[-.144,.21,.031],[-.117,.294,.012],[-.079,.329,.006],
    [.074,.331,.004],[.118,.298,.01],[.143,.221,.032],[.146,.065,.062]],.0035,.017),
  pages: openPages(),
  curtainLeft:gatheredCloth(1,false),
  curtainRight:gatheredCloth(-1,false),
  curtainWideLeft:gatheredCloth(1,true),
  curtainWideRight:gatheredCloth(-1,true),
}
