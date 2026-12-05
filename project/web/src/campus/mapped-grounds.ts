import { academicFootways, academicGardens } from './academic-street-details.ts'
import { addScienceGrounds, nearScienceRoad, scienceBrickMaterial, scienceRoads } from './science-grounds.ts'
import * as THREE from 'three'
import { sportsStreetRoads } from './sports-street.ts'
import { stadiumCrossing } from './athletics-approach.ts'
import { addTransportApproach, transportCrossPath } from './transport-approach.ts'
import {
  mappedBuildings, mappedCourts, mappedLawns, mappedRoads, mappedTreeRows, mappedWestBasin,
  type MappedCourt, type MappedRoad,
} from './mapped-context.ts'
import { eastBasin, touchesWater, type SitePoint } from './site-plan.ts'

// M004 records centre lines. All widths below are model estimates in metres.
function roadHalfWidth(road: MappedRoad) {
  if (road.kind === 'footway') return 1.35
  if (road.kind === 'cycleway') return 1.85
  if (road.id===1265068063) return 4.6
  if (road.id===1264027339 || road.id===1264027343) return 2.65
  if ([1263691257, 1263691258, 1263691254, 1263691256].includes(road.id)) return 4.6
  return 3.55
}

function segmentDistance(x: number, z: number, a: SitePoint, b: SitePoint) {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq ? THREE.MathUtils.clamp(((x-a[0])*dx + (z-a[1])*dz)/lengthSq, 0, 1) : 0
  return Math.hypot(x-a[0]-dx*t, z-a[1]-dz*t)
}

const siteRoads = [...mappedRoads,...sportsStreetRoads,transportCrossPath,...academicFootways,...scienceRoads]
const siteLawns = [...mappedLawns,...academicGardens]
const roadSegments = siteRoads.flatMap(road => road.points.slice(1).map((b, i) =>
  ({ a: road.points[i], b, road, edge: roadHalfWidth(road) + (road.kind === 'service' ? 1.45 : 0) })))

/** Includes the estimated pavement/sidewalk and any explicit additional clearance. */
export function nearMappedRoad(x: number, z: number, margin = 0) {
  return nearScienceRoad(x,z,margin) || roadSegments.some(segment =>
    segmentDistance(x, z, segment.a, segment.b) <= segment.edge + margin)
}

// A batch uses world-space UVs on all surfaces, including at road junctions.
function groundBatch() {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  function vertices(ring: SitePoint[], y: number) {
    const offset = positions.length / 3
    for (const [x,z] of ring) {
      positions.push(x, y, z)
      uvs.push(x, -z)
    }
    return offset
  }
  function polygon(ring: SitePoint[], y: number) {
    const offset = vertices(ring, y)
    for (const tri of THREE.ShapeUtils.triangulateShape(ring.map(([x,z]) => new THREE.Vector2(x,-z)), [])) {
      indices.push(offset + tri[0], offset + tri[1], offset + tri[2])
    }
  }
  function strip(points: SitePoint[], halfWidth: number, y: number) {
    const path = points.filter(([x,z], i) =>
      i === 0 || Math.hypot(x-points[i-1][0], z-points[i-1][1]) > .02)
    if (path.length < 2) return
    const n = path.length
    const closed = path[0][0] === path[n-1][0] && path[0][1] === path[n-1][1]
    const normal = (a: SitePoint, b: SitePoint) => new THREE.Vector2(a[1]-b[1], b[0]-a[0]).normalize()
    const pairs: SitePoint[] = []
    for (let i = 0; i < n; i++) {
      const here = path[i]
      const previous = i ? path[i-1] : closed ? path[n-2] : here
      const next = i < n-1 ? path[i+1] : closed ? path[1] : here
      const before = normal(previous, here), after = normal(here, next)
      const side = before.clone().add(after).normalize()
      const width = halfWidth / Math.max(.48, side.dot(i === n-1 ? before : after))
      pairs.push([here[0] + width*side.x, here[1] + width*side.y],
                 [here[0] - width*side.x, here[1] - width*side.y])
    }
    const start = vertices(pairs, y)
    for (let i=0; i<n-1; i++) {
      const a = start + i*2
      indices.push(a, a+2, a+1, a+1, a+2, a+3)
    }
  }
  function finish(group: THREE.Group, material: THREE.Material, name: string) {
    if (!indices.length) return
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    const normals = new Float32Array(positions.length)
    for (let i=1; i<normals.length; i+=3) normals[i] = 1
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.setIndex(indices)
    geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return { polygon, strip, finish }
}

type GroundBatch = ReturnType<typeof groundBatch>
type PlantTree = (x: number, z: number, height: number, index: number) => void

function drawCourt(court: MappedCourt, apron: GroundBatch, green: GroundBatch, keys: GroundBatch, paint: GroundBatch,
                   addHoop: (x:number, z:number, yaw:number) => void) {
  apron.polygon(court.points, .026)
  // A60/A66.7 and the overhead view register the north four basketball courts
  // and the south row of three smaller surfaces on the same long playing axis.
  const axisPoints = court.kind === 'badminton'
    ? mappedCourts.find(v => v.kind === 'basketball')!.points : court.points
  const edge = axisPoints.map((a,i) => {
    const b = axisPoints[(i+1)%axisPoints.length]
    return new THREE.Vector2(b[0]-a[0], b[1]-a[1])
  }).sort((a,b) => b.lengthSq()-a.lengthSq())[0].normalize()
  const across = new THREE.Vector2(-edge.y, edge.x)
  const bounds = (dir: THREE.Vector2, polygon: SitePoint[]) => {
    const values = polygon.map(([x,z]) => x*dir.x + z*dir.y)
    return [Math.min(...values), Math.max(...values)]
  }
  const [uMin,uMax] = bounds(edge, court.points), [vMin,vMax] = bounds(across, axisPoints)
  const [length,width] = court.kind === 'basketball' ? [28,15] : court.kind === 'tennis' ? [23.8,10.97] : [13.4,6.1]
  const nu = Math.max(1, Math.floor((uMax-uMin)/(length+1.75)))
  const nv = court.kind === 'badminton' ? 3 : Math.max(1, Math.floor((vMax-vMin)/(width+2.75)))
  for (let i=0; i<nu; i++) for (let j=0; j<nv; j++) {
    const u = uMin + (i+.5)*(uMax-uMin)/nu
    const v = vMin + (j+.5)*(vMax-vMin)/nv
    function at(along: number, side: number): SitePoint {
      return [(u+along)*edge.x + (v+side)*across.x, (u+along)*edge.y + (v+side)*across.y]
    }
    const hl=length/2, hw=width/2
    const corners = [at(-hl,-hw),at(hl,-hw),at(hl,hw),at(-hl,hw)]
    // A mapped outline can have a clipped corner.
    if (!corners.every(([x,z]) => touchesWater(court.points,x,z,0))) continue
    const apronLength = hl+2.15, apronWidth = hw+1.15
    green.polygon(court.kind === 'badminton'
      ? [at(-apronLength,-apronWidth),at(apronLength,-apronWidth),at(apronLength,apronWidth),at(-apronLength,apronWidth)]
      : corners, .032)
    const line = (path: SitePoint[]) => paint.strip(path, .052, .043)
    line([...corners,corners[0]])
    line([at(0,-hw),at(0,hw)])
    if (court.kind === 'basketball') {
      const circle = Array.from({length:25}, (_,k) => at(1.8*Math.cos(k*Math.PI/12), 1.8*Math.sin(k*Math.PI/12)))
      keys.polygon(circle.slice(0,-1),.036)
      line(circle)
      for (const sign of [-1,1]) {
        const arc = (along:number, radius:number) => Array.from({length:19},(_,n)=>{
          const theta = n*Math.PI/18
          return at(sign*(along-radius*Math.sin(theta)),radius*Math.cos(theta))
        })
        const freeThrow = arc(hl-5.8,2.05)
        const key = [at(sign*hl,2.05),...freeThrow,at(sign*hl,-2.05)]
        keys.polygon(key,.036)
        line(key)
        line([at(sign*(hl-5.8),-2.05),at(sign*(hl-5.8),2.05)])
        line([at(sign*hl,6.5), ...arc(hl-1.58,6.5), at(sign*hl,-6.5)])
        const [x,z] = at(sign*(hl+.9),0)
        addHoop(x,z,Math.atan2(-sign*edge.x,-sign*edge.y))
      }
    } else {
      const service = court.kind === 'tennis' ? 6.4 : 1.98
      const singles = court.kind === 'tennis' ? 4.12 : 2.59
      for (const sign of [-1,1]) {
        line([at(sign*service,-hw), at(sign*service,hw)])
        line([at(-hl,sign*singles), at(hl,sign*singles)])
        if (court.kind==='badminton') line([at(sign*(hl-.76),-hw), at(sign*(hl-.76),hw)])
      }
      if (court.kind === 'tennis') line([at(-service,0),at(service,0)])
      else for (const sign of [-1,1]) line([at(sign*service,0),at(sign*hl,0)])
    }
  }
}

function plantMappedGardens(plantTree: PlantTree) {
  const occupied: SitePoint[] = []
  const forbidden = [...mappedBuildings, ...mappedCourts].map(v => v.points)
  function place(x:number, z:number, index:number, height:number) {
    if (Math.abs(x)<103 && z>-54 && z<45) return
    if (Math.abs(x)<13 || (x>-93 && x< -39 && z>-120 && z< -76)) return
    if (nearMappedRoad(x,z,2.0) || touchesWater(eastBasin,x,z,4.0) || touchesWater(mappedWestBasin,x,z,3.2)) return
    if (forbidden.some(ring => touchesWater(ring,x,z,3.1)) || occupied.some(p => Math.hypot(x-p[0],z-p[1]) < 6.5)) return
    occupied.push([x,z])
    plantTree(x,z,height,index)
  }
  for (const row of mappedTreeRows) {
    if (row.id === 1263980811) continue // The library street model plants this mapped alignment.
    let chain = 0, mark = 3
    for (let i=1; i<row.points.length; i++) {
      const a=row.points[i-1], b=row.points[i], d=Math.hypot(b[0]-a[0],b[1]-a[1])
      for (; mark <= chain+d; mark += 13) {
        const f = (mark-chain)/d, variation = Math.floor(mark)+row.id%17
        place(a[0]+f*(b[0]-a[0]), a[1]+f*(b[1]-a[1]), variation, 5.7 + variation%4*.65)
      }
      chain += d
    }
  }
  for (const garden of siteLawns) {
    const xx = garden.points.map(p => p[0]), zz = garden.points.map(p => p[1])
    for (let x=Math.min(...xx)+8; x<Math.max(...xx)-4; x+=26) {
      for (let z=Math.min(...zz)+8; z<Math.max(...zz)-4; z+=24) {
        const seed=Math.round(x*.8-z*1.07)+garden.id%29
        const px=x+5*Math.sin(seed), pz=z+5*Math.cos(seed*1.4)
        if (touchesWater(garden.points,px,pz,0)) place(px,pz,Math.abs(seed),6.1+1.5*Math.sin(seed*.7))
      }
    }
  }
}

interface SiteMaterials { lane: THREE.Material; paving: THREE.Material; lawn: THREE.Material }

export function addMappedGrounds(group: THREE.Group, materials: SiteMaterials, plantTree: PlantTree,
  prepareWetStone?:(stone:THREE.MeshStandardMaterial)=>void) {
  const asphalt=groundBatch(), walk=groundBatch(), lawns=groundBatch(), marking=groundBatch()
  const streetCentre=groundBatch(), streetEdges=groundBatch()
  const courtApron=groundBatch(), courtGreen=groundBatch(), courtKeys=groundBatch(), courtPaint=groundBatch()
  for (const garden of siteLawns) lawns.polygon(garden.points, -.025)
  for (const road of siteRoads) {
    const half = roadHalfWidth(road)
    if (road.kind === 'service') {
      walk.strip(road.points,half+1.45,.010)
      asphalt.strip(road.points,half,.031)
    } else walk.strip(road.points,half,road.kind === 'cycleway' ? .019 : .023)
  }
  // Keep the centre breaks legible at intersections and at the existing crosswalks.
  for (const {a,b,road} of roadSegments) {
    if (road.kind!=='service' || roadHalfWidth(road)<4.5) continue
    const d = Math.hypot(b[0]-a[0],b[1]-a[1]), dx=(b[0]-a[0])/d, dz=(b[1]-a[1])/d
    for (let step=4; step<d-3; step+=9) {
      const x=a[0]+dx*step, z=a[1]+dz*step
      if (Math.abs(x)<13 && (Math.abs(z-52)<7 || Math.abs(z+68)<7)) continue
      if (road.id===1263691254 && z<=50 && z>=-333) continue
      if (roadSegments.some(s => s.road.id!==road.id && segmentDistance(x,z,s.a,s.b)<s.edge+3)) continue
      marking.strip([[x-1.5*dx,z-1.5*dz],[x+1.5*dx,z+1.5*dz]],.065,.045)
    }
  }
  // C24–46 directly shows a yellow centre line and a white edge beside the
  // gutter. Keep the markings clear of intersections and both zebra crossings.
  const sportsRoad=mappedRoads.find(road=>road.id===1263691254)!
  const centreAt=(z:number) => {
    const index=sportsRoad.points.findIndex((point,i)=>i>0 && point[1]<=z)
    const [x0,z0]=sportsRoad.points[index-1], [x1,z1]=sportsRoad.points[index]
    return x0+(x1-x0)*(z-z0)/(z1-z0)
  }
  for (const [z0,z1] of [[47,22],[13,-55],[-72,stadiumCrossing.z+3.1],
    [stadiumCrossing.z-3.1,-192],[-201.7,-271],[-279.5,-332.8]]) {
    const stripe=(batch:GroundBatch,offset:number,half:number) => batch.strip(
      [[centreAt(z0)+offset,z0],[centreAt(z1)+offset,z1]],half,.049)
    stripe(streetCentre,0,.073)
    stripe(streetEdges,3.66,.057)
    stripe(streetEdges,-3.66,.057)
  }
  const crossingZ=-61.1, crossingX=centreAt(crossingZ)
  for(let i=-5;i<=5;i++) {
    const x=crossingX+i*.82
    streetEdges.strip([[x,crossingZ-1.75],[x,crossingZ+1.75]],.18,.049)
  }
  const finish = (color:number) => new THREE.MeshStandardMaterial({color,roughness:.9})
  const rigs: THREE.Matrix4[] = [], boards: THREE.Matrix4[] = [], hoops: THREE.Matrix4[] = []
  const solids: { minX:number; maxX:number; minZ:number; maxZ:number }[] = []
  const transform = new THREE.Object3D()
  function hoop(x:number,z:number,yaw:number) {
    function piece(list:THREE.Matrix4[], y:number, forward:number, w:number, h:number, d:number) {
      transform.position.set(x+Math.sin(yaw)*forward,y,z+Math.cos(yaw)*forward)
      transform.rotation.set(0,yaw,0)
      transform.scale.set(w,h,d)
      transform.updateMatrix()
      list.push(transform.matrix.clone())
    }
    piece(rigs,1.6,0,.13,3.2,.13)
    piece(rigs,3.18,.57,.1,.12,1.25)
    piece(boards,3.43,1.16,1.55,.84,.09)
    piece(hoops,3.05,1.47,1,1,1)
    solids.push({minX:x-.08,maxX:x+.08,minZ:z-.08,maxZ:z+.08})
  }
  for (const court of mappedCourts) drawCourt(court,courtApron,courtGreen,courtKeys,courtPaint,hoop)
  const bricks=groundBatch(),scienceLane=groundBatch()
  // C048 shows two parking edges and an uninterrupted pedestrian aisle.
  bricks.strip([[122.2,-275.48],[198.4,-275.31],[202.1,-275.31]],4.52,.026)
  const science=addScienceGrounds(group,bricks,scienceLane,streetEdges,lawns,plantTree)
  solids.push(...science.solids)
  const pavers=scienceBrickMaterial()
  prepareWetStone?.(pavers)
  bricks.finish(group,pavers,'C144–153 实验楼外砖步道与南横街人行缘')
  scienceLane.finish(group,materials.lane,'南端校园影像 · 道路与路口转角补面')
  function hardware(items:THREE.Matrix4[],geometry:THREE.BufferGeometry,color:number,name:string) {
    const mesh=new THREE.InstancedMesh(geometry,finish(color),items.length)
    items.forEach((m,i)=>mesh.setMatrixAt(i,m))
    mesh.name=name
    mesh.castShadow=true
    mesh.receiveShadow=true
    mesh.computeBoundingSphere()
    group.add(mesh)
  }
  hardware(rigs,new THREE.BoxGeometry(),0x636f68,'东侧篮球场 · 假定支架')
  hardware(boards,new THREE.BoxGeometry(),0xbec1b1,'东侧篮球场 · 假定篮板')
  hardware(hoops,new THREE.TorusGeometry(.23,.021,5,16).rotateX(Math.PI/2),0xaf6b4d,'东侧篮球场 · 假定篮圈')
  lawns.finish(group,materials.lawn,'M004 校园花园范围')
  walk.finish(group,materials.paving,'M004 校园道路人行缘与步骑行路径')
  asphalt.finish(group,materials.lane,'M004 校园车道网络')
  marking.finish(group,finish(0xc9bfa3),'校园车道 · 估算断续线')
  streetCentre.finish(group,finish(0xd3aa52),'馆场沿街 · 黄色中线')
  streetEdges.finish(group,finish(0xdedfd4),'馆场沿街 · 白色边线与路口横道')
  courtApron.finish(group,finish(0x966653),'M004 运动场外缘')
  courtGreen.finish(group,finish(0x587f69),'M004 运动场内场')
  courtKeys.finish(group,finish(0xb16b55),'A60 篮球场禁区与中圆')
  courtPaint.finish(group,finish(0xdad5be),'运动场 · 估算划线')
  plantMappedGardens(plantTree)
  solids.push(...addTransportApproach(group,materials.paving,plantTree,prepareWetStone))
  return {solids,scienceKerbHeight:science.kerbHeight}
}
