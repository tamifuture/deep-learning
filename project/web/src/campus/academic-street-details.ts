import * as THREE from 'three'
import { mappedRoads, type MappedFeature, type MappedRoad } from './mapped-context.ts'
import type { SitePoint } from './site-plan.ts'

// © OpenStreetMap contributors, ODbL 1.0. Unrounded lon/lat and shared node
// IDs are in references/video-analysis/phase5-library-paths.geojson.
export const academicFootways: MappedRoad[] = [
  {id:1263980818, name:'', kind:'footway', points:[[-213.4,52.4],[-213.3,70.1],[-213.3,78.5]]},
  {id:1263980816, name:'', kind:'footway', points:[
    [-213.3,78.5],[-216.9,78.7],[-229.2,83.5],[-239.2,92.1],[-245.8,103.5],[-248.3,116.4],
    [-247.8,119.5],[-246.3,129.4],[-240.2,141.1],[-230.6,150.1],[-218.5,155.5],[-213.4,155.9],
  ]},
  {id:1263980817, name:'', kind:'footway', points:[[-213.4,155.9],[-213.5,166],[-213.4,185.7]]},
  {id:1263980819, name:'', kind:'footway', points:[[-247.8,119.5],[-304.5,117.2]]},
]

export const academicGardens: MappedFeature[] = [
  {id:1263980820, name:'', points:[
    [-277.9,122.2],[-268.3,176.8],[-218,177.7],[-218.4,160.5],[-230.3,155.7],
    [-239.7,149.1],[-246.2,141.9],[-249.5,133.2],[-251.6,123.1],
  ]},
  {id:1263980821, name:'', points:[
    [-279.4,113.7],[-288.3,64.1],[-218.7,63.9],[-218.5,75.7],[-224.7,77.7],[-231.1,80.6],
    [-236.6,84.1],[-241.2,88.5],[-244.5,92.9],[-247.5,98.9],[-249.7,104.7],[-251.2,109.6],[-252.1,114.8],
  ]},
]

/** C115.2 shows curved road returns; C126–133 shows a low edge along the hall.
 * Kerb radii, joint spacing and the interruptions into the paving are estimates.
 * The pedestrian surface stays level at each opening. */
export function addAcademicStreetDetails(group: THREE.Group, lane: THREE.Material) {
  const transforms: THREE.Matrix4[] = []
  const marker = new THREE.Object3D()
  function row(a: SitePoint, b: SitePoint, taperEnds = false) {
    const dx = b[0]-a[0], dz = b[1]-a[1], length = Math.hypot(dx,dz)
    const count = Math.ceil(length/1.18), run = length/count
    for (let i=0;i<count;i++) {
      const along = (i+.5)*run, t = along/length
      const rise = taperEnds ? Math.min(1, along/2, (length-along)/2) : 1
      marker.position.set(a[0]+dx*t,.024,a[1]+dz*t)
      marker.rotation.set(0,Math.atan2(dx,dz),0)
      marker.scale.set(1, .18+.82*rise, run-.012)
      marker.updateMatrix()
      transforms.push(marker.matrix.clone())
    }
  }

  // The existing two roads meet at a real node. Fill the crescent inside
  // each curb with the same road surface that continues through the junction.
  const junction = mappedRoads.find(r=>r.id===1263691259)!.points.at(-1)!
  const stemHalf = 3.55, northEdge = junction[1]-4.60, radius = 2.75
  const corners: THREE.Shape[] = []
  for (const side of [-1,1]) {
    const faceX = junction[0]+side*stemHalf
    const arc: SitePoint[] = []
    for (let i=0;i<=7;i++) {
      const angle = Math.PI*i/14
      arc.push([faceX+side*radius*(1-Math.cos(angle)), northEdge-radius+radius*Math.sin(angle)])
    }
    for (let i=1;i<arc.length;i++) row(arc[i-1],arc[i])
    row(arc.at(-1)!,[faceX+side*(radius+6.5),northEdge],true)
    corners.push(new THREE.Shape([...arc,[faceX,northEdge]].map(([x,z])=>new THREE.Vector2(x,-z))))
  }
  const infill = new THREE.Mesh(new THREE.ShapeGeometry(corners),lane)
  infill.rotation.x = -Math.PI/2
  infill.position.y = .031
  infill.name = 'C115 图书馆北侧 T 口转弯铺面'
  infill.receiveShadow = true
  group.add(infill)

  // West edge of the street facing the transport building. Keep gaps at
  // the cross-path and the walkable approaches to the recessed entrances.
  const street = mappedRoads.find(r=>r.id===1263691277)!.points
  function westEdge(z: number): SitePoint {
    const i = street.findIndex(p=>p[1]>=z), a=street[i-1], b=street[i]
    return [THREE.MathUtils.lerp(a[0],b[0],(z-a[1])/(b[1]-a[1]))-3.55,z]
  }
  for (const [start,end] of [[226.6,246.5],[255.5,281.5],[294.6,303.3],[312.4,332.5]]) {
    row(westEdge(start),westEdge(end),true)
  }

  const profile = new THREE.Shape([[-.115,0],[.115,0],[.115,.065],[.078,.094],[-.078,.094],[-.115,.065]]
    .map(([x,y])=>new THREE.Vector2(x,y)))
  const stone = new THREE.ExtrudeGeometry(profile,{depth:1,bevelEnabled:false})
  stone.translate(0,0,-.5)
  const kerbs = new THREE.InstancedMesh(stone,new THREE.MeshStandardMaterial({roughness:.83}),transforms.length)
  const tones = [0xaaa797,0xb5b1a2,0xaca89a,0xb2b0a3]
  const tint = new THREE.Color()
  transforms.forEach((matrix,i)=>{
    kerbs.setMatrixAt(i,matrix)
    kerbs.setColorAt(i,tint.setHex(tones[i%tones.length]))
  })
  kerbs.name = 'C115、C132 教学街分节缘石'
  kerbs.receiveShadow = true
  kerbs.computeBoundingSphere()
  group.add(kerbs)
}
