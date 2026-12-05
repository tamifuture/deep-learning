import * as THREE from 'three'
import type { Footprint } from '../movement.ts'
import { exteriorTexture } from './exterior-finishes.ts'
import { addSouthVergeGrass } from './ground-finishes.ts'
import type { MappedRoad } from './mapped-context.ts'
import type { SitePoint } from './site-plan.ts'
import type { TreeHabit } from './planting.ts'

// © OpenStreetMap contributors, ODbL 1.0. The ring's shared junction and
// these way vertices are registered in campus X/Z. Widths are estimates.
export const scienceRoads:MappedRoad[]=[
  {id:1265068063,name:'',kind:'service',points:[[198.5,402.1],[196.8,561.4]]},
  {id:1263803725,name:'',kind:'footway',points:[[1.7,411.7],[1.9,309.5]]},
  {id:1264027339,name:'',kind:'service',points:[[214.3,392.5],[118,392.3],[72.4,392.2]]},
  {id:1264027343,name:'',kind:'service',points:[[51.5,360.7],[77.9,360.8],[118.1,361.1],[118,392.3]]},
]

const eastRoadX=(z:number)=>198.5-1.7*(z-402.1)/159.3
const approachX=(z:number)=>-47-.4*(z-284.7)/126.9
const eastHalfWidth=4.6

// C134/136, C144 and C153 show local gutter water with a drier travel lane.
// Position, width and drainage fall are not surveyed. Keep the pools
// inside the asphalt and use the shared rain-only material and real lamps.
export function scienceGutterShapes() {
  function gutter(edge:(z:number)=>number,mid:number,stations:SitePoint[]) {
    return new THREE.Shape(stations.map(([dz,inset])=>
      new THREE.Vector2(edge(mid+dz)+inset,-mid-dz)))
  }
  return [
    gutter(z=>approachX(z)-3.55,398.2,[[-4,.13],[-3.2,.29],[-2.1,.52],[-.4,.44],
      [.6,.57],[2.1,.42],[3.4,.28],[4.0,.08],[2.7,.03],[.4,.05],[-1.9,.03],[-3.4,.07]]),
    gutter(()=>21.45,545.4,[[-4.5,-.13],[-4.0,-.35],[-3.1,-.43],[-2.2,-.37],[-.3,-.66],
      [1.0,-.58],[2.0,-.67],[3.5,-.30],[4.25,-.08],[3.4,-.03],[1.6,-.06],[-1.4,-.03],[-3.5,-.05]]),
    // Seen looking east: the puddle is to the right, tight to the south kerb.
    new THREE.Shape([[-6.0,.12],[-5.3,.39],[-4.1,.69],[-3.3,.60],[-2.6,1.05],[-1.0,1.38],
      [.3,1.18],[1.4,1.49],[2.9,1.26],[3.7,.89],[4.8,.94],[6.1,.38],[6.5,.11],
      [5.2,.04],[3.0,.07],[.9,.04],[-1.2,.08],[-3.9,.03]]
      .map(([x,inset])=>new THREE.Vector2(292+x,-(606.85-inset)))),
  ]
}

interface GroundBatch {
  strip(points:SitePoint[],halfWidth:number,y:number):void
  polygon(ring:SitePoint[],y:number):void
}
type PlantTree=(x:number,z:number,height:number,index:number,habit?:TreeHabit)=>void

// C135–153, the university's concept view and the 10 m Sentinel-2 image
// support the divided approach, the west frontage and the south/east roads.
// They do not resolve curb lines. All these stations, curves and widths
// are design estimates, tied at the north end to the two OSM junctions.
const imageRoads:{points:SitePoint[],halfWidth:number}[]=[
  {points:[[51.2,411.7],[51.2,473],[51.2,537],[51.2,601.8]],halfWidth:4.6},
  {points:[[-47.4,411.6],[-46.3,424.3],[-42.0,437.0],[-34.5,448],[-23.5,457.5],
    [-17.9,461.4],[-16.8,468],[-16.8,601.8]],halfWidth:4.35},
  {points:[[51.2,411.7],[48.5,424.7],[43.0,437.4],[34.5,448.7],[23.2,457.0],
    [18.3,461.3],[17.1,469],[17.1,601.8]],halfWidth:4.35},
  {points:[[-16.8,601.8],[17.1,601.8],[51.2,601.8],[196.5,601.9],[251,601.9],[474,602.05]],
    halfWidth:5.0},
  {points:[[250.6,326.9],[250.6,405],[250.8,500],[251,601.9],[251,745]],halfWidth:4.6},
  {points:[[474,514],[474,602.05],[474,736.5],[473.5,740.5],[472.2,743.2],[469.5,744.7],
    [466.0,745],[251,745]],halfWidth:4.15},
]

const imageSegments=imageRoads.flatMap(r=>r.points.slice(1).map((b,i)=>{
  const a=r.points[i],dx=b[0]-a[0],dz=b[1]-a[1]
  return {a,dx,dz,sq:dx*dx+dz*dz,half:r.halfWidth}
}))

export function nearScienceRoad(x:number,z:number,margin:number) {
  if(z<319-margin || z>753+margin || x< -56-margin || x>481+margin) return false
  return imageSegments.some(({a,dx,dz,sq,half})=>{
    const t=THREE.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/sq,0,1)
    return (x-a[0]-t*dx)**2+(z-a[1]-t*dz)**2<(half+2.4+margin)**2
  })
}

export function scienceBrickMaterial() {
  // Use the joint-free aggregate for surface grit. The plaza texture already
  // contains metre-wide flagstones that would contradict this small brick bond.
  const mat=new THREE.MeshStandardMaterial({map:exteriorTexture('asphalt'),color:0xaf9e84,roughness:.82})
  mat.name='南横街与实验楼 · 估算编织纹路面砖'
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 scienceWalkUV;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\nscienceWalkUV=uv;')
    shader.fragmentShader='varying vec2 scienceWalkUV;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      float grit=texture2D(map,vMapUv*4.).g;
      vec2 p=mat2(.7071,-.7071,.7071,.7071)*scienceWalkUV/.22;
      vec2 tile=floor(p),q=fract(p);
      if(mod(tile.x+tile.y,2.)>.5) q=q.yx;
      float halfRow=floor(q.y*2.);
      vec2 seams=min(vec2(q.x,fract(q.y*2.)*.5),vec2(1.-q.x,(1.-fract(q.y*2.))*.5))*.22;
      float aa=max(.0005,.5*max(fwidth(p.x),fwidth(p.y))*.22);
      float interior=smoothstep(.0025-aa,.0025+aa,min(seams.x,seams.y));
      vec2 brickID=tile+vec2(.37,.71)*halfRow;
      vec3 hash=fract(brickID.xyx*vec3(.1031,.11369,.13787));
      hash+=dot(hash,hash.yzx+19.19);
      float kiln=fract((hash.x+hash.y)*hash.z);
      float resolved=1.-smoothstep(.18,.80,max(fwidth(p.x),fwidth(p.y)));
      vec3 brickTint=mix(vec3(.77,.80,.83),vec3(1.12,1.05,.94),kiln);
      diffuseColor.rgb*=mix(vec3(.93),mix(vec3(.48,.51,.48),brickTint,interior),resolved)*(.70+grit*2.8);
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.59+.21*grit+.08*kiln*resolved+.12*(1.-interior)*resolved,.46,.86);
    `)
  }
  return mat
}

// The kerb top is an oriented rectangle. Read its world-metre dimensions
// from the same instance matrices used to draw the individual stone blocks.
function indexKerbTops(mesh:THREE.InstancedMesh) {
  mesh.computeBoundingBox()
  const {min,max}=mesh.boundingBox!
  const tile=6,originX=Math.floor(min.x/tile),originZ=Math.floor(min.z/tile)
  const cols=Math.floor(max.x/tile)-originX+1
  interface Top {x:number;z:number;dx:number;dz:number;halfLength:number;halfWidth:number;height:number}
  const buckets:(Top[]|undefined)[]=[]
  const matrix=new THREE.Matrix4()
  const cell=(ix:number,iz:number)=>(iz-originZ)*cols+ix-originX
  for(let i=0;i<mesh.count;i++) {
    mesh.getMatrixAt(i,matrix)
    const e=matrix.elements,x=e[12],z=e[14],length=Math.hypot(e[8],e[10])
    const top:Top={x,z,dx:e[8]/length,dz:e[10]/length,halfLength:length/2,
      halfWidth:Math.hypot(e[0],e[2])/2,height:e[13]+e[5]/2}
    const hx=(Math.abs(e[0])+Math.abs(e[8]))/2,hz=(Math.abs(e[2])+Math.abs(e[10]))/2
    for(let iz=Math.floor((z-hz)/tile);iz<=Math.floor((z+hz)/tile);iz++) {
      for(let ix=Math.floor((x-hx)/tile);ix<=Math.floor((x+hx)/tile);ix++) {
        (buckets[cell(ix,iz)]??=[]).push(top)
      }
    }
  }
  return (x:number,z:number)=>{
    if(z<min.z || z>max.z || x<min.x || x>max.x) return 0
    const pieces=buckets[cell(Math.floor(x/tile),Math.floor(z/tile))]
    if(!pieces) return 0
    let height=0
    for(const p of pieces) {
      const sx=x-p.x,sz=z-p.z
      if(Math.abs(sx*p.dx+sz*p.dz)<=p.halfLength && Math.abs(sx*p.dz-sz*p.dx)<=p.halfWidth) {
        height=Math.max(height,p.height)
      }
    }
    return height
  }
}

/** C142–147 show warm small-format paving, low stone kerbs, young trees
 * braced on multiple sides and a grey utility cabinet. C153 shows a wet
 * kerb and a lawn. The positions of individual fixtures are estimated. */
export function addScienceGrounds(group:THREE.Group,bricks:GroundBatch,asphalt:GroundBatch,
  marks:GroundBatch,lawns:GroundBatch,plantTree:PlantTree) {
  // The campus axis stays open over grass way 1263803721. The flanking
  // woods are mapped separately and do not cover the central footway.
  const gardenRings:SitePoint[][]=[
    [[-20.4,211.8],[22.3,212],[22.2,272.5],[41.5,272.6],[41.4,295.3],[21.8,295.3],
      [21.5,403.3],[-20.4,403.1],[-20.1,295],[-39.5,294.9],[-39.5,271.4],[-20.5,271.4]],
    [[-143.2,384.7],[-143.2,403.9],[-65.5,404],[-65.5,384.8]], // 1264848250
    [[112.4,365.5],[62.1,365.4],[62.2,400.1],[70,400.1],[70,382.3],[112.4,382.3]], // 1264027340
    [[212.8,365.8],[176.5,365.6],[176.4,379.1],[135.6,378.9],[135.7,388.1],[206.1,388.2],[213.2,375.1]],
  ]
  for(const ring of gardenRings) lawns.polygon(ring,-.022)
  for(const {points,halfWidth} of imageRoads) {
    bricks.strip(points,halfWidth+2.35,.025)
    asphalt.strip(points,halfWidth,.031)
  }

  const object=new THREE.Object3D(),kerbs:THREE.Matrix4[]=[],stakes:THREE.Matrix4[]=[]
  const wraps:THREE.Matrix4[]=[]
  const fittings:{matrix:THREE.Matrix4;color:number}[]=[],solids:Footprint[]=[]
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,yaw=0) {
    object.position.set(x,y,z);object.rotation.set(0,yaw,0);object.scale.set(w,h,d)
    object.updateMatrix();fittings.push({matrix:object.matrix.clone(),color})
  }
  function kerb(a:SitePoint,b:SitePoint,taperStart=false,taperEnd=taperStart) {
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz)
    const n=Math.ceil(length/1.18),run=length/n
    for(let j=0;j<n;j++) {
      const s=(j+.5)*run,t=s/length
      const rise=Math.min(1,taperStart?s/1.5:1,taperEnd?(length-s)/1.5:1)
      object.position.set(a[0]+t*dx,.025+.055*rise,a[1]+t*dz)
      object.rotation.set(0,Math.atan2(dx,dz),0);object.scale.set(.19,.11*rise,run-.014)
      object.updateMatrix();kerbs.push(object.matrix.clone())
    }
  }
  // Paving at the T returns follows a quarter circle tangent to both
  // registered axes. Keep the 66.4 m doorward crossing entirely flush.
  function corner(face:number,north:number,side:number,radius:number,walkWidth:number) {
    const arc:SitePoint[]=[]
    const outside:SitePoint[]=[]
    for(let j=0;j<=10;j++) {
      const a=j*Math.PI/20
      arc.push([face+side*radius*(1-Math.cos(a)),north-radius+radius*Math.sin(a)])
      outside.push([face+side*(radius-(radius-walkWidth)*Math.cos(a)),north-radius+(radius-walkWidth)*Math.sin(a)])
    }
    asphalt.polygon([...arc,[face,north]],.032)
    bricks.polygon([...arc,...outside.reverse()],.027)
    for(let j=1;j<arc.length;j++) kerb(arc[j-1],arc[j])
  }
  for(const [x,z] of [[-47.4,411.6],[51.2,411.7]]) for(const sign of [-1,1]) corner(x+sign*3.55,z-4.6,sign,3.8,2.1)

  // In C147 the brick verge sweeps away from the west frontage. The 5.8 m
  // turning radius is estimated; both straight kerbs end at the arc tangents.
  const returnX=21.45,returnZ=596.9,turnRadius=5.8
  corner(returnX,returnZ,1,turnRadius,2.35)
  const paintArc:SitePoint[]=[]
  for(let j=0;j<=10;j++) {
    const a=j*Math.PI/20,r=turnRadius+THREE.MathUtils.lerp(.70,1.35,j/10)
    paintArc.push([returnX+turnRadius-r*Math.cos(a),returnZ-turnRadius+r*Math.sin(a)])
  }
  marks.strip(paintArc,.064,.045)

  for(const side of [-1,1]) {
    const edge=(z:number):SitePoint=>[approachX(z)+3.55*side,z]
    bricks.strip([[approachX(344)+side*4.62,344],[approachX(403.2)+side*4.62,403.2]],1.07,.024)
    kerb(edge(344),edge(403.2),true)
    marks.strip([[approachX(343.2)+3.07*side,343.2],[approachX(403)+3.07*side,403]],.050,.044)
  }
  // The registered curve east of X168 leaves the building clear.
  const primary:SitePoint[]=[[-55,411.6],[-47.4,411.6],[1.7,411.7],[51.2,411.7],
    [168.1,411.8],[186.7,406.9],[198.5,402.1],[205,399.4]]
  function offset(path:SitePoint[],distance:number) {
    return path.map((p,i):SitePoint=>{
      const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)]
      const dx=b[0]-a[0],dz=b[1]-a[1],norm=Math.hypot(dx,dz)
      return [p[0]-distance*dz/norm,p[1]+distance*dx/norm]
    })
  }
  // Continue both arms from the sweeping return to the southern crossroad.
  // The road edges are white in C144; the planted median in the aerial image
  // also carries warm brick paving and a thin central planted bed.
  for(const road of imageRoads.slice(1,3)) {
    for(const side of [-1,1]) {
      const border=offset(road.points,side*road.halfWidth)
      const line=offset(road.points,side*(road.halfWidth-.70))
      for(let i=1;i<border.length;i++) {
        const a=border[i-1],b=border[i]
        if(i===border.length-1) {
          const joinsTurn=road===imageRoads[2] && side===-1
          const endZ=joinsTurn?returnZ-turnRadius:596.1
          kerb(a,[b[0],endZ],!joinsTurn)
          marks.strip([line[i-1],[line[i][0],endZ]],.064,.045)
        } else {
          kerb(a,b);marks.strip([line[i-1],line[i]],.064,.045)
        }
      }
    }
  }
  bricks.strip([[.7,472.3],[.7,592.2]],8.55,.022)
  for(const [z0,z1] of [[477.0,507.5],[531.0,589.0]]) {
    lawns.polygon([[-4.3,z0],[5.6,z0],[5.6,z1],[-4.3,z1]],.025)
    for(const x of [-4.3,5.6]) kerb([x,z0],[x,z1],true)
  }
  // East laboratory service way 1265068063 broadens into a parking apron.
  // The aerial shows cars and grass south of its end; no exit through that lawn.
  asphalt.polygon([[186.5,456.0],[226.2,456.0],[226.2,553.0],[206.3,556.2],
    [204.0,561.4],[186.1,561.4]],.030)
  for(const x0 of [202.7,216.5]) for(const [start,end] of [[466,493],[503,538]]) {
    for(let z=start;z<end;z+=2.65) marks.strip([[x0,z],[x0+4.7,z]],.042,.045)
    marks.strip([[x0+4.7,start],[x0+4.7,end-1.03]],.042,.045)
  }
  bricks.strip(offset(primary.slice(0,-1),5.77),1.18,.026)
  for(const [x0,x1] of [[-55,63.2],[69.6,165.0]]) kerb([x0,416.3],[x1,416.37],true)
  // Leave full openings from the central footway and the two N/S streets.
  for(const [x0,x1] of [[-39.9,-.1],[3.6,43.7],[58.7,166.0]]) {
    bricks.strip([[x0,405.96],[x1,405.99]],1.16,.026)
    kerb([x0,407.05],[x1,407.09],true)
  }
  const bend=offset(primary.slice(4,7),4.6)
  for(let j=1;j<bend.length;j++) {
    // Leave room for the east service-road junction before the last node.
    const a=bend[j-1],b=bend[j]
    if(j===1) kerb(a,b)
    else kerb(a,[THREE.MathUtils.lerp(a[0],b[0],.52),THREE.MathUtils.lerp(a[1],b[1],.52)],true)
  }
  // Just two short entrance aprons. The long western walk occupies the
  // grass outside the wings; its alignment/width have no OSM survey.
  bricks.strip([[66.4,416.20],[66.4,578.2]],1.55,.029)
  bricks.polygon([[64.85,432.15],[68.82,432.15],[68.82,438.45],[64.85,438.45]],.030)
  bricks.polygon([[64.85,573.3],[73.5,573.3],[73.5,579.3],[64.85,579.3]],.030)
  for(const [z,end] of [[435.3,68.82],[460.3,92.77],[550.5,92.77],[576.3,73.5]]) {
    bricks.strip([[55.5,z],[end,z]],1.76,.0305)
  }
  // Segmented east kerb of the west frontage. Interrupt it across the four
  // approaches rather than trapping the walker behind a raised kerb.
  for(const side of [-1,1]) {
    for(const [start,end] of [[420,432.5],[438.1,457.5],[463.0,548.0],[553.0,573.8],[579.1,595.3]]) {
      kerb([51.2+side*4.6,start],[51.2+side*4.6,end],true)
      marks.strip([[51.2+side*3.43,start],[51.2+side*3.43,end]],.062,.044)
    }
  }
  // South frontage eastbound. The gravelly gutter and white edge are on
  // the right of the camera; walk openings remain at the east-campus court.
  for(const side of [-1,1]) {
    const edgeZ=601.9+side*5.0
    for(const [a,b] of [[23.8,45.0],[57.9,243.2],[258.5,363.0],[368.5,461.1]]) {
      const joinsTurn=side===-1 && a===23.8
      const startX=joinsTurn?returnX+turnRadius:a
      kerb([startX,edgeZ],[b,edgeZ],!joinsTurn,true)
      marks.strip([[startX,601.9+side*3.65],[b,601.9+side*3.65]],.068,.045)
    }
    const bend:SitePoint[]=[],westEdge=474-4.15,radius=4.8
    for(let j=0;j<=10;j++) {
      const angle=j*Math.PI/20
      bend.push([westEdge-radius+radius*Math.sin(angle),602.05+side*(5+radius*(1-Math.cos(angle)))])
    }
    asphalt.polygon([...bend,[westEdge,602.05+side*5]],.032)
    for(let j=1;j<bend.length;j++) kerb(bend[j-1],bend[j])
  }
  for(const side of [-1,1]) {
    const edge=(z:number):SitePoint=>[eastRoadX(z)+side*eastHalfWidth,z]
    const walk=(z:number):SitePoint=>[eastRoadX(z)+side*(eastHalfWidth+1.18),z]
    bricks.strip([walk(409.4),walk(561.35)],1.18,.026)
    for(const [start,end] of [[411.2,459.6],[464.0,524.5],[527.9,560.9]]) kerb(edge(start),edge(end),true)
    marks.strip([[eastRoadX(411.5)+side*3.55,411.5],[eastRoadX(560.3)+side*3.55,560.3]],.064,.045)
  }

  // Native mapped tree row 1264848251 beside the traffic building.
  for(const [i,z] of [374.3,383.8,394.0,403.4].entries()) plantTree(-60.7+(z-374.3)*.0034,z,5.8+.35*(i%2),218+i)
  for(const z of [352,369,386,397]) {
    plantTree(31.5,z,5.9,207+Math.round(z));plantTree(38.3,z-5.4,6.1,172+Math.round(z))
  }
  // Individual young trees, three timber props and their collars follow
  // C142–147. Keep trunks and supports clear of entrances and both kerbs.
  const saplings:SitePoint[]=[[60.2,423.3],[61.4,439.8],[60.3,453.2],[60.4,469.5],[61.1,486.9],
    [61,504.3],[60.5,521.4],[61.4,540.6],[60.1,557.4],[59.8,568.4],
    [35.2,477.4],[30.4,496.9],[38.6,509.9],[30.7,525.4],[35.7,541.3],
    [29.8,553.2],[36.2,566.1],[31.8,582.3],[40.9,588.0],
    [89,420.8],[109.2,420.5],[141.1,421],[161.7,420.7],
    [185.7,426.4],[182,448.0],[186.1,465.4],[181.4,486.1],[185.7,505.2],[181.2,526.9],[185,544.8]]
  const up=new THREE.Vector3(0,1,0)
  // The views through these two irregular rows retain gaps onto the end wall
  // and the high window band. C153 also has two much narrower upright crowns.
  const additional:{point:SitePoint;height:number;habit:TreeHabit}[]=[
    {point:[29.2,532.8],height:5.65,habit:'sapling'},{point:[41.7,536.0],height:7.05,habit:'sapling'},
    {point:[32.8,547.5],height:4.75,habit:'sapling'},{point:[43.3,554.9],height:6.40,habit:'sapling'},
    {point:[27.6,562.9],height:5.10,habit:'sapling'},{point:[42.0,573.5],height:7.45,habit:'sapling'},
    {point:[28.1,580.9],height:5.95,habit:'sapling'},{point:[42.6,591.1],height:6.85,habit:'sapling'},
    {point:[32.3,594.2],height:4.55,habit:'sapling'},
    {point:[301.5,612.5],height:8.15,habit:'columnar'},{point:[328.8,613.7],height:9.30,habit:'columnar'},
  ]
  const stock=saplings.map((point,i)=>({point,height:4.25+.70*(i%3),habit:'sapling' as TreeHabit}))
  for(const [i,{point:[x,z],height,habit}] of [...stock,...additional].entries()) {
    plantTree(x,z,height,4*(i+29),habit)
    if(i%3===1 || habit==='columnar') {
      const scale=height*(habit==='columnar'?.012:.0095)
      object.position.set(x,.53,z);object.rotation.set(0,0,0);object.scale.set(scale*1.13,1.03,scale*1.13)
      object.updateMatrix();wraps.push(object.matrix.clone())
    }
    for(let j=0;j<3;j++) {
      const angle=i*.82+j*Math.PI*2/3
      const foot=new THREE.Vector3(x+1.01*Math.cos(angle),.01,z+1.01*Math.sin(angle))
      const collar=new THREE.Vector3(x+.085*Math.cos(angle),1.48,z+.085*Math.sin(angle))
      const leg=collar.clone().sub(foot)
      object.position.copy(foot).lerp(collar,.5);object.scale.set(.039,leg.length(),.039)
      object.quaternion.setFromUnitVectors(up,leg.normalize());object.updateMatrix();stakes.push(object.matrix.clone())
      solids.push({minX:foot.x-.06,maxX:foot.x+.06,minZ:foot.z-.06,maxZ:foot.z+.06})
    }
  }
  for(const [i,x] of [85,103,123,144,163,181,213,233,264,280,317,338,357,384,407,436,452].entries()) {
    const side=i%3===0?-1:1
    plantTree(x,601.9+side*(10.2+.6*(i%2)),6.2+.48*(i%4),4*(i+64))
  }
  // The small vented cabinet can be seen on the lawn at C144. Face west,
  // with a concrete base, overhanging lid and two flush service doors.
  const cx=61.4,cz=427.4
  box(cx,.095,cz,.86,.18,1.16,0x8f928b)
  box(cx,.75,cz,.65,1.20,.99,0xaeb4ad);box(cx,1.38,cz,.76,.09,1.08,0x9ca59f)
  for(const dz of [-.236,.236]) {
    box(cx-.339,.76,cz+dz,.023,1.02,.443,0x959f99)
    for(let i=0;i<4;i++) box(cx-.356,1.08-i*.035,cz+dz,.015,.015,.26,0x69726d)
  }
  solids.push({minX:cx-.43,maxX:cx+.43,minZ:cz-.58,maxZ:cz+.58})
  // C153 doesn't resolve a particular grate. This flush outlet is estimated.
  const gx=298.54,gz=606.65
  box(gx,.039,gz,.66,.014,.34,0x424942)
  for(let j=0;j<8;j++) box(gx-.283+j*.081,.048,gz,.035,.012,.30,0x808278)

  function instances(matrices:THREE.Matrix4[],geo:THREE.BufferGeometry,color:number,name:string) {
    const mesh=new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({color,roughness:.86}),matrices.length)
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.name=name;mesh.receiveShadow=mesh.castShadow=true
    mesh.computeBoundingSphere();group.add(mesh)
    return mesh
  }
  const kerbMesh=instances(kerbs,new THREE.BoxGeometry(),0xb1ae9f,'南横街及实验楼 · 分节缘石与平缘通口')
  const stoneTint=new THREE.Color()
  kerbs.forEach((m,i)=>{
    const n=Math.sin(m.elements[12]*52.3+m.elements[14]*37.1)*4261.4
    kerbMesh.setColorAt(i,stoneTint.setScalar(.82+.17*(n-Math.floor(n))))
  })
  kerbMesh.material.onBeforeCompile=shader=>{
    shader.uniforms.kerbAggregate={value:exteriorTexture('asphalt')}
    shader.vertexShader='varying vec3 kerbLocal,kerbWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      kerbLocal=position;
      kerbWorld=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;`)
    shader.fragmentShader='varying vec3 kerbLocal,kerbWorld; uniform sampler2D kerbAggregate;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        float grit=texture2D(kerbAggregate,kerbWorld.xz*.72+kerbWorld.y*vec2(0.,1.3)).g;
        float dampFoot=1.-smoothstep(-.30,.39,kerbLocal.y+1.9*(grit-.10));
        diffuseColor.rgb*=mix(vec3(.70+2.9*grit),vec3(.40,.43,.40)+1.8*grit,dampFoot);
      `)
  }
  addSouthVergeGrass(group)
  instances(stakes,new THREE.CylinderGeometry(.84,1,1,6),0x8a795f,'C142–147 青年树三向撑杆')
  instances(wraps,new THREE.CylinderGeometry(.93,1,1,7),0xc1bbb0,'C147、C153 青年树浅色树干下段')
  // Broken groups of low shrubs remain below the sill and off the turning
  // pavement. Several overlapping shoots give each group a distinct outline.
  const shrubs:THREE.Matrix4[]=[],leafTints:number[]=[],shoots:THREE.Matrix4[]=[]
  for(const [x,z,h,spread] of [[26.6,586.5,.51,.68],[30.2,589.3,.72,.92],[34.7,584.9,.55,1.05],
    [36.9,592.4,.68,.86],[40.2,590.1,.43,.77],[44.0,586.2,.82,1.12],[44.0,593.0,.48,.70]]) {
    const stem=h>.61?.17:.06
    box(x,stem*.7,z,.06,stem*1.6,.06,0x6f634d)
    for(let j=0;j<5;j++) {
      const angle=x*.52+j*2.4,r=j===0?0:spread*.55,scale=j===0?1:.58+.14*(j%3)
      object.position.set(x+r*Math.cos(angle),(h-stem)*(j===0?.54:.43)+stem,z+r*Math.sin(angle))
      object.rotation.set(.11*Math.cos(angle),angle,.14*Math.sin(angle))
      object.scale.set(spread*.52*scale,(h-stem)*.43*scale,spread*.44*scale);object.updateMatrix()
      shrubs.push(object.matrix.clone());leafTints.push([0x65804c,0x708445,0x5a7345,0x77894c,0x677e49][j])
    }
    for(let j=0;j<42;j++) {
      const angle=x*.52+j*2.39996,layer=(j+.4)/42,r=spread*.67*Math.sqrt(1-layer*layer)
      object.position.set(x+Math.cos(angle)*r,stem+(h-stem)*(.30+.55*layer),z+.91*Math.sin(angle)*r)
      object.rotation.set(.73+.47*(1-layer),Math.PI/2-angle,.24*Math.sin(j*3.2),'YXZ')
      const scale=.22+.05*(j%4)
      object.scale.set(scale,scale,1);object.updateMatrix();shoots.push(object.matrix.clone())
    }
    solids.push({minX:x-spread*.41,maxX:x+spread*.41,minZ:z-spread*.36,maxZ:z+spread*.36})
  }
  const foliage=new THREE.IcosahedronGeometry(1,2),leafPoints=foliage.getAttribute('position'),colors:number[]=[]
  for(let i=0;i<leafPoints.count;i++) {
    const x=leafPoints.getX(i),y=leafPoints.getY(i),z=leafPoints.getZ(i)
    const grain=.5+.5*Math.sin(15*x-8*y+13*z)*Math.cos(8*x+15*y)
    const r=.93+grain*.14
    leafPoints.setXYZ(i,x*r,y*r,z*r)
    const tint=.76+.12*y+.14*grain
    colors.push(tint*.95,tint,tint*.87)
  }
  foliage.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));foliage.computeVertexNormals()
  const bushes=instances(shrubs,foliage,0xffffff,'C147 山墙前草带 · 错落矮灌丛')
  bushes.material.vertexColors=true
  leafTints.forEach((color,i)=>bushes.setColorAt(i,new THREE.Color(color)))
  const hedgeLeaf=new THREE.PlaneGeometry(1,1).translate(-8/256,120/256,0)
  const hedgeMat=new THREE.MeshStandardMaterial({map:exteriorTexture('foliage'),alphaTest:.26,
    side:THREE.DoubleSide,roughness:.95})
  hedgeMat.alphaToCoverage=true
  const tips=new THREE.InstancedMesh(hedgeLeaf,hedgeMat,shoots.length)
  tips.name='C147 矮灌 · 冠缘短梢'
  shoots.forEach((m,i)=>tips.setMatrixAt(i,m));tips.receiveShadow=true;tips.computeBoundingSphere();group.add(tips)
  const metal=instances(fittings.map(p=>p.matrix),new THREE.BoxGeometry(),0xffffff,'C144 草坪设施与东侧路缘估算雨水篦')
  fittings.forEach((p,i)=>metal.setColorAt(i,new THREE.Color(p.color)))
  return {solids,kerbHeight:indexKerbTops(kerbMesh)}
}
