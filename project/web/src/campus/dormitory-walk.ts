import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Footprint } from '../movement.ts'
import { exteriorTexture } from './exterior-finishes.ts'
import type { TreeHabit } from './planting.ts'
import { dormHedges } from './dormitory-plan.ts'

type PlantTree = (x:number,z:number,height:number,seed:number,habit?:TreeHabit)=>void
type XYZ = [number,number,number]

function painted(geometry:THREE.BufferGeometry,paint:number) {
  const pointCount=geometry.getAttribute('position').count, color=new THREE.Color(paint)
  const values=new Float32Array(pointCount*3)
  for(let v=0;v<pointCount;v++) color.toArray(values,v*3)
  geometry.setAttribute('color',new THREE.BufferAttribute(values,3))
  return geometry
}
function tube(a:XYZ,b:XYZ,r:number) {
  const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b)
  const axis=end.clone().sub(start)
  const form=new THREE.CylinderGeometry(r,r,axis.length(),5,1,true)
  form.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP,axis.normalize()))
  start.lerp(end,.5)
  return form.translate(start.x,start.y,start.z)
}

// A parked step-through bicycle, authored in metres along local Z. Build the
// template once and instance it down both edges; no rider or moving hardware.
function bicycleParts() {
  const enamel:THREE.BufferGeometry[]=[],hardware:THREE.BufferGeometry[]=[]
  function add(geometry:THREE.BufferGeometry,paint:number,coloured=false) {
    const batch=coloured?enamel:hardware
    batch.push(painted(geometry,paint))
  }
  function bar(a:XYZ,b:XYZ,r:number,color:number,coloured=false) {
    add(tube(a,b,r),color,coloured)
  }
  const metal=0x8d999b,rubber=0x343532
  for(const z of [-.515,.515]) {
    for(const [radius,section,color] of [[.319,.028,rubber],[.292,.012,metal]]) {
      add(new THREE.TorusGeometry(radius,section,5,24).rotateY(Math.PI/2).translate(0,.348,z),color)
    }
    for(let i=0;i<5;i++){
      const theta=i*Math.PI/5,dy=.285*Math.cos(theta),dz=.285*Math.sin(theta)
      bar([0,.348-dy,z-dz],[0,.348+dy,z+dz],.0062,metal)
    }
  }
  const crank:XYZ=[0,.34,-.095],seat:XYZ=[0,.80,-.24],head:XYZ=[0,.86,.37]
  for(const side of [-.05,.05]){
    bar([side,.348,-.515],crank,.017,0xffffff,true)
    bar([side,.348,-.515],seat,.012,0xffffff,true)
    bar([side,.348,.515],head,.019,0xffffff,true)
  }
  bar(crank,seat,.031,0xffffff,true)
  bar(crank,[0,.65,.32],.041,0xffffff,true)
  bar([0,.65,.32],head,.030,0xffffff,true)
  bar([0,.52,-.15],[0,.74,.34],.021,0xffffff,true)
  bar(seat,[0,.91,-.265],.020,metal)
  add(new THREE.SphereGeometry(1,10,6).scale(.104,.040,.134).translate(0,.91,-.27),rubber)
  bar(head,[0,1.00,.32],.020,metal)
  for(const side of [-1,1]){
    bar([0,1.00,.32],[side*.205,1.015,.265],.015,metal)
    bar([side*.20,1.015,.265],[side*.253,1.015,.253],.024,rubber)
    bar([side*.015,.34,-.095],[side*.072,.34+side*.105,-.095],.014,metal)
    add(new THREE.BoxGeometry(.091,.025,.065).translate(side*.095,.34+side*.105,-.095),rubber)
    bar([side*.13,.72,.465],[side*.16,.91,.50],.009,metal)
    bar([side*.13,.72,.68],[side*.16,.91,.73],.009,metal)
    bar([side*.16,.91,.50],[side*.16,.91,.73],.012,metal)
    bar([side*.13,.72,.465],[side*.13,.72,.68],.008,metal)
  }
  for(const z of [.50,.73])bar([-.16,.91,z],[.16,.91,z],.010,metal)
  for(const x of [-.11,-.04,.04,.11]) bar([x,.73,.68],[x,.905,.73],.007,metal)
  bar([0,.35,-.16],[-.14,.035,-.24],.012,metal)
  return [mergeGeometries(enamel)!,mergeGeometries(hardware)!]
}

// The left foreground of C048 reads as covered two-wheelers: chunky hubs,
// wide saddle, step-board and bodywork. Silhouettes and finishes are inferred.
function coveredTwoWheeler() {
  const parts:THREE.BufferGeometry[]=[]
  function add(geometry:THREE.BufferGeometry,paint:number){parts.push(painted(geometry,paint))}
  function shell(x:number,y:number,z:number,rx:number,ry:number,rz:number,tilt:number,paint:number){
    add(new THREE.SphereGeometry(1,10,6).scale(rx,ry,rz).rotateX(tilt).translate(x,y,z),paint)
  }
  const rubber=0x303432,body=0x4c5657,trim=0xb6b5a9,metal=0x889596
  for(const z of [-.51,.55]){
    add(new THREE.TorusGeometry(.178,.058,6,18).rotateY(Math.PI/2).translate(0,.236,z),rubber)
    add(new THREE.CylinderGeometry(.144,.144,.092,12).rotateZ(Math.PI/2).translate(0,.236,z),metal)
    shell(0,.426,z,.088,.059,.232,0,body)
  }
  shell(0,.488,-.40,.206,.159,.401,.06,body)
  for(const side of [-1,1]){
    shell(side*.158,.487,-.40,.050,.089,.312,.025,trim)
    add(tube([side*.064,.235,.55],[side*.064,.721,.387],.033),metal)
    add(tube([0,.92,.345],[side*.222,.909,.263],.022),metal)
    add(tube([side*.187,.917,.277],[side*.245,.905,.262],.030),rubber)
  }
  shell(0,.652,-.366,.200,.080,.338,-.05,rubber)
  shell(0,.303,.037,.185,.065,.312,0,trim)
  shell(0,.352,.038,.177,.023,.276,0,rubber)
  shell(0,.555,.384,.171,.239,.116,-.28,body)
  shell(0,.685,.472,.134,.107,.047,-.22,trim)
  add(tube([0,.61,.401],[0,.92,.326],.032),body)
  shell(0,.908,.342,.151,.079,.084,-.12,body)
  shell(0,.920,.407,.089,.040,.019,-.20,0xc7c9bb)
  add(tube([0,.35,-.20],[-.14,.012,-.30],.016),metal)
  return mergeGeometries(parts)!
}

export function addDormitoryWalk(group:THREE.Group,tree:PlantTree):Footprint[] {
  const solids:Footprint[]=[], transform=new THREE.Object3D()
  const positions:{x:number;z:number;yaw:number;tone:number;covered:boolean}[]=[]
  const colors=[0x4688a9,0x509fbc,0x6aa8bd,0x638b9e,0x689eb9,0xba8191,0x586258]
  for (const [side,stations] of [
    [-1,[135.6,136.7,139,142.6,143.6,163.9,166.2,167.4,169.6,173.0,174.5,178.8,181.1,182.1,184.4,186.2,188.3,190.2,191.5,193.0]],
    [1,[139.8,143.2,144.6,146.7,169.1,170.7,173.4,175.0,176.1,177.2,181.2,182.8,185.1,188.1,190.0,191.6,193.3]],
  ] as const) {
    for(const [i,x] of stations.entries()) {
      const z=-275.4+side*(3.24+.21*Math.sin(i*1.83)),yaw=(side>0?Math.PI:0)+.27*Math.sin(i*3.5+side)
      const covered=side>0 && x>=173.4 && x!==176.1 && x!==182.8
      positions.push({x,z,yaw,covered,tone:colors[(i+(side<0?0:4))%colors.length]})
      // The handlebar and wheels set the plan envelope, projected at its parked yaw.
      const hw=.255*Math.abs(Math.cos(yaw))+.855*Math.abs(Math.sin(yaw))
      const hd=.855*Math.abs(Math.cos(yaw))+.255*Math.abs(Math.sin(yaw))
      solids.push({minX:x-hw,maxX:x+hw,minZ:z-hd,maxZ:z+hd})
    }
  }
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.60,metalness:.17})
  const templates=[...bicycleParts(),coveredTwoWheeler()]
  const names=['彩漆车架','车轮、脚撑与车篮','深色车身、脚踏板和长座垫']
  for(const [part,geometry] of templates.entries()) {
    const members=positions.filter(bike=>bike.covered===(part===2))
    const row=new THREE.InstancedMesh(geometry,material,members.length)
    const centre=new THREE.Vector3(162,0,-275.4), tint=new THREE.Color()
    row.position.copy(centre)
    for(const [i,bike] of members.entries()) {
      transform.position.set(bike.x-centre.x,.027,bike.z-centre.z)
      transform.rotation.set(0,bike.yaw,0)
      // Both wheel bottoms coincide with the finished pavement surface.
      transform.updateMatrix()
      row.setMatrixAt(i,transform.matrix)
      if(part===0) row.setColorAt(i,tint.setHex(bike.tone))
    }
    row.name='C048 单车巷 · '+names[part]
    row.castShadow=row.receiveShadow=true
    row.computeBoundingSphere()
    group.add(row)
  }
  // The two clipped hedge runs are individually recorded in OSM; the open
  // space between them preserves the view into the folded courtyard.
  const hedgeShape=new THREE.SphereGeometry(1,14,9)
  const v=hedgeShape.getAttribute('position')
  for(let i=0;i<v.count;i++){
    const round=(f:number)=>Math.sign(f)*Math.abs(f)**.55
    v.setXYZ(i,round(v.getX(i)),round(v.getY(i)),round(v.getZ(i)))
  }
  hedgeShape.computeVertexNormals()
  const hedge=new THREE.InstancedMesh(hedgeShape,new THREE.MeshStandardMaterial({
    map:exteriorTexture('clippedHedge'),color:0xc5d2a9,roughness:.91,
  }),20)
  let index=0
  for(const [[ax,az],[bx,bz]] of dormHedges) {
    const pitch=(bx-ax)/10
    for(let k=0;k<10;k++){
      const t=(k+.5)/10,h=.82+.10*Math.sin(1.7*k)
      transform.position.set(ax+(bx-ax)*t,h*.47,az+(bz-az)*t)
      transform.rotation.set(0,.035*Math.sin(1.4*k),0)
      transform.scale.set(pitch*.55,h*.54,.59)
      transform.updateMatrix()
      hedge.setMatrixAt(index++,transform.matrix)
    }
    solids.push({minX:ax,maxX:bx,minZ:Math.min(az,bz)-.57,maxZ:Math.max(az,bz)+.57})
  }
  hedge.name='9 号宿舍 · 两段有定位的绿篱'
  hedge.castShadow=hedge.receiveShadow=true
  hedge.computeBoundingSphere();group.add(hedge)
  for(const [i,x] of [124.4,133.2,145.6,157.4,170.2,182.2,189.2].entries())
    tree(x,-355.02-(x-122.9)*.0135,6.85+.64*Math.sin(i*1.8),411+i,'columnar')
  for(const [i,[x,z,h]] of [[153.5,-292.1,7.5],[161.8,-307.2,8.2],[150.4,-311,7.3],
    [110.8,-268.9,7.2],[128.6,-270.8,4.8],[147.4,-269.5,5.5],[162.4,-266.4,6.2],
    [111.3,-320,7.8],[111.8,-337,7],[125,-264.4,6.9]].entries())
    tree(x,z,h,541+i,i%3===0?'columnar':'sapling')
  // C048–051 shows mature crowns against the far red/cream frontage.
  // Preserve the cut across the site road and leave both gables in view.
  for(const [i,[x,z,h]] of [[110.7,-281.1,8.3],[110.8,-266.1,8.6],[125.4,-270.4,7.3],
    [123.3,-282.9,6.7],[147.5,-284.7,7.8],[152.6,-267.7,6.9]].entries())
    tree(x,z,h,563+i)
  return solids
}
