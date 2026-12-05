import { addForecourtPaverRelief } from './forecourt-pavers.ts'
import { loadForecourtPlants } from './forecourt-plants.ts'
import {isPlayerTarget} from './primary-target.ts'
import * as THREE from 'three'
import { sitePlanting,type TreeHabit } from './planting.ts'
import {flagCourt,addStoneBollards} from './flag-court.ts'
import {sedanFootprint} from './parked-sedan.ts'
import {pomegranateCourt} from './plaza-sculpture.ts'
import { addDormitoryWalk } from './dormitory-walk.ts'
import { exteriorTexture } from './exterior-finishes.ts'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { axisPools, eastBasin, southPlaza, polygonBlocker, westLake, type SitePoint } from './site-plan.ts'
import { addNeighborBuildings } from './neighbor-buildings.ts'
import { libraryCanopyRoofs } from './library-front.ts'
import { addLibraryApproach } from './library-street.ts'
import { addAcademicStreetDetails } from './academic-street-details.ts'
import { addStreetLights, streetLightLayout } from './street-lights.ts'
import { createStreetReflections, transportGutterShape } from './street-reflections.ts'
import { rainCutStone, plazaHydrology } from './plaza-stone.ts'
import { addPoolCoping } from './pool-bank.ts'
import { asphaltFinish, campusTurfMaterial, groundPatches } from './ground-finishes.ts'
import { scienceGutterShapes } from './science-grounds.ts'
import { transportEntranceRoofs } from './transport-building.ts'
import { addRearCourt, rearCourtHeight } from './rear-court.ts'
import { addMappedGrounds, nearMappedRoad } from './mapped-grounds.ts'
import { addPlazaLandscape } from './plaza-landscape.ts'
import { addSportsStreet } from './sports-street.ts'
import { addSouthernLabs, southernLabBlocked, southernLabFootprint, southernHallFootprint, southernLabGroundHeight, southernLabRoofs } from './southern-labs.ts'
import { addStreetBuildings } from './sports-street-buildings.ts'
import { addStadiumGate } from './stadium-gate.ts'
import { addSoutheastCourt,southeastMassing } from './southeast-court.ts'
import { addSportsPlanting, sportsApproach } from './sports-approach.ts'
import { mappedBuildings, mappedCourts } from './mapped-context.ts'
import { addAthleticsField, athleticsLocation } from './athletics-field.ts'
import { addAthleticsStands } from './athletics-stands.ts'
import { gymPlantingBeds, stadiumCrossing, stadiumEastWalk, stadiumForecourt,
  stadiumPavementEdge, stadiumPerimeter } from './athletics-approach.ts'

export const SITE_BOUNDS = { minX: -310, maxX: 482, minZ: -370, maxZ: 752 }
type Solid = typeof SITE_BOUNDS

function rectangle(x1: number, z1: number, x2: number, z2: number): SitePoint[] {
  return [[x1,z1], [x2,z1], [x2,z2], [x1,z2]]
}

function flat(ring: SitePoint[], y: number, material: THREE.Material, name: string) {
  const shape = new THREE.Shape(ring.map(([x,z]) => new THREE.Vector2(x, -z)))
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material)
  mesh.name = name
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = y
  mesh.receiveShadow = true
  return mesh
}

// Repeated site furnishings share a handful of draw calls irrespective of the tree count.
function instances(geometry: THREE.BufferGeometry, material: THREE.Material, name: string) {
  const transforms: THREE.Matrix4[] = []
  const dummy = new THREE.Object3D()
  return {
    place(x: number, y: number, z: number, width: number, height: number, depth: number, yaw = 0) {
      dummy.position.set(x, y, z)
      dummy.scale.set(width, height, depth)
      dummy.rotation.y = yaw
      dummy.updateMatrix()
      transforms.push(dummy.matrix.clone())
    },
    finish(group: THREE.Group) {
      const mesh = new THREE.InstancedMesh(geometry, material, transforms.length)
      mesh.name = name
      transforms.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.instanceMatrix.needsUpdate = true
      mesh.castShadow = mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      group.add(mesh)
    },
  }
}

function shoreline(group: THREE.Group, ring: SitePoint[], water: THREE.Material, path: THREE.Material, name: string, halfPath: number) {
  // A strip on both sides of the polygon edge follows the same corners as the water.
  // Bevels at concave corners are hidden by the flat water surface.
  const vertices: number[] = []
  for (let i = 0; i < ring.length; i++) {
    const before = ring[(i + ring.length - 1) % ring.length]
    const current = ring[i]
    const after = ring[(i + 1) % ring.length]
    const incoming = new THREE.Vector2(current[0] - before[0], current[1] - before[1]).normalize()
    const outgoing = new THREE.Vector2(after[0] - current[0], after[1] - current[1]).normalize()
    const bisector = incoming.clone().add(outgoing).normalize()
    const halfWidth = halfPath / Math.max(0.5, bisector.dot(incoming))
    vertices.push(current[0] - bisector.y * halfWidth, 0.025, current[1] + bisector.x * halfWidth)
    vertices.push(current[0] + bisector.y * halfWidth, 0.025, current[1] - bisector.x * halfWidth)
  }
  const indices: number[] = []
  for (let i = 0; i < ring.length; i++) {
    const a = 2 * i, b = 2 * ((i + 1) % ring.length)
    indices.push(a, b, a+1, b, b+1, a+1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  const uvs: number[] = []
  for (let i = 0; i < vertices.length; i += 3) uvs.push(vertices[i], -vertices[i + 2])
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  // Either polygon winding gets the same daylight on its horizontal coping.
  const normals = new Float32Array(vertices.length)
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  const bank = new THREE.Mesh(geometry, path)
  bank.name = name + ' · 岸线'
  bank.receiveShadow = true
  group.add(bank, flat(ring, 0.038, water, name))
}

export function buildSite(scene?:THREE.Scene,quality:'high'|'ultra'='high',scope:'core'|'campus'='campus') {
  const group = new THREE.Group()
  const landmarks: Record<string, THREE.Vector3> = {}
  group.name = '玉泉校区 · 卓越楼与周边校园'
  group.userData.attribution = '© OpenStreetMap contributors, ODbL 1.0 · https://www.openstreetmap.org/copyright'
  const solids: Solid[] = []
  const lawn = campusTurfMaterial()
  const paving = new THREE.MeshStandardMaterial({map:exteriorTexture('granite'),roughness:.82})
  paving.name = '广场花岗岩'
  const wetPavement={value:0}
  const forecourtStone=rainCutStone(wetPavement)
  addForecourtPaverRelief(group,forecourtStone)
  const stone = new THREE.MeshStandardMaterial({ color: 0xcac7b9, roughness: 0.93, side: THREE.DoubleSide })
  const coping = new THREE.MeshStandardMaterial({ color: 0xadae9e, roughness: 0.83 })
  const lane = new THREE.MeshStandardMaterial({ map:exteriorTexture('asphalt'), roughness:.91 })
  lane.name = '沥青'
  const water = new THREE.MeshStandardMaterial({ color: 0x8faeaf, roughness: 0.42 })
  group.add(flat(rectangle(-1600,-1600,1600,1600), -0.05, lawn, '校园地形 · 假定平地'))
  group.add(flat(rectangle(-32,-64,32,-26), 0.013, paving, 'R011 背侧台阶前坪 · 边界暂定'))
  group.add(flat(rectangle(-61,-0.5,61,52), 0.012, forecourtStone, '入口前坪'))
  group.add(flat(rectangle(-29,50,32,65), 0.018, forecourtStone, '前坪衔接'))
  group.add(flat(southPlaza, 0.023, forecourtStone, '南侧步行面 M003'))
  group.add(flat(rectangle(-46.7,124.1,52.9,127.8), 0.027, forecourtStone, '南侧横向步道 M003'))
  group.add(flat(rectangle(52.9,125,128,129), 0.026, paving, '水岸步道延伸 · 暂定'))
  // A54 shows paving across the library entrance. M004's linear footway ends
  // short of the door, so only the narrow link between those two edges is estimated.
  const libraryApron: SitePoint[] = [[-109.6,96.5],[-104.5,96.5],[-106.3,140.9],[-110,140.9]]
  group.add(flat(libraryApron,.015,paving,'图书馆门前铺地 A54 · 边界推定'))
  const approachMaterials = { paving, lawn, stone }
  for (const surface of sportsApproach) {
    group.add(flat(surface.ring, surface.y, approachMaterials[surface.finish], surface.name))
  }
  // At C42 the west curb opens into a paved apron in front of the L-shaped
  // block. Red pedestrian paving and the narrow parking strip end at the junction.
  const redPavers=paving.clone()
  redPavers.color.setHex(0xc2a096)
  group.add(flat([[187.6,-205.4],[195.8,-205.2],[202.0,-200.5],[203.8,-201.1],
    [203.8,-270.1],[195.1,-270.1],[195.1,-216.0],[187.6,-216.0]],.022,redPavers,'C42–45 沿街楼前红色步道'),
    flat([[200.4,-211.4],[202.6,-207.0],[204.0,-209.3],[204.0,-264.8],
      [200.4,-264.0]],.028,lane,'C43 西街沿停车铺面'))
  group.add(flat([[211.8,-289.0],[216.4,-288.3],[242.4,-289.0],[259.2,-295.5],
    [294.9,-298.8],[298.6,-319.0],[291.3,-330.2],[233.8,-331.8],[213.0,-325.6]],
    .017,paving,'北段温室前铺面 · C45–46 范围估算'))
  const stadiumPaving=paving.clone()
  stadiumPaving.color.set(0xf3eadd)
  stadiumPaving.bumpMap=stadiumPaving.map
  stadiumPaving.bumpScale=.013
  stadiumPaving.roughness=.68
  // The aggregate texture breaks up reflections. Asphalt picks up a softer
  // grazing highlight than the stone concourse; both use the existing sky.
  function addWetFinish(material:THREE.MeshStandardMaterial, response:THREE.Vector4) {
    material.onBeforeCompile=shader=>{
      shader.uniforms.wetPavement=wetPavement
      shader.uniforms.wetResponse={value:response}
      shader.uniforms.pavementSky={value:exteriorTexture('sky')}
      shader.fragmentShader='uniform sampler2D pavementSky; uniform float wetPavement; uniform vec4 wetResponse;\n'+
        shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 sight=normalize(vViewPosition);
          vec3 skyDir=inverseTransformDirection(reflect(-sight,normal),viewMatrix);
          vec2 skyUv=vec2(atan(skyDir.z,skyDir.x)*.159155+.5,asin(clamp(skyDir.y,-1.,1.))*.31831+.5);
          float grazing=pow(1.-abs(dot(sight,normal)),3.);
          float mineral=texture2D(map,vMapUv*.18).r;
          float wet=wetPavement*smoothstep(wetResponse.x,wetResponse.y,mineral);
          outgoingLight=mix(outgoingLight,outgoingLight*.88+texture2D(pavementSky,skyUv).rgb*(wetResponse.z+wetResponse.w*grazing),wet);
          #include <opaque_fragment>
        `)
    }
  }
  addWetFinish(stadiumPaving,new THREE.Vector4(.04,.29,.035,.22))
  asphaltFinish(lane,wetPavement)
  // C028–032: broken, narrow pools along the sports hall kerb. Their
  // outlines are estimates. Each also receives the nearby reflected streetscape.
  const sportsGutters = [[-33,2.7,.25],[-40,2.1,.33],[-47,3.9,.36],[-55,1.65,.23],[-74,2.1,.28]].map(
    ([z,length,width])=>{
      const x=211.87-(z+60)*.0033, rim:THREE.Vector2[]=[]
      for(let j=0;j<20;j++) {
        const a=j*Math.PI/10, uneven=1+.17*Math.sin(3*a+z)+.08*Math.cos(5*a)
        rim.push(new THREE.Vector2(x+width*uneven*Math.cos(a),-z+length*uneven*Math.sin(a)))
      }
      return new THREE.Shape(rim)
    })
  // Look through a shallow film onto the same aggregate as the adjoining lane.
  const gutterWet = new THREE.MeshStandardMaterial({map:lane.map,color:0xc5c9c6,roughness:.26})
  gutterWet.onBeforeCompile=shader=>{
    shader.uniforms.roadSky={value:exteriorTexture('sky')}
    shader.fragmentShader='uniform sampler2D roadSky;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 sight=normalize(vViewPosition);
      vec3 dir=inverseTransformDirection(reflect(-sight,normal),viewMatrix);
      vec2 uv=vec2(atan(dir.z,dir.x)*.159155+.5,asin(clamp(dir.y,-1.,1.))*.31831+.5);
      float sheen=pow(1.-abs(dot(normal,sight)),2.);
      outgoingLight=mix(outgoingLight*.72,texture2D(roadSky,uv).rgb,.09+.42*sheen);
      #include <opaque_fragment>`)
  }
  const southernWater=scienceGutterShapes()
  const gutterShapes=[...sportsGutters,transportGutterShape(),...southernWater]
  const gutterPools=new THREE.Mesh(new THREE.ShapeGeometry(gutterShapes),gutterWet)
  gutterPools.rotation.x=-Math.PI/2
  gutterPools.position.y=.036
  gutterPools.name='体育馆、交通楼与实验楼街区路缘 · 雨后积水'
  gutterPools.visible=false
  group.add(gutterPools)
  group.add(flat(stadiumForecourt,.016,stadiumPaving,'体育馆北侧 · 馆场步道'),
    flat(stadiumPerimeter,.014,stadiumPaving,'田径场西侧与北端 · 看台外步道'),
    flat(stadiumEastWalk,.015,stadiumPaving,'田径场东侧 · 沿看台步道'),
    flat(stadiumPavementEdge,.028,stone,'馆场步道东缘 · 窄石边'))
  for (const bed of gymPlantingBeds) group.add(flat(bed,.034,lawn,'体育馆外围绿带 · OSM'))
  // R001 shows paved access between the wing and a curved bank. Its exact junction is unknown.
  const bankAccess: SitePoint[] = [[112,52], [116,52], [116,67], [118,71],
    [123,78], [119,81], [113,74], [112,70]]
  group.add(flat(bankAccess, 0.030, paving, '东侧连接路至岸边铺装 · 路口暂定'))
  // R001 shows paving in front of the wing and adjacent planted strips. The
  // extent of this tapered apron is estimated, outside the M003 water polygon.
  const wingApproach: SitePoint[] = [
    [100.2,69.1], [97.7,73.9], [85,71.2], [75.2,67.3], [60,58], [61,57],
    [75.8,61.2], [87.8,65.5],
  ]
  group.add(flat(wingApproach, 0.021, paving, '东南池西北岸至翼楼步道 R001 · 范围暂定'))
  shoreline(group, eastBasin, water, paving, '东南标绘水池 M003', 3.45)
  shoreline(group, westLake, water, stone, '西侧标绘水池 M004 · 池名待核', 1.8)

  const box = new THREE.BoxGeometry()
  const edging = instances(box, coping, '水池压顶与花坛石边')
  const seats = instances(box, new THREE.MeshStandardMaterial({ color: 0x958b79 }), '树荫长椅')
  const plants = sitePlanting()
  const striping = instances(box, new THREE.MeshStandardMaterial({color:0xcec9b2,roughness:.81}), '路缘和路面标线')
  // Understated roadway markings also give scale where the plaza crosses the lane.
  for(const z of [-67.8,52.4]) {
    for(let x=-4;x<=4;x+=.82) striping.place(x,.047,z,.39,.012,4.5)
  }
  for(let i=0;i<11;i++){
    const stripeX=stadiumCrossing.x+stadiumCrossing.width*(i/10-.5)
    striping.place(stripeX,.055,stadiumCrossing.z,.35,.014,stadiumCrossing.length)
  }

  const waterShapes = axisPools.map(({ minX, maxX, minZ, maxZ }) => {
    const length = maxZ - minZ, width = maxX - minX, centerZ = (minZ + maxZ) / 2
    for (const x of [-15, 15]) edging.place(x, 0.036, centerZ, 0.13, 0.012, length + 5)
    solids.push({ minX: minX - 0.21, maxX: maxX + 0.21, minZ: minZ - 0.21, maxZ: maxZ + 0.21 })
    const ring = rectangle(minX + 0.11, minZ + 0.11, maxX - 0.11, maxZ - 0.11)
    return new THREE.Shape(ring.map(([x,z]) => new THREE.Vector2(x, -z)))
  })
  addPoolCoping(group,axisPools)
  // Both sections occupy one plane and therefore share a single reflected scene pass.
  const mirror = new Reflector(new THREE.ShapeGeometry(waterShapes), {
    color: 0xa4b4af, textureWidth:quality==='ultra'?1152:768, textureHeight:quality==='ultra'?768:512,
    multisample:0, clipBias:.002,
  })
  mirror.name = '南广场中轴水景 R002 · 暂定尺寸'
  mirror.rotation.x = -Math.PI / 2
  mirror.position.y = 0.095
  group.add(mirror)
  const poolsOnly = mirror.geometry
  // Rain on the south apron uses the existing pool reflection. Each surface
  // keeps its own geometry and shade, with one reflected camera pass in total.
  const wetRings = [
    rectangle(-60,8.6,60,48),rectangle(-31,-63,31,-37.1),
    rectangle(-25.8,63,-5.1,194.8),rectangle(5.1,63,29.9,194.8),
    rectangle(-5.1,121,5.1,131), rectangle(-5.1,155.5,5.1,194.8),
    rectangle(-102,47.70,102,55.9), rectangle(-99,-71.0,99,-64.8),
  ]
  const wetShapes=wetRings.map(ring=>new THREE.Shape(ring.map(([x,z])=>new THREE.Vector2(x,-z))))
  // Water and wet stone occupy distinct vertices. Mark each material region
  // directly instead of assuming everything on one side of an axis is paving.
  const reflectingGutters=[...sportsGutters,southernWater.at(-1)!]
  const wetSurfaces = new THREE.ShapeGeometry([...waterShapes,...wetShapes,...reflectingGutters])
  const positions=wetSurfaces.getAttribute('position')
  const poolVertices=poolsOnly.getAttribute('position').count
  const type=new Float32Array(positions.count)
  const bounds=new Float32Array(positions.count*4)
  const wideStart=poolVertices+wetRings.length*4
  const gutterHeight=.036
  for(let i=poolVertices;i<wideStart;i++){
    positions.setZ(i,-.054)
    type[i]=1
    const [a,,b]=wetRings[Math.floor((i-poolVertices)/4)]
    bounds.set([a[0],a[1],b[0],b[1]],i*4)
  }
  for(let i=wideStart;i<positions.count;i++) {
    positions.setZ(i,gutterHeight+.0015-mirror.position.y)
    type[i]=2
  }
  wetSurfaces.setAttribute('wetPaving',new THREE.BufferAttribute(type,1))
  poolsOnly.setAttribute('wetPaving',new THREE.Float32BufferAttribute(new Float32Array(poolVertices),1))
  wetSurfaces.computeBoundingSphere()
  wetSurfaces.setAttribute('wetBounds',new THREE.BufferAttribute(bounds,4))
  poolsOnly.setAttribute('wetBounds',new THREE.Float32BufferAttribute(new Float32Array(poolVertices*4),4))
  const gutterFadeEnd = 43
  const waterShader=mirror.material as THREE.ShaderMaterial
  waterShader.uniforms.rainTime={value:0}
  waterShader.uniforms.plazaPatches={value:groundPatches()}
  waterShader.vertexShader=waterShader.vertexShader.replace('varying vec4 vUv;',
    'attribute vec4 wetBounds; varying vec4 edgeBounds; attribute float wetPaving; varying float pavement; varying vec4 vUv; varying vec2 surfaceXY;')
    .replace('vUv = textureMatrix','edgeBounds=wetBounds; pavement=wetPaving; surfaceXY=position.xy; vUv = textureMatrix')
  waterShader.fragmentShader=waterShader.fragmentShader.replace('varying vec4 vUv;', `
    ${plazaHydrology}
    uniform float rainTime;
    uniform mat4 textureMatrix;
    varying vec4 edgeBounds; varying float pavement;
    varying vec4 vUv; varying vec2 surfaceXY;
    float hashWet(vec2 p){return fract(sin(dot(p,vec2(23.17,85.31)))*23111.74);}
    float wetNoise(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hashWet(i),hashWet(i+vec2(1,0)),f.x),mix(hashWet(i+vec2(0,1)),hashWet(i+1.),f.x),f.y);}
    vec2 impact(vec2 p,float time) {
      // Water ring speed and radius are in metres. Unresolved rings decay
      // with footprint so a camera grazing the pool doesn't see a moire grid.
      vec2 cell=p*2.37;
      vec2 id=floor(cell);
      vec2 local=(fract(cell)-.5-(vec2(hashWet(id),hashWet(id+7.))-.5)*.38)/2.37;
      float phase=fract(time*.91+hashWet(id+2.6));
      float radius=length(local),travel=radius-phase*.145;
      float wave=sin(travel*226.)*exp(-abs(travel)*85.)*(1.-phase);
      float resolved=1.-smoothstep(.004,.047,fwidth(radius));
      return wave*local/max(radius,.002)*resolved;
    }
    vec2 reflectedUV(vec3 ray) {
      vec4 q=textureMatrix*vec4(ray.x,-ray.z,ray.y,0.);
      return q.xy/max(.03,q.w);
    }
    `).replace('#include <tonemapping_fragment>', `
      vec2 p=surfaceXY;
      vec2 sampleUv=vUv.xy/vUv.w;
      vec2 grain=vec2(wetNoise(p*vec2(2.9,4.2)),wetNoise(p*1.9+7.))-.5;
      vec2 metres=vec2(p.x,-p.y);
      vec2 rings=impact(metres,rainTime);
      ${quality==='ultra'?'rings+=.55*impact(metres*1.27+vec2(1.2,.43),rainTime*1.18);':''}
      float ripple=rings.y;
      vec3 surfacePoint=vec3(p.x,pavement<.5?.095:.041,-p.y);
      vec3 viewToFilm=normalize(surfacePoint-cameraPosition);
      vec2 waves=.0019*grain+.007*rings;
      if(pavement<.5){
        // Centimetre-scale capillary waves move downwind in packets. Their
        // projected slope breaks up the unbroken building image in the pool.
        vec2 wind=vec2(.89,.46),crosswind=vec2(-.31,.95);
        float warp=wetNoise(metres*.81-rainTime*.08);
        float packet=smoothstep(.18,.83,warp);
        float resolved=1.-smoothstep(.025,.105,max(fwidth(metres.x),fwidth(metres.y)));
        waves+=packet*resolved*(.0047*wind*sin(dot(metres,wind)*24.+11.*warp-rainTime*3.5)+
                    .0024*crosswind*sin(dot(metres,crosswind)*35.-8.*warp+rainTime*3.2));
      }
      vec3 waterNormal=normalize(vec3(waves.x,1.,waves.y));
      vec2 flatUv=reflectedUV(reflect(viewToFilm,vec3(0.,1.,0.)));
      vec2 disturbed=reflectedUV(reflect(viewToFilm,waterNormal));
      vec2 shift=clamp(disturbed-flatUv,vec2(-.021),vec2(.021));
      vec3 reflected=texture2D(tDiffuse,sampleUv+shift).rgb;
      if(pavement>1.5){
        vec3 world=vec3(p.x,0.036,-p.y);
        float distanceToEye=distance(cameraPosition,world);
        float nearWeight=1.-smoothstep(31.,${gutterFadeEnd.toFixed(1)},distanceToEye);
        float cosine=clamp((cameraPosition.y-world.y)/max(.02,distanceToEye),0.,1.);
        float alpha=nearWeight*(.10+.73*pow(1.-cosine,3.));
        // Retain correctly projected trees and facades. The thin water
        // material beneath this layer independently resolves the bright LED.
        // Average the reflected scene over a small wind-roughened footprint.
        // The clearer lamp image beneath already responds to the individual drops.
        vec2 footprint=vec2(.0018,.0038)*(1.-cosine);
        reflected=.5*reflected+.25*(texture2D(tDiffuse,sampleUv+shift+footprint).rgb
                                    +texture2D(tDiffuse,sampleUv+shift-footprint).rgb);
        float luminance=dot(reflected,vec3(.2126,.7152,.0722));
        gl_FragColor=vec4(reflected/max(1.,luminance/.82),alpha);
      } else if(pavement>.5){
        float wet=.60*wetNoise(p*vec2(.17,.33))+.27*wetNoise(p*vec2(.52,.71))+.13*wetNoise(p*1.9);
        vec2 world=vec2(p.x,-p.y);
        float pools=smoothstep(.51,.72,wet);
        bool forecourt=world.y>8. && world.y<195. && abs(world.x)<102.;
        if(forecourt) pools=plazaMoisture(world).y;
        float cosine=clamp(abs(cameraPosition.y-.09)/max(.2,distance(cameraPosition,vec3(world.x,.09,world.y))),0.,1.);
        float fresnel=.027+.973*pow(1.-cosine,5.);
        // The brushed stone breaks a facade image into wide low-contrast
        // highlights. Only deeper connected films retain a sharp reflection.
        vec2 spread=vec2(.008,.015)*mix(1.,.13,pools);
        vec3 scattered=.25*(texture2D(tDiffuse,sampleUv+vec2(spread.x,spread.y)).rgb
                            +texture2D(tDiffuse,sampleUv+vec2(-spread.x,spread.y)).rgb
                            +texture2D(tDiffuse,sampleUv+vec2(spread.x,-spread.y)).rgb
                            +texture2D(tDiffuse,sampleUv-spread).rgb);
        reflected=mix(scattered,reflected,(forecourt?.055:.12)+.66*pools);
        vec2 edges=min(world-edgeBounds.xy,edgeBounds.zw-world);
        float fade=smoothstep(.04,1.7,min(edges.x,edges.y));
        float weight=(.027+.47*pools)*(.20+.80*fresnel)*fade;
        if(forecourt) {
          float road=step(47.8,world.y)*(1.-step(57.0,world.y));
          // Scuffed blacktop is rough away from the shallow low edge.
          float runnel=1.-smoothstep(.20,1.1,abs(world.y-48.04));
          float joined=pools*(.38+.62*pools)*(1.-road*(.79-.79*runnel));
          float edge=smoothstep(.02,1.0,min(edges.x,edges.y));
          if(road>.5) edge=1.-smoothstep(97.,102.,abs(world.x));
          weight=(.002+.59*joined)*(.15+.85*fresnel)*edge;
        }
        gl_FragColor=vec4(reflected,weight);
      } else {
        float incidence=clamp(-dot(viewToFilm,waterNormal),0.,1.);
        float waterFresnel=.021+.979*pow(1.-incidence,5.);
        gl_FragColor.rgb=mix(vec3(.033,.054,.049),reflected,.25+.74*waterFresnel)+vec3(.008)*ripple;
      }
      #include <tonemapping_fragment>`)
  const drawReflection=mirror.onBeforeRender
  // A horizontal surface can only sample rays pointing up from its mirrored
  // camera. Keep a generous guard for all ripple and roughness offsets.
  // Crop the virtual frustum and RT viewport together; this preserves texels.
  const foliageState:{lod:THREE.LOD;near:boolean;far:boolean}[]=[]
  const originalViewport=new THREE.Vector4()
  function drawWetView(this:typeof mirror,...args:Parameters<typeof drawReflection>) {
    const [,world,eye]=args,rt=mirror.getRenderTarget()
    const basis=eye.matrixWorld.elements,projection=eye.projectionMatrix.elements
    const horizontal=Math.abs(basis[1]/projection[0])
    const horizon=basis[5]>.2?(basis[9]+horizontal)*projection[5]/basis[5]:1
    const height=Math.min(rt.height,Math.max(1,Math.ceil(rt.height*(.5+.5*horizon+.075))))
    const crop=height<rt.height*.92
    const before=world.onBeforeRender
    if(crop) {
      originalViewport.copy(rt.viewport)
      rt.viewport.set(0,0,rt.width,height)
      world.onBeforeRender=function(...parameters) {
        before.apply(this,parameters)
        const virtualEye=parameters[2]
        if(virtualEye!==mirror.getReflectionCamera(eye))return
        const e=virtualEye.projectionMatrix.elements,scale=rt.height/height
        for(let j=0;j<4;j++) e[4*j+1]=scale*e[4*j+1]+(scale-1)*e[4*j+3]
      }
    }
    // In a 512px wet-ground reflection, woody forklets and individual
    // distant leaves resolve as canopy silhouettes. Keep the existing near
    // trees and use the already-authored distant crowns only for far cells.
    for(const lod of reflectionFoliage) {
      const dx=Math.max(0,Math.abs(eye.position.x-lod.position.x)-44)
      const dz=Math.max(0,Math.abs(eye.position.z-lod.position.z)-42)
      if(dx*dx+dz*dz<70*70 || !lod.levels[0].object.visible)continue
      const [near,far]=lod.levels
      foliageState.push({lod,near:near.object.visible,far:far.object.visible})
      lod.autoUpdate=false
      near.object.visible=false;far.object.visible=true
    }
    try {drawReflection.apply(this,args)}
    finally {
      for(const state of foliageState) {
        state.lod.autoUpdate=true
        state.lod.levels[0].object.visible=state.near;state.lod.levels[1].object.visible=state.far
      }
      foliageState.length=0
      if(crop){world.onBeforeRender=before;rt.viewport.copy(originalViewport)}
    }
  }
  const intervals=new THREE.Frustum()
  const vp=new THREE.Matrix4()
  const rects=[...axisPools.map(a=>rectangle(a.minX,a.minZ,a.maxX,a.maxZ)),...wetRings]
  const boxes=rects.map(ring=>new THREE.Box3().setFromPoints(ring.map(([x,z])=>new THREE.Vector3(x,.08,z))))
  const gutterBoxes=reflectingGutters.map(shape=>new THREE.Box3().setFromPoints(
    shape.getPoints().map(p=>new THREE.Vector3(p.x,gutterHeight,-p.y))))
  const projectionShift=new THREE.Matrix4().makeTranslation(0,0,mirror.position.y-gutterHeight)
  // The texel-to-world correspondence is exact while the view, lens and
  // receiver plane stay fixed. Rain ripple displacement and the projected
  // street lamps still run on every display frame. Refresh the reflected rain
  // and moving items at 8 Hz while stationary, immediately on any camera move.
  let lastEye:THREE.Camera|undefined
  const lastWorld=new THREE.Matrix4(),lastLens=new THREE.Matrix4()
  let lastGutter=false,lastSample=-Infinity,lastRainTime=-Infinity
  let preparedEye:THREE.Camera|undefined
  mirror.onBeforeRender=function(...args){
    const camera=args[2]
    // Another mirror can render between the early pass and the transparent
    // water surface. Its capture belongs to a different eye.
    if(preparedEye===camera && lastEye===camera && !this.forceUpdate)return
    intervals.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const visibleCount = mirror.geometry===wetSurfaces ? boxes.length : axisPools.length
    const nearbyWater=mirror.geometry===wetSurfaces && gutterBoxes.some(box=>
      box.distanceToPoint(camera.position)<gutterFadeEnd && intervals.intersectsBox(box))
    if(!nearbyWater && !boxes.some((r,i)=>i<visibleCount && intervals.intersectsBox(r)))return
    const now=performance.now(),rain=waterShader.uniforms.rainTime.value
    if(lastEye===camera && !this.forceUpdate && nearbyWater===lastGutter &&
       camera.matrixWorld.equals(lastWorld) && camera.projectionMatrix.equals(lastLens) &&
       now-lastSample<125 && rain>=lastRainTime && rain-lastRainTime<.125)return
    if(nearbyWater){
      // Reflector uses the object's world origin as its reflection plane.
      // Shift the remote view to the gutter level, then restore the mesh and
      // its projected texture transform for drawing the original vertices.
      const oldY=this.matrixWorld.elements[13]
      this.matrixWorld.elements[13]=gutterHeight
      try {
        drawWetView.apply(this,args)
        waterShader.uniforms.textureMatrix.value.multiply(projectionShift)
      } finally {this.matrixWorld.elements[13]=oldY}
    } else drawWetView.apply(this,args)
    lastEye=camera;lastWorld.copy(camera.matrixWorld);lastLens.copy(camera.projectionMatrix)
    lastGutter=nearbyWater;lastSample=now;lastRainTime=rain
  }
  if(scene) {
    const before=scene.onBeforeRender
    scene.onBeforeRender=function(...args) {
      before.apply(this,args)
      const [renderer,world,camera]=args
      if(!isPlayerTarget(renderer.getRenderTarget()))return
      preparedEye=undefined
      // Three has updated the world and camera matrices. Drawing the virtual
      // view here lets the multisampled screen attachments stay bound later.
      // Fresh shadow maps are created inside the main draw, so keep the
      // original material callback on shadow invalidation frames.
      if(renderer.shadowMap.autoUpdate || renderer.shadowMap.needsUpdate) {
        // A lamp can acquire its shadow slot after the walker has stopped.
        // Three clears needsUpdate before drawing water, so invalidate here.
        lastEye=undefined
        return
      }
      const sameView=camera.matrixWorld.equals(lastWorld) && camera.projectionMatrix.equals(lastLens)
      if(lastEye!==camera || !mirror.visible || !group.visible || !waterShader.visible ||
         !camera.layers.test(mirror.layers) || sameView)return
      intervals.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      if(mirror.frustumCulled && !intervals.intersectsObject(mirror))return
      for(const lod of reflectionFoliage)if(lod.autoUpdate)lod.update(camera)
      mirror.onBeforeRender(renderer,world,camera,mirror.geometry,waterShader,group)
      preparedEye=camera
    }
  }
  function setRainSurface(wet:boolean) {
    lastEye=undefined
    wetPavement.value=Number(wet)
    gutterPools.visible=wet
    mirror.visible=true
    mirror.geometry=wet ? wetSurfaces : poolsOnly
    waterShader.transparent=wet
    waterShader.depthWrite=!wet
  }
  group.userData.waterClock=waterShader.uniforms.rainTime
  const lampReflections=createStreetReflections(lane,gutterWet,streetLightLayout,paving)
  lampReflections.addPaving(forecourtStone)
  const streetLights=addStreetLights(group,scene ?? group,quality)
  solids.push(...streetLights.solids)

  flagCourt(group,landmarks)
  addStoneBollards(group,solids)
  solids.push(sedanFootprint)
  for (const x of [-7.3,0,7.3]) {
    edging.place(x,.18,63,.82,.36,.82)
    solids.push({minX:x-.41,maxX:x+.41,minZ:62.59,maxZ:63.41})
  }
  function tree(x: number, z: number, height: number, index: number,habit?:TreeHabit) {
    plants.tree(x,z,height,index,false,habit)
    const radius=height*(habit?.014:.029)
    solids.push({ minX:x-radius,maxX:x+radius,minZ:z-radius,maxZ:z+radius })
  }
  const sculpture=pomegranateCourt()
  group.add(sculpture)
  const sculptureBlocked=(x:number,z:number,r:number)=>Math.hypot(x/(2.72+r),(z-122)/(1.68+r))<1
  function plantBesideRoad(x: number, z: number, height: number, index: number) {
    if (!nearMappedRoad(x,z,.65) && !isBuildingBlocked(x,z,.7) && !isWaterBlocked(x,z,.7)) tree(x,z,height,index)
  }
  const neighborBlocked = addNeighborBuildings(group,solids,wetPavement)
  const standBlocked = addAthleticsStands(group)
  let southeastCourtBlocked=(x:number,z:number,r:number)=>coarseCourt(x,z,r)
  const coarseCourt=polygonBlocker(southeastMassing.map(block=>block.outline))
  let hasSouthDetail=false
  const massing=new THREE.Group()
  if(scope==='core') {
    const finish=new THREE.MeshStandardMaterial({color:0x897b76,roughness:.89})
    for(const {outline,height} of [{outline:southernLabFootprint,height:21},
      {outline:southernHallFootprint,height:10},...southeastMassing]) {
      const shape=new THREE.Shape(outline.map(([x,z])=>new THREE.Vector2(x,-z)))
      const geo=new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false})
      geo.rotateX(-Math.PI/2);massing.add(new THREE.Mesh(geo,finish))
    }
    massing.name='远处实验楼与东南庭院 · 建筑轮廓';group.add(massing)
  }
  // Load detailed architecture before it reaches walking distance. One-way
  // promotion keeps return visits and rapid travel free of rebuilding.
  function ensureSouthDetail(z:number) {
    if(hasSouthDetail || (scope==='core' && z<238)) return false
    const southernPlants=sitePlanting()
    solids.push(...addSouthernLabs(group,wetPavement))
    southeastCourtBlocked=addSoutheastCourt(group,paving,(x,z,h,i)=>{
      southernPlants.tree(x,z,h,i)
      const radius=h*.029
      solids.push({minX:x-radius,maxX:x+radius,minZ:z-radius,maxZ:z+radius})
    },wetPavement)
    southernPlants.finish(group)
    group.remove(massing)
    for(const object of massing.children) if(object instanceof THREE.Mesh) object.geometry.dispose()
    if(massing.children[0] instanceof THREE.Mesh) massing.children[0].material.dispose()
    hasSouthDetail=true
    return true
  }
  ensureSouthDetail(0)
  const streetBuildingBlocked = addStreetBuildings(group)
  const stadiumGate = addStadiumGate(group)
  // Match the straight soffit above the recessed west facade. Splitting the
  // narrow rain mask follows the 0.3 m skew of the mapped eave along the road.
  const gym = mappedBuildings.find(building=>building.id===1263691247)!
  const [nwX,nwZ] = gym.points.at(-1)!, [swX,swZ] = gym.points[0]
  const roofRects = Array.from({length:3},(_,i)=>{
    const x=nwX+(swX-nwX)*(i+.5)/3
    return {minX:x-.86,maxX:x+3.8,minZ:nwZ+(swZ-nwZ)*i/3,
      maxZ:nwZ+(swZ-nwZ)*(i+1)/3,top:14.5}
  })
  roofRects.push(...libraryCanopyRoofs,...transportEntranceRoofs,...southernLabRoofs)
  const isBuildingBlocked = (x:number,z:number,radius:number) =>
    neighborBlocked(x,z,radius) || standBlocked(x,z,radius) || southernLabBlocked(x,z,radius) || southeastCourtBlocked(x,z,radius)
      || streetBuildingBlocked(x,z,radius) || stadiumGate.blocked(x,z,radius) || sculptureBlocked(x,z,radius)
  const isWaterBlocked = polygonBlocker([eastBasin,westLake])
  const grounds=addMappedGrounds(group,{lane,paving,lawn},tree,lampReflections.addPaving)
  solids.push(...grounds.solids)
  solids.push(...addLibraryApproach(group,paving,tree))
  addAcademicStreetDetails(group,lane)
  solids.push(...addRearCourt(group,paving,tree))
  solids.push(...addSportsPlanting(group,tree))
  let northDetail=false
  function ensureNorthDetail(x:number,z:number) {
    if(northDetail || (scope==='core' && z> -150 && (x<108 || z>148)))return false
    const northPlants=sitePlanting()
    solids.push(...addSportsStreet(group),...addDormitoryWalk(group,(px,pz,h,i,habit)=>{
      northPlants.tree(px,pz,h,i,false,habit)
      const radius=h*(habit?.014:.029)
      solids.push({minX:px-radius,maxX:px+radius,minZ:pz-radius,maxZ:pz+radius})
    }))
    northPlants.finish(group)
    northDetail=true
    return true
  }
  ensureNorthDetail(0,0)
  for (const [i,z] of [-287,-295,-303,-311,-319,-327].entries()) {
    plantBesideRoad(197.2+.4*Math.sin(i),z,7.4+(i%3)*.84,i*4+92)
  }
  solids.push(...addAthleticsField(group))
  // The strip along the north wall is planted on the registered image. Keep
  // the open forecourt and the junction of the two rows of seats unobstructed.
  for(let i=0;i<12;i++) plants.tree(292+i*3.88,-62.3+.5*Math.sin(i*1.7),1.15+i%3*.24,81+i,true)
  // R011 locates planting on both sides of the road. Individual trees are illustrative.
  for (const [i, [x, z, height]] of [[-48,-74,7.6],[-31,-69,6.2],[-19,-80,9.1],
    [9,-75,6.4],[18,-87,9.2],[42,-70,8.1],[58,-77,7.3],[-44,-49,5.6],[40,-48,5.4]].entries()) {
    plantBesideRoad(x, z, height, i)
  }
  // Large crowns in the foreground frame the road-side approach in R011.
  // Their positions are compositional estimates around the still-open centreline.
  for (const [x,z,h] of [[-17,-100,15],[1,-95,13],[-17,-88,12.5],[-74,-91,8.5],[21,-83,12],[-52,-88,8]]) {
    plantBesideRoad(x, z, h, 3)
  }
  for (let i = 0; i < 7; i++) {
    for (const x of [-98, 96]) plantBesideRoad(x + (i % 2) * 2, 42 - i * 12, 7 + i % 3, i)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i+=2) {
      const z = 68 + i * 16.3
      const x = side * 23, length = 2.6
      seats.place(x, 0.50, z, 0.62, 0.12, length)
      for (const end of [-0.82, 0.82]) edging.place(x, 0.23, z + end, 0.4, 0.45, 0.32)
      solids.push({ minX: x - 0.31, maxX: x + 0.31, minZ: z - length / 2, maxZ: z + length / 2 })
    }
    for (let i = 0; i < 6; i++) {
      const northRoadSide = side < 0 ? -72 : -47
      plantBesideRoad(side * (117 + i * 7.4), northRoadSide - (i % 3) * 4.8, 6.4 + (i % 3), i + 1)
    }
  }
  for (const [i, position] of ([[58,63],[71,73],[93,65],[100,131],[120,137],[-89,47],[-105,61],[-143,74]] satisfies SitePoint[]).entries()) {
    plantBesideRoad(position[0], position[1], 4.9 + (i % 4) * 0.6, i)
  }

  // Plausible planting beds outside the annex windows, clear of entrances.
  // Their positions and species are landscape dressing, not surveyed features.
  for(const side of [-1,1]){
    for(const i of [0,1,2]){
      const x=side*[48,70,83][i], z=40.4+(i%2)*.8
      const length=9.8, depth=3.1
      edging.place(x,.16,z,length,.32,depth)
      group.add(flat(rectangle(x-length/2+.16,z-depth/2+.16,x+length/2-.16,z+depth/2-.16),.325,lawn,'花池'))
      for(let j=0;j<6;j++) plants.tree(x-4+j*1.55,z+(j%2)*.38,1.35+(j%3)*.23,j,true)
      tree(x,z,4.6+(i%2)*1.05,i+16)
      solids.push({minX:x-length/2,maxX:x+length/2,minZ:z-depth/2,maxZ:z+depth/2})
    }
  }
  addPlazaLandscape(group,solids,(x,z,h,index,shrub,forecourt)=>plants.tree(x,z,h,index,shrub,undefined,forecourt))
  const reflectionFoliage=plants.finish(group)
  const forecourtReady=loadForecourtPlants(reflectionFoliage)
  for (const batch of [edging, seats, striping]) batch.finish(group)

  const enclosed = new Set(['bridge','xfCorridor','dfCorridor','xfStairs','dfStairs','xfWC','dfWC'])
  function updateReflections(room:string,movingGeometry=false) {
    if(movingGeometry)lastEye=undefined
    mirror.visible=!enclosed.has(room)
    lampReflections.update(waterShader.uniforms.rainTime.value)
  }

  const courtNames = {basketball:'篮球场',badminton:'羽毛球场',tennis:'网球场'}
  const places = [
    {label:'体育馆北侧 · 馆场步道',points:stadiumForecourt,reach:0},
    {label:'田径场看台外步道',points:stadiumPerimeter,reach:0},
    {label:'田径场看台外步道',points:stadiumEastWalk,reach:0},
    ...mappedBuildings.filter(b=>b.name).map(b=>({label:b.name+'外',points:b.points,reach:9})),
    {label:'南校区实验楼 A 座外',points:southernLabFootprint,reach:9},
    ...mappedCourts.map(c=>({label:courtNames[c.kind],points:c.points,reach:2})),
    {label:'西侧水岸',points:westLake,reach:8}, {label:'东南水岸',points:eastBasin,reach:8},
    {label:'南广场',points:southPlaza,reach:6},
  ].map(p=>({label:p.label,contains:polygonBlocker([p.points]),reach:p.reach}))
  function outdoorLocation(x:number,z:number) {
    if(x>=117.1 && x<=202.2 && z>=-281 && z<=-270) return '9 号宿舍南侧单车巷'
    if(x>=111.8 && x<=122.2 && z>=-344 && z<=-282) return '8、9 号宿舍之间'
    return athleticsLocation(x,z) ?? places.find(p=>p.contains(x,z,p.reach))?.label ??
      (rearCourtHeight(x,z)>0?'食堂与创艺中心之间':'校园室外')
  }
  return { group, forecourtReady, solids, roofRects, stadiumGate, isWaterBlocked, isBuildingBlocked, rearCourtHeight, southernLabGroundHeight,
    ensureSouthDetail,ensureNorthDetail,hasSouthDetail:()=>hasSouthDetail,
    scienceKerbHeight:grounds.scienceKerbHeight,outdoorLocation,landmarks,setRainSurface,updateReflections,streetLights,lampReflections,reflectionTarget:mirror.getRenderTarget() }
}
