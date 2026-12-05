import * as THREE from 'three'
import type { Footprint } from '../movement.ts'
import type { SitePoint } from './site-plan.ts'

// The south part of OSM 1263691267, from its two junctions with the north
// service road to the common node of 1263803735. See rear-map.geojson.
export const rearCourtWalk: SitePoint[] = [
  [-2.1,-197.6],[-2.1,-127.7],[3.2,-119.4],[9.1,-127.7],[9.1,-197.5],
]
const hedge = {x:3.6, north:-174.6, south:-133.7} // OSM 1263691266
const stepWidth = .64, rise = .135, steps = 4, toe = -191.85
const terraceSouth = rearCourtWalk[1][1], gardenJunction = rearCourtWalk[2][1]
const left = -28, right = 31, flare = 4
// The paving falls away beside the buildings. On the narrow sloping corner
// panels interpolate the same two triangles used by the visible surface.
function transverseFactor(x:number) {
  return Math.max(0,Math.min(1,(x-left+flare)/flare,(right+flare-x)/flare))
}
export function rearCourtHeight(x:number,z:number) {
  if(x<=left-flare || x>=right+flare || z<toe || z>=gardenJunction) return 0
  const factor=transverseFactor(x)
  if(z<terraceSouth) return factor*rise*Math.min(steps,1+Math.floor((z-toe)/stepWidth))
  const v=(z-terraceSouth)/(gardenJunction-terraceSouth)
  if(x<left) return rise*steps*Math.min(factor,1-v)
  if(x>right) return rise*steps*Math.max(0,factor-v)
  return rise*steps*(1-v)
}

function addPavement(group:THREE.Group,paving:THREE.MeshStandardMaterial) {
  const pos:number[]=[],uv:number[]=[],color:number[]=[],indices:number[]=[]
  const tint=new THREE.Color()
  const face=(corners:number[][],tone:number)=>{
    const start=pos.length/3
    tint.setHex(tone)
    for(const [x,y,z] of corners) {
      pos.push(x,y,z);uv.push(x,-z);color.push(tint.r,tint.g,tint.b)
    }
    indices.push(start,start+2,start+1,start+1,start+2,start+3)
  }
  // Pale stone at the edges of the two red-brown pedestrian strips. The
  // branches converge at the mapped garden junction south of the court.
  const cuts=(z:number)=>{
    const a=rearCourtWalk[1],b=rearCourtWalk[3],junction=rearCourtWalk[2]
    const join=THREE.MathUtils.clamp((z-a[1])/(junction[1]-a[1]),0,1)
    const west=THREE.MathUtils.lerp(a[0],junction[0],join)
    const east=THREE.MathUtils.lerp(b[0],junction[0],join)
    const half=Math.min(1.78,(east-west)/2)
    return [left-flare,left,west-half,west+half,east-half,east+half,right,right+flare]
  }
  const colors=[0xc5bdab,0xded3bd,0xb99886,0xcbb9a4,0xb99886,0xded3bd,0xc5bdab]
  function span(z0:number,z1:number,y0:number,y1:number,riser=false) {
    const a=cuts(z0),b=cuts(z1)
    const p=(x:number,z:number,y:number)=>[x,.031+y*transverseFactor(x),z]
    for(let i=0;i<a.length-1;i++) {
      face([p(a[i],z0,y0),p(a[i+1],z0,y0),p(b[i],z1,y1),p(b[i+1],z1,y1)],
        riser ? 0x93897b : z0<toe+steps*stepWidth ? 0xddd7c8 : colors[i])
    }
  }
  // The north side reaches the pavement outside the service road.
  span(-193.76,toe,0,0)
  for(let i=0;i<steps;i++) {
    const z=toe+i*stepWidth
    span(z,z,i*rise,(i+1)*rise,true)
    span(z,z+stepWidth,(i+1)*rise,(i+1)*rise)
  }
  span(toe+steps*stepWidth,terraceSouth,steps*rise,steps*rise)
  span(terraceSouth,gardenJunction,steps*rise,0)
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(color,3))
  geo.setIndex(indices);geo.computeVertexNormals()
  const finish=paving.clone()
  finish.vertexColors=true;finish.side=THREE.DoubleSide
  const mesh=new THREE.Mesh(geo,finish)
  mesh.name='C084 楼间双股步道与北口浅级'
  mesh.receiveShadow=true;group.add(mesh)

  // C084–086 shows a yellow hatched patch on the road before the low steps.
  const marks:THREE.Matrix4[]=[],stamp=new THREE.Object3D()
  for(let x=-16;x<=21;x+=3.3) for(const direction of [-1,1]) {
    stamp.position.set(x,.054,-195.15)
    stamp.rotation.y=direction*Math.PI/4;stamp.scale.set(2.63,.009,.083)
    stamp.updateMatrix();marks.push(stamp.matrix.clone())
  }
  const hatched=new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({color:0xc5a461,roughness:.94}),marks.length)
  marks.forEach((matrix,i)=>hatched.setMatrixAt(i,matrix))
  hatched.name='C084 北侧路边黄色斜纹';hatched.receiveShadow=true;hatched.computeBoundingSphere();group.add(hatched)
}

function addHedge(group:THREE.Group) {
  const pos:number[]=[],color:number[]=[],indices:number[]=[]
  const tone=new THREE.Color(), segments=50
  for(let i=0;i<=segments;i++) {
    const z=THREE.MathUtils.lerp(hedge.north,hedge.south,i/segments)
    const w=.63+.06*Math.sin(i*4.8), top=1.06+.055*Math.sin(i*1.93)
    for(const [j,[dx,y]] of [[-w*.88,.12],[-w,top-.22],[-.78*w,top],[.72*w,top],[w,top-.23],[w*.88,.12]].entries()) {
      pos.push(hedge.x+dx,rearCourtHeight(hedge.x,z)+y,z)
      tone.setHex(j===2||j===3?0x718354:0x536c43).multiplyScalar(.95+.055*Math.sin(i*2.4+j))
      color.push(tone.r,tone.g,tone.b)
      if(i && j) {
        const k=6*i+j
        indices.push(k-7,k-6,k,k-7,k,k-1)
      }
    }
  }
  for(const index of [0,segments*6]) indices.push(index,index+1,index+2,index,index+2,index+3,
    index,index+3,index+4,index,index+4,index+5)
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(color,3));geo.setIndex(indices);geo.computeVertexNormals()
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}))
  mesh.name='楼间分流树篱 · OSM 1263691266';mesh.castShadow=mesh.receiveShadow=true;group.add(mesh)
}

export function addRearCourt(group:THREE.Group,paving:THREE.MeshStandardMaterial,
    tree:(x:number,z:number,h:number,index:number)=>void) {
  addPavement(group,paving)
  addHedge(group)
  const solids:Footprint[]=[{minX:hedge.x-.65,maxX:hedge.x+.65,minZ:hedge.north,maxZ:hedge.south}]
  const stone=new THREE.MeshStandardMaterial({color:0xb8ad9a,roughness:.91})
  const wood=new THREE.MeshStandardMaterial({color:0x866d53,roughness:.81})
  const soil=new THREE.MeshStandardMaterial({color:0x68624b,roughness:1})
  const cube=new THREE.BoxGeometry()
  // Low planter edges and seating beside the low crowns in C078/C084. The
  // individual locations are estimates, clear of both registered paths.
  const fixtures:THREE.Matrix4[][]=[[],[],[]]
  const object=new THREE.Object3D()
  function place(index:number,x:number,y:number,z:number,w:number,h:number,d:number) {
    object.position.set(x,y,z);object.scale.set(w,h,d);object.updateMatrix()
    fixtures[index].push(object.matrix.clone())
  }
  for(const [i,z] of [-180,-170.5,-161,-151.5,-142,-132.5].entries()) {
    const x=15.9+.27*Math.sin(i*.9),y=rearCourtHeight(x,z)
    place(0,x,y+.12,z,2.65,.24,3.12)
    place(2,x,y+.245,z,2.38,.018,2.84)
    place(1,x-1.15,y+.31,z,.46,.13,3.16)
    solids.push({minX:x-1.38,maxX:x+1.33,minZ:z-1.58,maxZ:z+1.58})
    tree(x,z,5.4+.48*Math.sin(i*2),188+i)
  }
  for(const [i,mat] of [stone,wood,soil].entries()) {
    const mesh=new THREE.InstancedMesh(cube,mat,fixtures[i].length)
    fixtures[i].forEach((m,j)=>mesh.setMatrixAt(j,m))
    mesh.castShadow=mesh.receiveShadow=true;mesh.name=['院内树池石边','临树木座沿','院内种植土'][i]
    mesh.computeBoundingSphere();group.add(mesh)
  }
  return solids
}
