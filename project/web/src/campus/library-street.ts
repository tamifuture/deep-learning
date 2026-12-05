import * as THREE from 'three'
import type { Footprint } from '../movement.ts'
import { mappedRoads, mappedTreeRows } from './mapped-context.ts'
import { pineFoliage } from './pine-needles.ts'
import { exteriorTexture } from './exterior-finishes.ts'
import type { SitePoint } from './site-plan.ts'

type Vertex=[number,number,number]
const mainRoof=19.8, middleRoof=22.3, westRoof=24.6

/** C114–117.7 shows the higher west block and a recessed glass joint beside
 * the long north wall. The registered parts are 1263980803 and 1263980802.
 * Heights, glazing depths and window modules are model estimates. */
export function addLibraryNorthWing(group:THREE.Group,ring:SitePoint[]) {
  const surfaces=[{p:[] as number[],c:[] as number[],index:[] as number[]},
    {p:[] as number[],c:[] as number[],index:[] as number[]}]
  const tint=new THREE.Color()
  function face(vertices:Vertex[],tone:number,glazed=false) {
    const mesh=surfaces[glazed?1:0],n=mesh.p.length/3
    tint.setHex(tone)
    for(const vertex of vertices) { mesh.p.push(...vertex);mesh.c.push(tint.r,tint.g,tint.b) }
    mesh.index.push(n,n+1,n+2)
    if(vertices.length===4) mesh.index.push(n,n+2,n+3)
  }
  const reds=[0xaf7969,0xab7565,0xab7363]
  const sill=0xa69283, reveal=0x80685d,metal=0x53646b
  const glass=[0x8498a0,0x70868f,0x87969b,0x697e89,0x91a1a2]

  // Build closed raised volumes from the old roof up. Their footprints
  // include the parts hidden by the overlapping west/middle blocks.
  function roofPart(contour:SitePoint[],h:number,northSides:number[]) {
    for(const tri of THREE.ShapeUtils.triangulateShape(contour.map(([x,z])=>new THREE.Vector2(x,-z)),[]))
      face(tri.map(i=>[contour[i][0],h,contour[i][1]]),0xaca89b)
    for(const [i,[ax,az]] of contour.entries()) {
      if(northSides.includes(i)) continue
      const [bx,bz]=contour[(i+1)%contour.length]
      const band=(low:number,top:number,color:number)=>face([[ax,low,az],[bx,low,bz],[bx,top,bz],[ax,top,az]],color)
      band(mainRoof,h-.50,reds[1]);band(h-.50,h-.34,0xc0a998);band(h-.34,h,reds[0])
    }
  }
  roofPart([ring[0],ring[1],ring[2],ring[13],ring[14],ring[15],...ring.slice(16)],westRoof,[0,1])
  // Preserve the intermediate nodes where the visible north recess starts
  // and ends. Its custom glazing supplies the wall of this one roof edge.
  const middle:SitePoint[]=[[-181.5,91.6],ring[2],ring[3],[-145.7,91.9],[-146.1,144.7],
    ring[12],ring[13],[-181.9,144.4]]
  roofPart(middle,middleRoof,[1])

  for(let i=0;i<=6;i++) {
    const [ax,az]=ring[i],[bx,bz]=ring[i+1],length=Math.hypot(bx-ax,bz-az)
    const tx=(bx-ax)/length,tz=(bz-az)/length
    const point=(s:number,y:number,d:number):Vertex=>[ax+s*tx+d*tz,y,az+s*tz-d*tx]
    const rect=(a:number,b:number,low:number,high:number,d:number,tone:number,glazed=false)=>
      face([point(a,low,d),point(b,low,d),point(b,high,d),point(a,high,d)],tone,glazed)
    const height=i<=1?westRoof:i===2?middleRoof:mainRoof
    // The return of the projecting west block reads as a solid red wall
    // from the east. The short returns near the double-tower entrance are
    // also visually subordinate to the north-facing window fields.
    if([1,3,5,6].includes(i)) {
      rect(0,length,0,height,0,reds[i%3])
      for(let y=.7;y<height-.2;y+=3.9) rect(0,length,y,y+.048,.006,sill)
      continue
    }
    let start=0
    if(i===2) {
      // Tall blue-grey glazing between the high wing and the intermediate
      // block. The use of the space behind it is unknown.
      start=4.3
      rect(0,start,0,height,-.12,metal)
      for(let col=0;col<2;col++) for(let row=0;row<11;row++) {
        const dx=start/2,dy=(height-.55)/11
        rect(dx*col+.04,dx*(col+1)-.04,.25+row*dy,.25+(row+1)*dy-.08,-.07,
          glass[(col+Math.floor(row/2))%5],true)
      }
      rect(0,start,height-.20,height,0,0xa5aea8)
    }
    const margin=i===0?2.75:i===4?1.35:.52, count=i===0?7:i===4?15:4
    const pitch=(length-start-2*margin)/count
    rect(start,start+margin,0,height,0,reds[0]);rect(length-margin,length,0,height,0,reds[0])
    const w=pitch*(i===0?.59:.55),top=height-1.22,foot=.80,recess=-.36
    rect(start+margin,length-margin,0,foot,0,0x98877a)
    rect(start+margin,length-margin,top,height,0,reds[0])
    for(let bay=0;bay<count;bay++) {
      const left=start+margin+bay*pitch, right=left+pitch
      const lo=left+(pitch-w)/2,hi=right-(pitch-w)/2
      const tone=reds[bay%3]
      rect(left,lo,foot,top,0,tone);rect(hi,right,foot,top,0,tone)
      for(const s of [lo,hi]) face([point(s,foot,0),point(s,top,0),point(s,top,recess),point(s,foot,recess)],reveal)
      face([point(lo,foot,0),point(hi,foot,0),point(hi,foot,recess),point(lo,foot,recess)],sill)
      rect(lo,hi,foot,top,recess-.02,metal)
      for(let floor=0;floor<5;floor++) {
        const dy=(top-foot)/5,y=foot+floor*dy,frameY=y+dy*.72
        for(let half=0;half<2;half++) {
          const a=lo+half*w/2+.048,b=lo+(half+1)*w/2-.048
          rect(a,b,y+.16,frameY-.04,recess,glass[(bay+2*floor+half)%5],true)
          rect(a,b,frameY+.03,y+dy-.16,recess,glass[(bay+floor+2)%5],true)
        }
        rect(lo,hi,y+dy-.15,y+dy-.06,recess+.035,0x8e8479)
      }
      // Subtle horizontal masonry courses continue across the window piers;
      // let their actual relief receive light rather than painting shadows.
      for(let y=3.8;y<top;y+=4.30) {
        rect(left,lo,y,y+.045,.008,sill);rect(hi,right,y,y+.045,.008,sill)
      }
    }
    rect(0,length,height-.26,height-.17,.012,0xc1a896)
  }

  for(const [i,data] of surfaces.entries()) {
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.p,3))
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(data.c,3))
    geometry.setIndex(data.index);geometry.computeVertexNormals();geometry.computeBoundingSphere()
    const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,
      roughness:i?.36:.86,metalness:i?.18:0,emissive:i?0x223038:0,emissiveIntensity:.22})
    const mesh=new THREE.Mesh(geometry,material)
    mesh.name=i?'C116 图书馆北墙 · 竖窗与凹入玻璃带':'C116 图书馆西高翼与北侧红墙'
    mesh.castShadow=i===0;mesh.receiveShadow=true;group.add(mesh)
  }
}

function flat(ring:SitePoint[],y:number,material:THREE.Material,name:string) {
  const geometry=new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x,z])=>new THREE.Vector2(x,-z))))
  geometry.rotateX(-Math.PI/2)
  const mesh=new THREE.Mesh(geometry,material)
  mesh.position.y=y;mesh.name=name;mesh.receiveShadow=true
  return mesh
}

/** C116 ground view and A54/C121 entrance court. Only the path, row axis
 * and wall/road positions are mapped. The specimen trees, lawns and stone
 * are estimated within those constraints. */
export function addLibraryApproach(group:THREE.Group,paving:THREE.MeshStandardMaterial,
    plantTree:(x:number,z:number,h:number,index:number)=>void) {
  const solids:Footprint[]=[]
  const walk=mappedRoads.find(feature=>feature.id===1263980813)!.points
  const lawn=new THREE.MeshStandardMaterial({color:0x7c895b,roughness:.98})
  group.add(flat([walk[5],walk[4],[-104.58,96.55],[-109.6,96.55],[-109.6,96.4],[-114.6,96.4],
    [-114.6,88.8],[-153.2,88.3],[-153.3,91.9],[-166.3,91.8],[-166.3,74.3],[-189.6,74.2],
    [-189.7,79.0],[-213.35,78.85]],.021,paving,'A54 图书馆北沿绕行铺地'))
  // The access opens out between the two M004 gardens. Match the existing
  // apron and mapped footway in front of the entrance, leaving both traversable.
  group.add(flat([[-109.65,97.1],[-103,97.1],[-84,102.3],[-74.4,105],[-56.1,105],
    [-53,104.5],[-51.25,103.1],[-51.4,133.4],[-55.9,131.5],[-74.3,131.4],[-84,134],
    [-103,140.4],[-109.98,140.4]],.028,paving,'A54、C121 图书馆广场侧宽铺面'))

  const row=mappedTreeRows.find(feature=>feature.id===1263980811)!.points
  const trunks:THREE.Matrix4[]=[],trunkTones:number[]=[],sprays:THREE.Matrix4[]=[],sprayTones:number[]=[]
  const stamp=new THREE.Object3D()
  function trunk(a:THREE.Vector3,b:THREE.Vector3,r:number,tone:number) {
    const axis=b.clone().sub(a)
    stamp.position.copy(a).lerp(b,.5);stamp.scale.set(r,axis.length(),r)
    stamp.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP,axis.normalize())
    stamp.updateMatrix();trunks.push(stamp.matrix.clone());trunkTones.push(tone)
  }
  // C114 looks through an avenue before reaching the crossroad. Keep the
  // tree trunks outside the angled roadside bays on 1263691259.
  const approachRoad=mappedRoads.find(r=>r.id===1263691259)!.points
  const a=approachRoad.at(-2)!,b=approachRoad.at(-1)!
  const axisX=(z:number)=>THREE.MathUtils.lerp(a[0],b[0],(z-a[1])/(b[1]-a[1]))
  const paintPositions:number[]=[],paintColors:number[]=[],paintIndices:number[]=[]
  const parkingMaterial=new THREE.MeshStandardMaterial({map:exteriorTexture('asphalt'),roughness:.92})
  for(const side of [-1,1]) {
    for(const [i,baseZ] of [3.5,13.3,23.6,34.5,44].entries()) {
      const z=baseZ+(side>0?1.8:-.6),x=axisX(z)+side*(6.96+.3*Math.sin(i))
      const h=9.6+1.7*Math.sin(i*1.91+side)
      plantTree(x,z,h,381+i*4+side)
      trunk(new THREE.Vector3(x,0,z),new THREE.Vector3(x,1.27,z),h*.0245,0xd3d1bd)
    }
    const near=6.7,far=45,inner=3.53,outer=6.14
    group.add(flat([[axisX(near)+side*inner,near],[axisX(near)+side*outer,near],
      [axisX(far)+side*outer,far],[axisX(far)+side*inner,far]],.027,parkingMaterial,'C114 支路边停车铺面'))
    function stripe(x1:number,z1:number,x2:number,z2:number) {
      const dx=x2-x1,dz=z2-z1,w=.052/Math.hypot(dx,dz)
      const n=paintPositions.length/3,tone=new THREE.Color(side>0?0xbca66b:0xc9c8b9)
      for(const [x,z] of [[x1-dz*w,z1+dx*w],[x2-dz*w,z2+dx*w],[x1+dz*w,z1-dx*w],[x2+dz*w,z2-dx*w]]) {
        paintPositions.push(x,.041,z);paintColors.push(tone.r,tone.g,tone.b)
      }
      paintIndices.push(n,n+1,n+2,n+2,n+1,n+3)
    }
    for(let z=9;z<43;z+=4.7)
      stripe(axisX(z)+side*(inner+.13),z,axisX(z+1.86)+side*(outer-.13),z+1.86)
  }
  const paint=new THREE.BufferGeometry()
  paint.setAttribute('position',new THREE.Float32BufferAttribute(paintPositions,3))
  paint.setAttribute('color',new THREE.Float32BufferAttribute(paintColors,3));paint.setIndex(paintIndices);paint.computeVertexNormals()
  const lines=new THREE.Mesh(paint,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.90,side:THREE.DoubleSide}))
  lines.name='C114 路侧斜列车位线 · 区间估算';lines.receiveShadow=true;group.add(lines)
  function pine(x:number,z:number,h:number,index:number) {
    let seed=index+6411
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    const leanX=(random()-.5)*h*.08,leanZ=(random()-.5)*h*.06
    const p=(y:number)=>new THREE.Vector3(x+leanX*y/h,y,z+leanZ*y/h)
    const r=h*.023
    trunk(p(0),p(1.28),r,0xcac6b5);trunk(p(1.27),p(h*.92),r*.84,0x76644d)
    solids.push({minX:x-r,maxX:x+r,minZ:z-r,maxZ:z+r})
    // The low, pruned pines in C116 reveal part of the window field above
    // them. Whorls of needle sprays keep some sky between their tiered boughs.
    const side=new THREE.Vector3(),axis=new THREE.Vector3(),normal=new THREE.Vector3(),basis=new THREE.Matrix4()
    const tiers=6+index%3, crownBase=.27+.09*random(), openSide=random()*Math.PI*2
    const broad=.85+.37*random()
    function needles(base:THREE.Vector3,yaw:number,rise:number,length:number,width:number,tone:number) {
      axis.set(Math.sin(yaw)*Math.cos(rise),Math.sin(rise),Math.cos(yaw)*Math.cos(rise))
      side.set(Math.cos(yaw),0,-Math.sin(yaw)).applyAxisAngle(axis,(random()-.5)*.92)
      normal.crossVectors(side,axis);stamp.quaternion.setFromRotationMatrix(basis.makeBasis(side,axis,normal))
      stamp.position.copy(base).addScaledVector(axis,length*.47)
      stamp.scale.set(width,length,1)
      stamp.updateMatrix();sprays.push(stamp.matrix.clone());sprayTones.push(tone)
    }
    for(let tier=0;tier<tiers;tier++) {
      const t=tier/tiers,phase=random()*2*Math.PI,n=6+Math.floor(3*random())-(tier===tiers-1?2:0)
      for(let i=0;i<n;i++) {
        const yaw=phase+(i+.36*random())*2*Math.PI/n
        const span=h*(.40-.30*t)*broad*(.74+.42*random())*(1+.16*Math.cos(yaw-openSide))
        const root=p(h*(crownBase+(.97-crownBase)*t+.06*(random()-.5)))
        const outward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw))
        const elbow=root.clone().addScaledVector(outward,span*.56)
        elbow.y+=span*(-.18+.20*t+.11*random())
        const tip=root.clone().addScaledVector(outward,span*.90)
        tip.y=elbow.y+span*(.12+.27*t+.10*random())
        const gauge=h*.008*(1-.69*t)
        trunk(root,elbow,gauge,0x756451);trunk(elbow,tip,gauge*.54,0x7c7059)
        const tone=random()>.5?0xe5ead4:0xcbdbba
        // Pruned boughs carry short lateral fans, with bare wood near the
        // trunk. Each twig has its own axis instead of a single broad leaf.
        for(const s of [-1,1]) {
          const join=elbow.clone().lerp(tip,.13+.39*random())
          const reach=span*(.56+.20*random())
          needles(join,yaw+s*(.48+.36*random()),.22+.30*random()+.19*t,reach,reach*1.06,tone)
        }
        needles(tip,yaw,.52+.23*t,span*.56,span*.53,tone)
      }
    }
  }
  for(let i=0;i<16;i++) {
    const t=(i+.48)/16
    pine(THREE.MathUtils.lerp(row[0][0],row[1][0],t),THREE.MathUtils.lerp(row[0][1],row[1][1],t),
      6.35+.72*Math.sin(1.8*i+.5),i)
  }
  // The tree stands bordering the broad east entrance leave the two lawn
  // islands exposed on the approach. These are indicative plant locations.
  for(const [i,[x,z,h]] of [[-61,100,6.7],[-71,96,7.2],[-62,137,6.7],[-71,140,7.1]].entries())
    pine(x,z,h,50+i)
  const green=pineFoliage()
  const wood=new THREE.MeshStandardMaterial({roughness:.94})
  const batches=[new THREE.InstancedMesh(new THREE.CylinderGeometry(.77,1,1,8),wood,trunks.length),
    new THREE.InstancedMesh(new THREE.PlaneGeometry(),green,sprays.length)]
  for(const [i,mesh] of batches.entries()) {
    const matrices=i?sprays:trunks,tones=i?sprayTones:trunkTones,tint=new THREE.Color()
    matrices.forEach((matrix,j)=>{mesh.setMatrixAt(j,matrix);mesh.setColorAt(j,tint.setHex(tones[j]))})
    mesh.name=i?'C117 图书馆街边松枝':'C117 图书馆街边树干与白涂'
    mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh)
  }

  // Hedges in C116 are clipped individually; retain openings to walk from
  // the street verge onto the pale side apron instead of fencing the walkway.
  const hedgeForm=new THREE.SphereGeometry(1,16,8), hedgeVertices=hedgeForm.getAttribute('position')
  const leafColors:number[]=[]
  for(let j=0;j<hedgeVertices.count;j++) {
    const x=hedgeVertices.getX(j),y=hedgeVertices.getY(j),z=hedgeVertices.getZ(j)
    const fleck=Math.sin(x*39.2+z*18.44)*Math.cos(z*52.3-y*14.1)
    const round=(v:number)=>Math.sign(v)*Math.pow(Math.abs(v),.65)
    hedgeVertices.setXYZ(j,round(x)*(1+.04*fleck),round(y)*(1+.03*fleck),round(z)*(1+.03*fleck))
    const shade=.78+.15*y+.13*fleck
    leafColors.push(shade,shade+.025,shade)
  }
  hedgeForm.setAttribute('color',new THREE.Float32BufferAttribute(leafColors,3));hedgeForm.computeVertexNormals()
  const hedge=new THREE.InstancedMesh(hedgeForm,new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:.88,map:exteriorTexture('clippedHedge')}),32)
  const tint=new THREE.Color()
  const hedgeTips:THREE.Matrix4[]=[]
  for(let i=0;i<32;i++) {
    const t=(i+.5)/32,x=THREE.MathUtils.lerp(row[0][0],row[1][0],t)
    const z=THREE.MathUtils.lerp(row[0][1],row[1][1],t)+1.1,h=.84+.13*Math.sin(i*2.2)
    const rx=1.15+.16*Math.sin(i),rz=.59
    stamp.position.set(x,h*.39,z);stamp.rotation.set(0,.12*Math.sin(i),0);stamp.scale.set(rx,h*.64,rz);stamp.updateMatrix()
    hedge.setMatrixAt(i,stamp.matrix);hedge.setColorAt(i,tint.setHex(i%3?0xd5dcba:0xc5cfb1))
    for(let k=0;k<42;k++) {
      const yaw=k*2.40+i*.87,height=.10+.88*((k*17+i*5)%43)/42
      const radius=Math.pow(1-height**2,.38)
      const cx=Math.cos(yaw),cz=Math.sin(yaw)
      stamp.position.set(x+rx*radius*Math.sign(cx)*Math.pow(Math.abs(cx),.68),h*(.39+.63*height),
        z+rz*radius*Math.sign(cz)*Math.pow(Math.abs(cz),.68))
      const scale=.20+.16*(.5+.5*Math.sin(i*.74+k*.62))
      stamp.rotation.set(.65+.16*Math.sin(k),Math.PI/2-yaw,.34*Math.sin(k*1.15),'YXZ')
      stamp.scale.set(scale,scale*.69,1);stamp.updateMatrix();hedgeTips.push(stamp.matrix.clone())
    }
    solids.push({minX:x-rx*.92,maxX:x+rx*.92,minZ:z-rz*.94,maxZ:z+rz*.94})
  }
  hedge.name='C116 图书馆北侧间断矮篱';hedge.castShadow=hedge.receiveShadow=true;hedge.computeBoundingSphere();group.add(hedge)
  const leaf=new THREE.MeshStandardMaterial({map:exteriorTexture('foliage'),alphaTest:.24,roughness:.90,
    side:THREE.DoubleSide,color:0xd9e2b8})
  leaf.alphaToCoverage=true
  const shoots=new THREE.InstancedMesh(new THREE.PlaneGeometry(),leaf,hedgeTips.length)
  hedgeTips.forEach((m,i)=>shoots.setMatrixAt(i,m))
  shoots.name='C117 修剪绿篱 · 外梢';shoots.receiveShadow=true;shoots.computeBoundingSphere();group.add(shoots)

  for(const x of [-59.8,-76.9]) {
    const z=114.0,rx=x>-65?3.65:3.00,rz=x>-65?1.52:1.32
    const ring:SitePoint[]=Array.from({length:24},(_,i)=>[x+rx*Math.cos(i*Math.PI/12),z+rz*Math.sin(i*Math.PI/12)])
    group.add(flat(ring,.040,lawn,'A54、C121 图书馆门前草岛'))
  }
  // The near island contains a large rough stone in the ground-level frame.
  // No legible inscription can be recovered from C121.
  const boulder=new THREE.IcosahedronGeometry(1,2),v=boulder.getAttribute('position')
  const stones:number[]=[]
  for(let i=0;i<v.count;i++) {
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i)
    const noise=Math.sin(x*5.4+z*2.8)*Math.cos(y*3.1-z)
    const grain=Math.sin(12*x+9*y-6*z)*Math.cos(15*z-5*y)
    v.setXYZ(i,x*(1+.21*noise)-.15*y,y*(1+.12*noise),z*(1+.16*noise)-.24*y)
    const shade=.86+.07*y+.13*noise+.12*grain
    stones.push(shade,shade*.96,shade*.87)
  }
  boulder.setAttribute('color',new THREE.Float32BufferAttribute(stones,3));boulder.computeVertexNormals()
  const rock=new THREE.Mesh(boulder,new THREE.MeshStandardMaterial({color:0xc7b7a1,vertexColors:true,roughness:.96}))
  rock.position.set(-59.5,.70,113.96);rock.scale.set(.60,.96,.88);rock.rotation.y=-.29
  rock.name='C121 图书馆广场侧景石 · 轮廓估算';rock.castShadow=rock.receiveShadow=true;group.add(rock)
  const rockBox=new THREE.Box3().setFromObject(rock,true)
  solids.push({minX:rockBox.min.x,maxX:rockBox.max.x,minZ:rockBox.min.z,maxZ:rockBox.max.z})
  return solids
}
