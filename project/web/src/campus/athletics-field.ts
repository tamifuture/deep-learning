import * as THREE from 'three'
import type { Footprint } from '../movement.ts'
import { touchesWater, type SitePoint } from './site-plan.ts'
import { athleticsTerraceToe } from './athletics-stands.ts'

// OSM way 1057853986, same WGS84 to local XZ registration as M003.
// © OpenStreetMap contributors, ODbL 1.0. The ring describes the grass, not a lane or stands.
export const athleticsPitch: SitePoint[] = [
  [245.2,-236.7],[243.2,-228.7],[243,-138.2],[245.2,-127.8],
  [312.3,-127.8],[314.3,-134.8],[315,-227.2],[313.1,-236.7],
]
const cx=279, north=-224.2, south=-140, inner=36.5, laneWidth=1.22, laneCount=8
const outer=inner+laneCount*laneWidth

function arc(x:number,z:number,r:number,start:number,end:number,segments:number):SitePoint[] {
  return Array.from({length:segments+1},(_,i)=>{
    const angle=start+(end-start)*i/segments
    return [x+r*Math.cos(angle),z+r*Math.sin(angle)]
  })
}
function oval(radius:number):SitePoint[] {
  return [...arc(cx,south,radius,0,Math.PI,64), ...arc(cx,north,radius,Math.PI,2*Math.PI,64)]
}
const toeX=athleticsTerraceToe.map(p=>p[0]), toeZ=athleticsTerraceToe.map(p=>p[1])
const siteBounds={minX:Math.min(...toeX),maxX:Math.max(...toeX),minZ:Math.min(...toeZ),maxZ:Math.max(...toeZ)}

export function athleticsLocation(x:number,z:number):string|undefined {
  if(x<siteBounds.minX || x>siteBounds.maxX || z<siteBounds.minZ || z>siteBounds.maxZ) return
  if(touchesWater(athleticsPitch,x,z,0)) return '田径场足球场'
  const d=Math.hypot(x-cx,z-THREE.MathUtils.clamp(z,north,south))
  if(d>=inner && d<=outer) return '田径跑道'
  if(touchesWater(athleticsTerraceToe,x,z,0)) return d<inner ? '田径场内场' : '田径场外侧缓冲区'
}

function surfaceBatch(painted=false) {
  const positions:number[]=[], uvs:number[]=[], tints:number[]=[], indices:number[]=[], offsets:number[]=[]
  function vertex([x,z]:SitePoint,y:number,tint:THREE.Color,ox=0,oz=0) {
    positions.push(x,y,z)
    uvs.push(x,-z)
    tints.push(tint.r,tint.g,tint.b)
    if(painted) offsets.push(ox,oz)
  }
  function triangle(a:number,b:number,c:number) {
    const ax=positions[a*3],az=positions[a*3+2]
    const cross=(positions[b*3+2]-az)*(positions[c*3]-ax)-(positions[b*3]-ax)*(positions[c*3+2]-az)
    if(Math.abs(cross)>1e-9) indices.push(a,cross>0?b:c,cross>0?c:b)
  }
  function fill(ring:SitePoint[],y:number,color:number) {
    const base=positions.length/3, tint=new THREE.Color(color)
    for(const point of ring) vertex(point,y,tint)
    const faces=THREE.ShapeUtils.triangulateShape(ring.map(([x,z])=>new THREE.Vector2(x,-z)),[])
    for(const [a,b,c] of faces) triangle(base+a,base+b,base+c)
  }
  function band(left:SitePoint[],right:SitePoint[],y:number,color:number,closed=true) {
    const base=positions.length/3,tint=new THREE.Color(color)
    for(let i=0;i<left.length;i++){
      const dx=(left[i][0]-right[i][0])*.5,dz=(left[i][1]-right[i][1])*.5
      vertex(left[i],y,tint,dx,dz)
      vertex(right[i],y,tint,-dx,-dz)
    }
    for(let i=0;i<(closed?left.length:left.length-1);i++){
      const a=base+2*i, b=base+2*((i+1)%left.length)
      triangle(a,b,a+1)
      triangle(b,b+1,a+1)
    }
  }
  function line(points:SitePoint[],width:number,y:number,color:number,closed=false) {
    const left:SitePoint[]=[],right:SitePoint[]=[]
    const normal=(a:SitePoint,b:SitePoint)=>new THREE.Vector2(a[1]-b[1],b[0]-a[0]).normalize()
    for(let i=0;i<points.length;i++){
      const a=points[i?i-1:closed?points.length-1:0],b=points[i]
      const c=points[i<points.length-1?i+1:closed?0:i]
      const n1=normal(a,b),n2=normal(b,c),n=n1.clone().add(n2).normalize()
      const w=.5*width/Math.max(.40,n.dot(i===points.length-1?n1:n2))
      left.push([b[0]+n.x*w,b[1]+n.y*w])
      right.push([b[0]-n.x*w,b[1]-n.y*w])
    }
    band(left,right,y,color,closed)
  }
  function finish(group:THREE.Group,material:THREE.Material,name:string) {
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new THREE.Float32BufferAttribute(tints,3))
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
    if(painted) g.setAttribute('paintOffset',new THREE.Float32BufferAttribute(offsets,2))
    const normals=new Float32Array(positions.length)
    for(let i=1;i<normals.length;i+=3) normals[i]=1
    g.setAttribute('normal',new THREE.BufferAttribute(normals,3))
    g.setIndex(indices)
    g.computeBoundingSphere()
    const mesh=new THREE.Mesh(g,material)
    mesh.name=name
    mesh.receiveShadow=true
    group.add(mesh)
  }
  return { fill,band,line,finish }
}

// Fine rubber granules / turf blades are generated locally. World UVs keep the
// grain scale steady across the straight, bend and start/finish joins.
function surfaceMaterial(grass:boolean) {
  const n=128, p=new Uint8Array(n*n*4)
  let state=grass?78197:32003
  function random(){state=(Math.imul(1664525,state)+1013904223)>>>0; return state/4294967296}
  for(let i=0;i<p.length;i+=4){
    const v=Math.round(202+42*random())
    p.set([v,v,v,255],i)
  }
  for(let j=0;j<2400;j++){
    const x=Math.floor(n*random()),z=Math.floor(n*random()), v=Math.round(161+92*random())
    for(let k=0;k<(grass?4:2);k++){
      const idx=4*(((z+k)&127)*n+((x+(grass?k>>1:0))&127))
      p[idx]=p[idx+1]=p[idx+2]=v
    }
  }
  const map=new THREE.DataTexture(p,n,n)
  map.colorSpace=THREE.SRGBColorSpace
  map.wrapS=map.wrapT=THREE.RepeatWrapping
  map.repeat.setScalar(grass?1.05:1.45)
  map.minFilter=THREE.LinearMipmapLinearFilter; map.magFilter=THREE.LinearFilter
  map.generateMipmaps=true; map.anisotropy=4; map.needsUpdate=true
  return new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:grass?.89:.74})
}

function clippedAtX(ring:SitePoint[],x:number,keepRight:boolean):SitePoint[] {
  const clipped:SitePoint[]=[]
  for(let i=0;i<ring.length;i++){
    const a=ring[(i+ring.length-1)%ring.length], b=ring[i]
    const insideA=keepRight?a[0]>=x:a[0]<=x, insideB=keepRight?b[0]>=x:b[0]<=x
    if(insideA!==insideB) clipped.push([x,a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])])
    if(insideB) clipped.push(b)
  }
  return clipped
}

const fieldX=278.9, fieldNorth=-234.5, fieldSouth=-129.8, fieldHalfWidth=33.25

function drawPitch(turf:ReturnType<typeof surfaceBatch>,chalk:ReturnType<typeof surfaceBatch>) {
  for(let i=0;i<10;i++){
    const start=242.9+i*7.23
    const stripe=clippedAtX(clippedAtX(athleticsPitch,start,true),start+7.23,false)
    turf.fill(stripe,.050,i%2?0x628549:0x5d8146)
  }
  const [l,r,m]=[fieldX-fieldHalfWidth,fieldX+fieldHalfWidth,(fieldNorth+fieldSouth)/2]
  const white=0xf0efdb, y=.064
  const line=(p:SitePoint[],closed=false)=>chalk.line(p,.113,y,white,closed)
  line([[l,fieldNorth],[r,fieldNorth],[r,fieldSouth],[l,fieldSouth]],true)
  line([[l,m],[r,m]])
  line(arc(fieldX,m,9.15,0,Math.PI*2,64).slice(0,-1),true)
  chalk.fill(arc(fieldX,m,.16,0,Math.PI*2,12).slice(0,-1),y,white)
  for(const [z,sign] of [[fieldNorth,1],[fieldSouth,-1]]){
    for(const [half,depth] of [[20.16,16.5],[9.16,5.5]])
      line([[fieldX-half,z],[fieldX-half,z+sign*depth],[fieldX+half,z+sign*depth],[fieldX+half,z]])
    const penaltyZ=z+sign*11, a=Math.asin(5.5/9.15)
    line(arc(fieldX,penaltyZ,9.15,sign*a,sign*(Math.PI-a),32))
    chalk.fill(arc(fieldX,penaltyZ,.145,0,Math.PI*2,12).slice(0,-1),y,white)
    line(arc(l,z,1,0,sign*Math.PI/2,12))
    line(arc(r,z,1,Math.PI,Math.PI-sign*Math.PI/2,12))
  }
  // Two small green sectors separated by a strip of red are visible in A37.
  turf.fill([[251.9,-120.1],[275.8,-120],[275.3,-114.8],[272.2,-106.8],[264,-111.6],[256.5,-117.3]],.047,0x8b8f59)
  turf.fill([[280.5,-120],[305.3,-120.8],[298.0,-115.5],[286,-106.6],[282.4,-113.1]],.047,0x8e915e)
}

function drawTrack(rubber:ReturnType<typeof surfaceBatch>,paint:ReturnType<typeof surfaceBatch>) {
  // Extend the visible shoulder 25 cm under the actual terrace toes. Reuse the
  // same irregular outline so the room between a bend and a stand is paved.
  const shoulder=athleticsTerraceToe.map(([x,z]):SitePoint=>{
    const dx=x-cx,dz=z-(north+south)*.5,len=Math.hypot(dx,dz)
    return [x+.25*dx/len,z+.25*dz/len]
  })
  rubber.fill(shoulder,.031,0xc27865)
  for(let lane=0;lane<laneCount;lane++){
    const r=inner+laneWidth*lane
    rubber.band(oval(r),oval(r+laneWidth),.042,lane%2?0xbd705e:0xc17461)
  }
  const y=.060, white=0xe6cfc1, sprint=0xdbb8a8, finish=-143.5
  for(let lane=0;lane<=laneCount;lane++){
    const r=inner+laneWidth*lane
    paint.band(oval(r-.038),oval(r+.038),y,white)
    const x=cx-r
    paint.line([[x,-256],[x,north]],.068,y,sprint)
    paint.line([[x,south],[x,-109]],.068,y,sprint)
  }
  paint.line([[cx-outer,finish],[cx-inner,finish]],.105,y,white)
  // A modelled stagger for the local start marks: longer-radius lanes
  // start progressively farther around the south bend. No certified distances.
  for(let lane=1;lane<laneCount;lane++){
    const r=inner+laneWidth*lane, advance=2*Math.PI*laneWidth*lane-(south-finish)
    const theta=Math.PI-advance/(r+laneWidth/2)
    const point=(radius:number):SitePoint=>[cx+radius*Math.cos(theta),south+radius*Math.sin(theta)]
    paint.line([point(r),point(r+laneWidth)],.095,y,white)
  }
}

function addEquipment(group:THREE.Group) {
  const obstacles:Footprint[]=[], rods:THREE.Matrix4[]=[], net:number[]=[]
  const up=new THREE.Vector3(0,1,0), stamp=new THREE.Object3D()
  function rod(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number,r:number){
    const delta=new THREE.Vector3(x2-x1,y2-y1,z2-z1)
    stamp.position.set((x1+x2)/2,(y1+y2)/2,(z1+z2)/2)
    stamp.scale.set(r,delta.length(),r)
    stamp.quaternion.setFromUnitVectors(up,delta.normalize())
    stamp.updateMatrix()
    rods.push(stamp.matrix.clone())
  }
  for(const [z,direction] of [[fieldNorth,-1],[fieldSouth,1]]){
    const l=fieldX-3.66,r=fieldX+3.66,back=z+direction*1.78,h=2.49,slope=1.88
    rod(l,h,z,r,h,z,.057)
    rod(l,slope,back,r,slope,back,.034)
    for(const x of [l,r]){
      rod(x,.05,z,x,h,z,.057)
      rod(x,.05,back,x,slope,back,.036)
      rod(x,h,z,x,slope,back,.035)
      obstacles.push({minX:x-.057,maxX:x+.057,minZ:Math.min(z,back)-.05,maxZ:Math.max(z,back)+.05})
      for(let i=1;i<10;i++){
        const t=i/10
        net.push(x,.06+t*(h-.06),z, x,.06+t*(slope-.06),back)
      }
      for(let i=1;i<8;i++){
        const t=i/8
        net.push(x,.06,z+(back-z)*t,x,h+(slope-h)*t,z+(back-z)*t)
      }
    }
    obstacles.push({minX:l,maxX:r,minZ:back-.035,maxZ:back+.035})
    for(let i=0;i<=34;i++){
      const x=l+(r-l)*i/34
      net.push(x,.06,back,x,slope,back, x,slope,back,x,h,z)
    }
    for(let i=1;i<=10;i++) net.push(l,.06+(slope-.06)*i/10,back,r,.06+(slope-.06)*i/10,back)
    for(let i=1;i<8;i++) net.push(l,h+(slope-h)*i/8,z+(back-z)*i/8,r,h+(slope-h)*i/8,z+(back-z)*i/8)
  }
  const frames=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,10),
    new THREE.MeshStandardMaterial({color:0xe6e6db,metalness:.25,roughness:.52}),rods.length)
  rods.forEach((m,i)=>frames.setMatrixAt(i,m))
  frames.name='田径场足球门框'; frames.castShadow=frames.receiveShadow=true; frames.computeBoundingSphere()
  const netGeo=new THREE.BufferGeometry()
  netGeo.setAttribute('position',new THREE.Float32BufferAttribute(net,3))
  const nets=new THREE.LineSegments(netGeo,new THREE.LineBasicMaterial({color:0xd8d9c4,transparent:true,opacity:.60,depthWrite:false}))
  nets.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float netDepth;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n netDepth = -mvPosition.z;')
    shader.fragmentShader='varying float netDepth;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.a *= pow(clamp(65.0/max(1.0,netDepth),0.10,1.0),2.0);')
  }
  nets.name='足球门侧网、顶网及后网'
  group.add(frames,nets)

  // The two blue-topped pieces occur in A37 and overhead imagery. Their map
  // outlines carry no equipment name. Layer heights and soft covers are estimated.
  const matPieces:[THREE.Matrix4,THREE.Color][]=[]
  for(const [x,z,w,d,h] of [[278.1,-242.7,6.0,4.2,.57],[297.5,-248.4,8.8,7.0,.73]]){
    for(const [y,ht,tint,inset] of [[h*.13,h*.26,0x3f6273,0],[h*.64,h*.76,0x477f9f,.06],[h+.03,.075,0x739cac,.03]]){
      stamp.rotation.set(0,0,0)
      stamp.position.set(x,y,z)
      stamp.scale.set(w-inset,ht,d-inset)
      stamp.updateMatrix()
      matPieces.push([stamp.matrix.clone(),new THREE.Color(tint)])
    }
    obstacles.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2})
  }
  const mats=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.80}),matPieces.length)
  matPieces.forEach(([matrix,color],i)=>{mats.setMatrixAt(i,matrix);mats.setColorAt(i,color)})
  mats.name='A37 北端两组蓝色设施 · 用途与高度待核'
  mats.castShadow=mats.receiveShadow=true
  mats.computeBoundingSphere()
  group.add(mats)
  return obstacles
}

/** The ground-level markings keep their model width. From the high layout camera
 * their 7–11 cm widths project to fractions of a pixel, so draw a wider footprint
 * with proportionally less coverage to avoid dotted curves. */
function paintMaterial() {
  const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.83,transparent:true,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
  const viewport=new THREE.Vector4(0,0,1280,720)
  m.onBeforeRender=renderer=>{renderer.getCurrentViewport(viewport)}
  m.onBeforeCompile=shader=>{
    shader.uniforms.paintViewport={value:viewport}
    shader.vertexShader='attribute vec2 paintOffset; uniform vec4 paintViewport; varying float paintCoverage;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        paintCoverage=1.0;
        if (dot(paintOffset,paintOffset)>0.0 && abs(cameraPosition.y)>12.0) {
          vec3 centre=position-vec3(paintOffset.x,0.,paintOffset.y);
          vec4 c=projectionMatrix*modelViewMatrix*vec4(centre,1.);
          vec4 e=projectionMatrix*modelViewMatrix*vec4(position,1.);
          vec2 tangent=normalize(vec2(-paintOffset.y,paintOffset.x));
          vec4 t=projectionMatrix*modelViewMatrix*vec4(centre+vec3(tangent.x,0.,tangent.y),1.);
          vec2 px=.5*paintViewport.zw;
          vec2 dir=(t.xy/t.w-c.xy/c.w)*px;
          vec2 normal=vec2(-dir.y,dir.x)/max(.0001,length(dir));
          float halfPixel=abs(dot((e.xy/e.w-c.xy/c.w)*px,normal));
          float maxScale=1.+7.*smoothstep(12.,68.,abs(cameraPosition.y));
          float scale=clamp(.79/max(.001,halfPixel),1.,maxScale);
          transformed.xz+=paintOffset*(scale-1.);
          paintCoverage=pow(1./scale,.78);
        }`)
    shader.fragmentShader='varying float paintCoverage;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.a *= paintCoverage;')
  }
  return m
}

/** All horizontal surfaces are at ground level and crossed by the normal walker. */
export function addAthleticsField(group:THREE.Group):Footprint[] {
  const field=new THREE.Group(), rubber=surfaceBatch(),turf=surfaceBatch(),paint=surfaceBatch(true)
  field.name='玉泉东院田径场 · 跑道与足球内场'
  drawTrack(rubber,paint)
  drawPitch(turf,paint)
  rubber.finish(field,surfaceMaterial(false),'田径跑道与红色缓冲地')
  turf.finish(field,surfaceMaterial(true),'OSM 足球草坪与南弯草地')
  paint.finish(field,paintMaterial(),'跑道分道线与足球场划线')
  const obstacles=addEquipment(field)
  group.add(field)
  return obstacles
}
