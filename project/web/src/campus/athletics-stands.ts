import * as THREE from 'three'
import { polygonBlocker, type SitePoint } from './site-plan.ts'

type Point = [number, number, number]
type Stamp = { matrix: THREE.Matrix4; color: number }

// M004 orientation. Points follow the track-facing toe of each terrace;
// a left turn out of the field gives the positive depth in section.
const west: SitePoint[] = [[225.8,-256.8], [225.3,-109.3]]
const south: SitePoint[] = [[225,-99.5],[243,-99.3],[249,-95.8],[256,-92.2],
  [264,-89.8],[271,-88.3],[279,-87.7],[286,-88.4],[294,-89.9],[301,-92.1],[309.5,-96.4]]
const east: SitePoint[] = [[318.6,-102.9],[322.5,-108],[327.2,-114.6],[330.6,-122],
  [333.4,-130],[334.9,-138],[335.4,-149],[335.4,-214],[334.6,-224],
  [333.0,-233],[330.5,-241.5],[326.8,-249.5],[322,-256.8],[317.1,-262.5]]
const north: SitePoint[] = [[312,-268],[307,-271.4],[300,-274.5],[292.3,-277],
  [284,-278.3],[277,-278.7],[269,-277.8],[261,-275.9],[254,-272.9],
  [247,-269.4],[243,-267.3],[225.6,-267.3]]

export const athleticsTerraceToe: SitePoint[] = [...south, ...east, ...north, ...west]

const concrete = 0xb7b3a3, red = 0x9e6250, cap = 0xb0a590, iron = 0x626e69
const slabTones = [concrete, 0xbab6a7, 0xb4b0a0, 0xb8b3a4]
const seatTones = [0x81a58b, 0x93af91, 0x80a391, 0xa0b398]

/** The OSM grandstand boundary and four mast footpoints are mapped. The opposite
 * terraces, roof sections, all heights and the access gaps are image estimates. */
export function addAthleticsStands(group: THREE.Group) {
  const polygons: SitePoint[][] = []
  const boxStamps: Stamp[] = [], rodStamps: Stamp[] = [], streetStamps: Stamp[] = []
  const material = new THREE.MeshStandardMaterial({vertexColors: true, side: THREE.DoubleSide, roughness: .88})
  const color = new THREE.Color(), up = new THREE.Vector3(0, 1, 0)
  const transform = new THREE.Object3D()

  function box(x: number, y: number, z: number, w: number, h: number, d: number, tone: number, yaw = 0, batch = boxStamps) {
    transform.position.set(x,y,z)
    transform.rotation.set(0,yaw,0)
    transform.scale.set(w,h,d)
    transform.updateMatrix()
    batch.push({matrix: transform.matrix.clone(), color: tone})
  }
  function rod(a: Point, b: Point, radius: number, tone = iron) {
    const direction = new THREE.Vector3(b[0]-a[0], b[1]-a[1], b[2]-a[2])
    transform.position.set((a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2)
    transform.scale.set(radius, direction.length(), radius)
    transform.quaternion.setFromUnitVectors(up, direction.normalize())
    transform.updateMatrix()
    rodStamps.push({matrix: transform.matrix.clone(), color: tone})
  }
  function surface(name: string) {
    const positions: number[] = [], colors: number[] = []
    function quad(a: Point, b: Point, c: Point, d: Point, tone: number) {
      color.setHex(tone)
      for (const p of [a,b,d,b,c,d]) {
        positions.push(...p)
        colors.push(color.r,color.g,color.b)
      }
    }
    function finish(castShadow = false) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3))
      geometry.computeVertexNormals()
      geometry.computeBoundingSphere()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.name = name
      mesh.castShadow = castShadow
      mesh.receiveShadow = true
      group.add(mesh)
    }
    return {quad,finish}
  }

  function terrace(path: SitePoint[], depth: number, rows: number, name: string, streetSide = false) {
    // Resample at each original corner, so tiers and collision have identical edges.
    const knots: {x:number; z:number; distance:number}[] = []
    let distance = 0
    for (let i = 1; i < path.length; i++) {
      const [ax,az] = path[i-1], [bx,bz] = path[i]
      const length = Math.hypot(bx-ax,bz-az), count = Math.ceil(length/1.85)
      for (let j=0; j<count; j++) knots.push({x:ax+(bx-ax)*j/count,
        z:az+(bz-az)*j/count,distance:distance+length*j/count})
      distance += length
    }
    knots.push({x:path.at(-1)![0],z:path.at(-1)![1],distance})
    const stations = knots.map((point,i) => {
      const a = knots[Math.max(0,i-1)], b = knots[Math.min(knots.length-1,i+1)]
      const span = Math.hypot(b.x-a.x,b.z-a.z)
      return (d:number,y:number): Point => [point.x-(b.z-a.z)*d/span,y,point.z+(b.x-a.x)*d/span]
    })
    const mesh = surface(name)
    const height = .76, rise = .355, tread = depth/rows, top = height + (rows-1)*rise
    const aisleInterval = distance / Math.max(2, Math.round(distance/19))
    const southBase = path === south
    for (let i=0; i<stations.length-1; i++) {
      const at=stations[i], next=stations[i+1]
      const span=(t:number,d:number,y:number):Point => {
        const a=at(d,y), b=next(d,y)
        return [a[0]+(b[0]-a[0])*t,y,a[2]+(b[2]-a[2])*t]
      }
      // The street facade below supplies the recessed doors and the outer piers.
      const solidDepth = streetSide ? depth - .62 : depth
      const frontA=at(0,0), frontB=next(0,0), rearA=at(solidDepth,0), rearB=next(solidDepth,0)
      const footprint=[frontA,frontB,rearB]
      mesh.quad(frontA,frontB,next(0,height),at(0,height),red)
      const recessed = southBase && i%3===1
      if (recessed) {
        // A37 shows deep, narrow shadows between red piers on the gym side.
        const outer=depth, inner=depth-.48, left=.12, right=.86, head=1.89
        const wall=(start:number,end:number) =>
          mesh.quad(span(start,outer,0),span(end,outer,0),span(end,outer,top),span(start,outer,top),red)
        wall(0,left)
        wall(right,1)
        mesh.quad(span(left,outer,head),span(right,outer,head),span(right,outer,top),span(left,outer,top),red)
        for (const t of [left,right]) {
          mesh.quad(span(t,outer,0),span(t,inner,0),span(t,inner,head),span(t,outer,head),0x976451)
        }
        mesh.quad(span(left,outer,head),span(right,outer,head),span(right,inner,head),span(left,inner,head),0x776555)
        mesh.quad(span(left,outer,.030),span(right,outer,.030),span(right,inner,.030),span(left,inner,.030),0xab9783)
        mesh.quad(span(left,inner,0),span(right,inner,0),span(right,inner,head),span(left,inner,head),0x596862)
        for (const t of [left+.035,.49,right-.035])
          mesh.quad(span(t,inner+.01,.035),span(t+.019,inner+.01,.035),span(t+.019,inner+.01,head-.04),span(t,inner+.01,head-.04),0x3b4746)
        footprint.push(span(right,outer,0),span(right,inner,0),span(left,inner,0),span(left,outer,0))
      } else if (!streetSide) {
        mesh.quad(rearB,rearA,at(depth,top),next(depth,top),red)
      }
      footprint.push(rearA)
      polygons.push(footprint.map(p=>[p[0],p[2]]))
      if (southBase) {
        mesh.quad(at(depth+.06,top-.12),next(depth+.06,top-.12),next(depth+.06,top+.02),at(depth+.06,top+.02),cap)
        mesh.quad(at(depth-.16,top+.02),next(depth-.16,top+.02),next(depth+.06,top+.02),at(depth+.06,top+.02),concrete)
      }
      const along = (knots[i].distance+knots[i+1].distance)/2
      const aisle = Math.abs(along / aisleInterval - Math.round(along / aisleInterval)) * aisleInterval < .9
      for (let row=0; row<rows; row++) {
        const d = row*tread, y = height+row*rise
        mesh.quad(at(d,y),next(d,y),next(d+tread,y),at(d+tread,y),slabTones[(i+row*3)%4])
        if (row>0) mesh.quad(at(d,y-rise),next(d,y-rise),next(d,y),at(d,y),cap)
        // Slightly proud nosing and a recessed dark drip groove under its lip.
        mesh.quad(at(d-.033,y+.008),next(d-.033,y+.008),next(d+.072,y+.008),at(d+.072,y+.008),0xc9c4ad)
        mesh.quad(at(d-.033,y-.038),next(d-.033,y-.038),next(d-.033,y+.008),at(d-.033,y+.008),0x9c998a)
        mesh.quad(at(d-.009,y-.062),next(d-.009,y-.062),next(d-.009,y-.038),at(d-.009,y-.038),0x827e70)
        if (i===0 || i===stations.length-2) {
          const end = i===0 ? at : next
          mesh.quad(end(d,0),end(d+tread,0),end(d+tread,y),end(d,y),red)
        }
        if (aisle) {
          const halfway = d+tread*.55
          mesh.quad(at(halfway,y),next(halfway,y),next(halfway,y+.16),at(halfway,y+.16),cap)
          mesh.quad(at(halfway,y+.16),next(halfway,y+.16),next(d+tread,y+.16),at(d+tread,y+.16),concrete)
        } else {
          // Split the visible green bands into separate seat pads with open joints.
          const count=Math.max(1,Math.round((knots[i+1].distance-knots[i].distance)/.60))
          for(let seat=0;seat<count;seat++) {
            const start=(seat+.045)/count,end=(seat+.955)/count
            const tone=seatTones[(row+Math.floor(along/22)+(seat===2&&i%6===0?1:0))%seatTones.length]
            mesh.quad(span(start,d+.38,y+.14),span(end,d+.38,y+.14),span(end,d+.84,y+.12),span(start,d+.84,y+.12),tone)
            mesh.quad(span(start,d+.39,y+.065),span(end,d+.39,y+.065),span(end,d+.38,y+.14),span(start,d+.38,y+.14),tone)
            mesh.quad(span(start,d+.84,y+.12),span(end,d+.84,y+.12),span(end-.014,d+.92,y+.26),span(start+.014,d+.92,y+.26),tone)
          }
        }
      }
      // The lower and upper guardrails follow the change of tangent around the curves.
      for (const [d,y] of [[.12,height],[depth-.16,top]]) {
        rod(at(d,y+.86),next(d,y+.86),.034)
        rod(at(d,y+.44),next(d,y+.44),.022)
        rod(at(d,y),at(d,y+.88),.027)
        if (d<1) {
          rod(span(.50,d,y+.05),span(.50,d,y+.85),.017)
          rod(at(d,y+.14),next(d,y+.14),.018)
        }
      }
    }
    mesh.finish(true)
  }
  const westFront = (z:number): SitePoint => {
    const t=(z-west[0][1])/(west[1][1]-west[0][1])
    return [west[0][0]+(west[1][0]-west[0][0])*t,z]
  }
  // A37 and R017 place a short red flat-roofed room between the shaded
  // section and the open terraces towards the sports hall.
  const roomNorth=westFront(-146.9), roomSouth=westFront(-137.3)
  terrace([west[0],roomNorth],9.2,7,'田径场西侧阶梯看台 · OSM 1330355913',true)
  terrace([roomSouth,west[1]],9.2,7,'西看台南端露天阶梯',true)
  const roomX=(roomNorth[0]+roomSouth[0])/2, roomZ=(roomNorth[1]+roomSouth[1])/2
  const length=roomSouth[1]-roomNorth[1]
  box(roomX-4.60,2.22,roomZ,9.12,4.44,length,0x9b6450)
  box(roomX-4.60,4.47,roomZ,9.39,.13,length+.18,0x9c9788)
  box(roomX-.04,3.05,roomZ,.085,1.57,6.36,0x4d5d5c)
  for (let i=0;i<16;i++) box(roomX+.026,3.05,roomZ-2.97+i*.396,.046,1.53,.050,0x98a199)
  box(roomX+.03,2.25,roomZ,.062,.095,6.46,cap)
  polygons.push([roomNorth,roomSouth,[roomSouth[0]-9.2,roomSouth[1]],[roomNorth[0]-9.2,roomNorth[1]]])
  // C36–45 looks along the back of the stand. Flanking service bays sit
  // below the terrace slab. A taller red section with pale projecting fins
  // rises under the membrane. W, H and stationing are fitted to the footage.
  const wallYaw = Math.atan((west[1][0]-west[0][0])/(west[1][1]-west[0][1]))
  function streetPiece(z0:number, z1:number, setback:number, thickness:number,
    bottom:number, top:number, tone:number, solid=false) {
    const mid=(z0+z1)/2, x=westFront(mid)[0]-9.2+setback+thickness/2
    box(x,(bottom+top)/2,mid,thickness,top-bottom,z1-z0,tone,wallYaw,streetStamps)
    if (solid) {
      const x0=westFront(z0)[0]-9.2+setback, x1=westFront(z1)[0]-9.2+setback
      polygons.push([[x0,z0],[x1,z1],[x1+thickness,z1],[x0+thickness,z0]])
    }
  }
  const streetRed=0xb8705b, recess=0x895548, sill=0xc1b5a0, doorBlue=0x66798b
  const lowTop=.76+6*.355
  function serviceBay(z0:number,z1:number,door:boolean) {
    const mid=(z0+z1)/2, width=door ? 2.12 : .98, a=mid-width/2, b=mid+width/2
    const head=door ? 2.13 : 2.18, bottom=door ? .07 : .77
    streetPiece(z0,a,0,.64,0,lowTop,streetRed,true)
    streetPiece(b,z1,0,.64,0,lowTop,streetRed,true)
    streetPiece(a,b,0,.64,head,lowTop,streetRed)
    for (const z of [a,b-.045]) streetPiece(z,z+.045,.025,.53,0,head,recess)
    streetPiece(a,b,.46,.18,0,head,door ? doorBlue : 0x424e4d,true)
    if (door) {
      streetPiece(a-.14,b+.14,-.47,.69,head+.035,head+.16,sill)
      streetPiece(mid-.023,mid+.023,.443,.024,.09,head-.05,0x454c4e)
      streetPiece(mid+.10,mid+.14,.415,.052,.89,1.09,0xb4b8a9)
    } else {
      streetPiece(a,b,.045,.53,0,bottom,0xc7b9a3,true)
      streetPiece(a-.04,b+.04,-.03,.55,bottom,bottom+.055,sill)
      streetPiece(a,b,.435,.034,1.66,1.70,0x6c7168)
    }
    streetPiece(z0,z1,-.10,.71,lowTop-.075,lowTop+.04,sill)
  }
  for (const [start,end,count] of [[-256.8,-206,12],[-163,-146.9,4],[-137.3,-109.3,7]]) {
    const bay=(end-start)/count
    for(let i=0;i<count;i++) serviceBay(start+i*bay,start+(i+1)*bay,i%4===0)
  }
  // A recessed blue-grey opening separates two runs of projecting piers.
  const tall=4.16
  streetPiece(-206,-188,0,.68,0,tall,streetRed,true)
  streetPiece(-181,-163,0,.68,0,tall,streetRed,true)
  streetPiece(-188,-181,0,.68,2.65,tall,streetRed)
  streetPiece(-188,-181,.44,.22,0,2.65,doorBlue,true)
  for(let z=-187.84; z < -181; z+=.42) streetPiece(z,z+.025,.42,.04,.08,2.57,0x778995)
  for (const base of [-204.6,-178.9]) {
    for(let i=0;i<5;i++) {
      const z=base+i*3.3
      streetPiece(z,z+.48,-.65,.78,0,tall-.36,0xc2bdaf,true)
    }
  }
  streetPiece(-206,-163,-.09,.81,tall-.10,tall+.03,sill)
  // Narrow coping and guard pickets appear against the sky over the low bays.
  for(let z=-256.5;z < -109.4;z+=.22) {
    if ((z>-206 && z< -163) || (z>-146.9 && z< -137.3)) continue
    const x=westFront(z)[0]-9.2+.16
    box(x,lowTop+.48,z,.022,.78,.022,0x75817a)
  }
  terrace(south,7.1,5,'田径场南弧阶梯与红色基座')
  terrace(east,7.2,5,'田径场东侧阶梯')
  terrace(north,7.2,5,'田径场北弯阶梯')

  // R016 photographs show scalloped membrane panels on Y-shaped steel supports.
  const roof = surface('西看台分段弧形遮棚')
  for (const [z0,z1] of [[-216.2,-206.6],[-206.6,-197.0],[-196.0,-186.4],
    [-186.4,-176.8],[-176.8,-167.2],[-166.1,-156.5],[-156.5,-146.9]]) {
    const rib = (u:number,t:number): Point => {
      const arch=Math.sin(Math.PI*t)
      const sag=.095*Math.sin(Math.PI*u)*Math.abs(Math.sin(4*Math.PI*t))
      return [217.5 + .52*arch + u*(10.75+1.80*arch),
        5.92 + .80*u + (.40+.55*u)*arch-sag, z0+(z1-z0)*t]
    }
    const fabricTones=[0xd8d4be,0xdcd8c4,0xd5d1bf,0xdad6c3]
    for (let i=0; i<16; i++) {
      const t=i/16,next=(i+1)/16
      for (let j=0;j<4;j++) {
        const u=j/4,v=(j+1)/4
        roof.quad(rib(u,t),rib(u,next),rib(v,next),rib(v,t),fabricTones[Math.floor(i/4)])
      }
      rod(rib(1,t),rib(1,next),.074,0xb3b2a0)
    }
    for(const t of [0,.25,.5,.75,1]) {
      const from=rib(0,t), to=rib(1,t)
      from[1]-=.02
      to[1]-=.02
      rod(from,to,t===0 || t===1 ? .046 : .021,0xb3afa0)
    }
    // A longitudinal lattice ties each row of cantilevers together below the
    // field-side roof edge. Leave a break at the gaps between the roof groups.
    const chord = (fraction:number,drop:number): Point =>
      [226.6,rib(.76,fraction)[1]-drop,z0+(z1-z0)*fraction]
    for(let i=0;i<6;i++) {
      const t=i/6, next=(i+1)/6
      rod(chord(t,.08),chord(next,.08),.062,0xb8baad)
      rod(chord(t,.55),chord(next,.55),.054,0xb1b4a6)
      rod(chord(t,i%2 ? .55 : .08),chord(next,i%2 ? .08 : .55),.036,0xb1b4a6)
    }
    const mid=(z0+z1)/2
    rod([218.6,2.6,mid],[218.6,6.11,mid],.105,0xbabcb1)
    const truss: Point[] = [[218.6,5.87,mid],[221.3,5.92,mid],[224.3,6.39,mid],[227.3,6.87,mid],rib(1,.5)]
    for (let j=0; j<truss.length-1; j++) {
      rod(truss[j],truss[j+1],.069,0xb0b3a9)
      rod(truss[j],rib((j+1)/4,.5),.042,0xb0b3a9)
    }
    rod([218.6,3.57,mid],truss[2],.074,0xb0b3a9)
    rod([218.6,5.88,mid],rib(.17,0),.062,0xb0b3a9)
    rod([218.6,5.88,mid],rib(.17,1),.062,0xb0b3a9)
    // A small yoke and two straps physically suspend the rectangular fixture.
    for (const dz of [-.20,.20]) {
      rod([227.28,6.91,mid+dz],[227.72,6.42,mid+dz],.035,0x63685e)
      rod([228.02,7.19,mid+dz],[227.72,6.42,mid+dz],.029,0x63685e)
    }
    box(227.72,6.32,mid,.55,.37,.53,0x464a44)
    box(227.72,6.13,mid,.43,.024,.40,0x8b8b77)
  }
  roof.finish(true)

  // A37 exposes the gridded back and both legs of the display at the south bend.
  // Its north-facing display is intentionally dark during the campus walk.
  const sx=278, sz=-94
  box(sx,5.77,sz,13.8,5.6,.32,0x5a5c58)
  box(sx,5.77,sz-.185,13.48,5.28,.05,0x333d3a)
  box(sx,5.77,sz+.179,13.56,5.35,.035,0xb6b6a8)
  for (let i=-6;i<=6;i++) box(sx+i*1.03,5.77,sz+.215,.05,5.33,.05,0x81877e)
  for (let i=-3;i<=3;i++) box(sx,5.77+i*.73,sz+.215,13.55,.05,.05,0x81877e)
  function foot(x:number,z:number,half:number) {
    polygons.push([[x-half,z-half],[x+half,z-half],[x+half,z+half],[x-half,z+half]])
  }
  for (const x of [sx-4.45,sx+4.45]) {
    box(x,.17,sz,1.20,.34,1.20,cap)
    rod([x,.34,sz],[x,3.5,sz],.22,0x9a9e96)
    foot(x,sz,.60)
  }
  for (const [x,z] of [[233.3,-102.6],[323.5,-115.6],[230.4,-247],[324.5,-248.2]]) {
    const yaw=Math.atan2(279-x,-183-z)
    const dirX=Math.sin(yaw),dirZ=Math.cos(yaw),sideX=Math.cos(yaw),sideZ=-dirX
    box(x,.24,z,1.05,.48,1.05,cap)
    rod([x,.35,z],[x,13,z],.28,0x8f9790)
    rod([x,13,z],[x,21.1,z],.19,0x9ca29c)
    box(x,20.33,z,3.92,.18,.22,iron,yaw)
    for (let i=0;i<4;i++) for (let j=0;j<2;j++) {
      const span=(i-1.5)*.90, px=x+sideX*span, pz=z+sideZ*span
      box(px,20.70+.76*j,pz,.83,.64,.37,0x56615c,yaw)
      box(px+dirX*.20,20.70+.76*j,pz+dirZ*.20,.69,.48,.045,0xc0c4b4,yaw)
    }
    foot(x,z,.525)
  }
  function hardware(geometry:THREE.BufferGeometry, stamps:Stamp[], name:string,
    finish=new THREE.MeshStandardMaterial({roughness:.64,metalness:.19})) {
    const mesh=new THREE.InstancedMesh(geometry,finish,stamps.length)
    stamps.forEach(({matrix,color:tone},i) => {
      mesh.setMatrixAt(i,matrix)
      mesh.setColorAt(i,color.setHex(tone))
    })
    mesh.name=name
    mesh.receiveShadow=true
    mesh.castShadow=stamps===streetStamps
    mesh.computeBoundingSphere()
    group.add(mesh)
  }
  // Fine mineral finish and a darker, rain-washed foot give the long red
  // walls scale at eye level. World coordinates keep adjacent bays continuous.
  const wallFinish=new THREE.MeshStandardMaterial({roughness:.86})
  wallFinish.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vStandPosition;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n vStandPosition=(instanceMatrix*vec4(transformed,1.)).xyz;')
    shader.fragmentShader='varying vec3 vStandPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=vec2(vStandPosition.z+vStandPosition.x*.61,vStandPosition.y);
      float mottling=sin(p.x*1.83+sin(p.y*3.1))*sin(p.y*3.48+p.x*.49);
      float grit=fract(sin(dot(floor(p*49.),vec2(74.1,117.7)))*24671.23)-.5;
      float base=smoothstep(.03,.62+.035*sin(p.x*2.3),p.y);
      diffuseColor.rgb*= (.80+.20*base)*(1.+.021*mottling+.045*grit);
      `)
  }
  hardware(new THREE.BoxGeometry(),streetStamps,'西看台街面 · 服务门、窄窗与凸片',wallFinish)
  hardware(new THREE.BoxGeometry(),boxStamps,'南弯显示屏背板与球场灯具')
  hardware(new THREE.CylinderGeometry(1,1,1,7),rodStamps,'体育场栏杆、篷下桁架和四根灯塔')
  const footprint=polygons.flat()
  const minX=Math.min(...footprint.map(p=>p[0])), maxX=Math.max(...footprint.map(p=>p[0]))
  const minZ=Math.min(...footprint.map(p=>p[1])), maxZ=Math.max(...footprint.map(p=>p[1]))
  const blocked=polygonBlocker(polygons)
  return (x:number,z:number,radius:number) =>
    x >= minX-radius && x <= maxX+radius && z >= minZ-radius && z <= maxZ+radius && blocked(x,z,radius)
}
