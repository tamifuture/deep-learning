import * as THREE from 'three'
import type { Footprint } from '../movement.ts'
import { crestFaceMaterial, crestRimGeometry, plazaCrest } from './zhuoyue-crest.ts'
import { addMasonryRelief } from './masonry-relief.ts'

// Local metres. The central south wall is z=0, the forecourt is +Z.
// Counts and heights other than the documented 12 storeys are modelling assumptions.
const floorPitch = 4.16
const annexPitch = 3.78
const groundFloor = 4.6
const towerX = 29.4
const centralRadius = 7.0
const crownBase = groundFloor + 11 * floorPitch + 0.70
const centralRise = 6.17
const crownDepth = -10.2
const towerWallTop = groundFloor + 10 * floorPitch + 1.0
const smallBase = towerWallTop + 2.95
const smallDepth = -16.0
const smallRise = 3.35
const buildingWidth = 119
const landingHeight = 0.9
const backWall = -26
// The user confirms the through-passage and square piers. Only the exterior
// column lines are visible in R011/R012; all interior grid dimensions are estimates.
export const WIND_PASSAGE = {
  halfWidth: 20, frontZ: 0, rearZ: backWall, soffit: 8.50,
  columnWidth: 0.92, columnXs: [-14.5,-6.2,6.2,14.5], columnZs: [-18,-8],
} as const
const thirdFloor = groundFloor + floorPitch
const hollowTop = thirdFloor + floorPitch
function passageHeight(z:number) {
  return landingHeight + 0.15 * Math.min(1, Math.max(0, (-22-z)/4))
}
// R012 and R011 show distinct porches and nearly full-width outer flights.
const frontEntry = { side: 1, wall: 0, width: 47.4, run: 8.4, tread: 0.45, risers: 6, height: landingHeight }
const rearEntry = { side: -1, wall: backWall, width: 54, run: 11.0, tread: 0.55, risers: 7, height: 1.05 }

const materials = {
  wall: 0xd7cfc3,
  pier: 0xc7bcac,
  trim: 0xe6e0d7,
  sill: 0xc0b8ad,
  shadow: 0x525853,
  plinth: 0x68675f,
  shaftStone: 0xe6e0d7,
  recess: 0x272c2d,
  glazing: 0x687c81,
  clearGlass: 0xc1d7da,
  lining: 0xe8e0d2,
  metal: 0xa9aeab,
  sash: 0x858782,
  rainLeader: 0x735953,
  serviceWall: 0x716c63,
  serviceDado: 0x555e57,
  bedding: 0x817c72,
  crown: 0x746f68,
  seal: 0xb3a183,
  crestFace: 0xffffff,
  crestEdge: 0xcdaf79,
  crestBacking: 0x744d47,
  step: 0xcac7c0,
}
type Finish = keyof typeof materials

// The entry route uses the same dimensions as the visible treads and landing.
function entryHeight(x: number, z: number) {
  if(Math.abs(x)>=40.4 && Math.abs(x)<=83.0 && z>=31.6 && z<=32.08)
    return .035-(z-31.6)*.04
  if (Math.abs(x) <= WIND_PASSAGE.halfWidth && z >= backWall && z <= 0) return passageHeight(z)
  for (const stair of [frontEntry, rearEntry]) {
    const distance = (z - stair.wall) * stair.side
    if (distance < 0 || distance > stair.run || Math.abs(x) > stair.width / 2) continue
    const level = Math.min(stair.risers, 1 + Math.floor((stair.run - distance) / stair.tread))
    return stair.height * level / stair.risers
  }
  return 0
}

export function buildBuilding() {
  const group = new THREE.Group()
  group.name = 'Yuquan-Zhuoyue'
  const commonSolids: Footprint[] = []
  const lowerSolids: Footprint[] = []
  const upperSolids: Footprint[] = []
  const roofRects: (Footprint & {top:number})[] = []
  // Narrow arrises catch a strip of raking light on the square stone piers.
  const section=new THREE.Shape()
  const corners=[[-.465,-.5],[.465,-.5],[.5,-.465],[.5,.465],[.465,.5],[-.465,.5],[-.5,.465],[-.5,-.465]]
  corners.forEach(([x,z],i)=>i ? section.lineTo(x,z) : section.moveTo(x,z))
  section.closePath()
  const pierShape=new THREE.ExtrudeGeometry(section,{depth:1,bevelEnabled:false})
  pierShape.rotateX(-Math.PI/2).translate(0,-.5,0)
  const beamSection=new THREE.Shape()
  beamSection.moveTo(-.5,.5)
  for(const [a,b] of [[-.5,-.40],[-.472,-.5],[.472,-.5],[.5,-.40],[.5,.5]]) beamSection.lineTo(a,b)
  beamSection.closePath()
  const downstand=new THREE.ExtrudeGeometry(beamSection,{depth:1,bevelEnabled:false})
  downstand.rotateY(Math.PI/2).translate(-.5,0,0)
  function treadNose(worn:boolean) {
    // Actual stone section in metres: full riser, relieved lower arris,
    // quarter-rounded nosing and three 4 mm wide recessed grip cuts.
    const shape=new THREE.Shape()
    shape.moveTo(-.22,-.15)
    shape.lineTo(-.013,-.15)
    shape.lineTo(-.009,-.143)
    shape.lineTo(-.009,-.048)
    shape.lineTo(-.003,-.046)
    shape.lineTo(0,-.043)
    const radius=worn?.015:.008
    shape.lineTo(0,-radius)
    shape.quadraticCurveTo(0,-.001,-radius,0)
    for(const at of [.044,.067,.090]) {
      shape.lineTo(-at,0)
      shape.lineTo(-at-.0015,-.003)
      shape.lineTo(-at-.0048,-.003)
      shape.lineTo(-at-.0061,0)
    }
    shape.lineTo(-.22,0)
    shape.closePath()
    return new THREE.ExtrudeGeometry(shape,{depth:1,bevelEnabled:false,curveSegments:5})
      .rotateY(-Math.PI/2).translate(.5,0,0)
  }
  const shapes = {
    box: new THREE.BoxGeometry(1, 1, 1),
    weatherSill: new THREE.ExtrudeGeometry(new THREE.Shape([
      [-.5,-.5],[.28,-.5],[.30,-.34],[.37,-.34],[.39,-.5],[.47,-.5],[.5,-.42],
      [.5,.16],[.46,.24],[-.45,.5],[-.5,.45],
    ].map(([depth,height])=>new THREE.Vector2(depth,height))),{depth:1,bevelEnabled:true,bevelSegments:2,
      bevelThickness:.0028,bevelSize:.012,curveSegments:2})
      .rotateY(-Math.PI/2).translate(.5,0,0),
    sashBar: new THREE.ExtrudeGeometry(new THREE.Shape([
      [-.5,-.35],[-.36,-.5],[.36,-.5],[.5,-.35],[.5,.34],[.36,.5],[-.36,.5],[-.5,.34],
    ].map(([x,y])=>new THREE.Vector2(x,y))),{depth:1,bevelEnabled:false}).rotateX(-Math.PI/2).translate(0,-.5,0),
    squarePier: pierShape,
    jacketPlate:new THREE.ExtrudeGeometry(new THREE.Shape([
      [-.5,.5],[-.5,.09],[-.489,-.5],[.489,-.5],[.5,.09],[.5,.5],
    ].map(([x,z])=>new THREE.Vector2(x,z))),{depth:1,bevelEnabled:false})
      .rotateX(-Math.PI/2).translate(0,-.5,0),
    cutTread:treadNose(false),
    wornTread:treadNose(true),
    apron:new THREE.ExtrudeGeometry(new THREE.Shape([
      [0,0],[.48,0],[.48,.0158],[0,.035],
    ].map(([depth,height])=>new THREE.Vector2(depth,height))),{depth:1,bevelEnabled:false})
      .rotateY(-Math.PI/2).translate(.5,0,0),
    downstand,
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 12),
    disc: new THREE.CylinderGeometry(1, 1, 1, 48),
    crestRim: crestRimGeometry(),
    crestFace: new THREE.CircleGeometry(1,96),
  }
  type Shape = keyof typeof shapes
  const batches = new Map<string, {shape: Shape, finish: Finish, matrices: THREE.Matrix4[]}>()
  const working = new THREE.Object3D()
  const up = new THREE.Vector3(0, 1, 0)

  function stamp(shape: Shape, finish: Finish) {
    const key = shape + '-' + finish
    let batch = batches.get(key)
    if (!batch) {
      batch = {shape, finish, matrices: []}
      batches.set(key, batch)
    }
    working.updateMatrix()
    batch.matrices.push(working.matrix.clone())
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, finish: Finish) {
    working.position.set(x, y, z)
    working.rotation.set(0, 0, 0)
    working.scale.set(w, h, d)
    stamp('box', finish)
  }
  function cladPier(x:number,z:number,width:number,depth:number,bottom:number,top:number) {
    // The short plinth stays on the existing collision footprint. Its recess
    // and the return of the base cap are estimated details of the cladding.
    const plinth=.32, collar=.048
    function section(y:number,h:number,w:number,d:number,finish:Finish) {
      working.position.set(x,y+h/2,z);working.rotation.set(0,0,0);working.scale.set(w,h,d)
      stamp('squarePier',finish)
    }
    section(bottom,.038,width-.014,depth-.014,'recess')
    section(bottom+.038,plinth-.071,width,depth,'plinth')
    section(bottom+plinth-.033,.033,width-.018,depth-.018,'plinth')
    section(bottom+plinth,collar,width-.046,depth-.046,'bedding')
    // Real returns in the stone jacket catch the low light while keeping every
    // corner inside the single continuous square collision footprint.
    const base=bottom+plinth+collar, cap=.092
    const count=Math.max(1,Math.round((top-base-cap)/1.18))
    const course=(top-base-cap)/count, joint=.009
    section(base,top-base,width-.036,depth-.036,'recess')
    for(let i=0;i<count;i++) {
      const y=base+i*course
      const sampleHeight=course-joint-.008, thickness=.020
      for(let face=0;face<4;face++) {
        const angle=face*Math.PI/2, alongX=face%2===0
        const span=alongX?width:depth, across=alongX?depth:width
        const offset=across/2-thickness/2
        working.position.set(x+Math.sin(angle)*offset,y+.004+sampleHeight/2,z+Math.cos(angle)*offset)
        working.rotation.set(0,angle,0)
        working.scale.set(span-.009,sampleHeight,thickness)
        stamp('jacketPlate','shaftStone')
      }
      // Ground and sealed top and bottom edges leave a recessed line of
      // backing. The shoulders are 3 mm under the honed face.
      section(y,.004,width-.006,depth-.006,'shaftStone')
      section(y+course-joint-.004,.004,width-.006,depth-.006,'shaftStone')
    }
    section(top-cap,cap,width,depth,'shaftStone')
  }
  function bar(from: THREE.Vector3, to: THREE.Vector3, radius: number, finish: Finish) {
    const delta = to.clone().sub(from)
    const length = delta.length()
    working.position.copy(from).lerp(to, 0.5)
    working.quaternion.setFromUnitVectors(up, delta.normalize())
    working.scale.set(radius, length, radius)
    stamp('cylinder', finish)
  }
  function disc(x: number, y: number, z: number, radius: number, depth: number, finish: Finish) {
    working.position.set(x, y, z)
    working.rotation.set(Math.PI / 2, 0, 0)
    working.scale.set(radius, depth, radius)
    stamp('disc', finish)
  }
  function footprint(x:number,z:number,w:number,d:number) {
    return {minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2}
  }
  function solid(x: number, z: number, w: number, d: number) {
    commonSolids.push(footprint(x,z,w,d))
  }
  function roofMass(x:number,z:number,w:number,d:number,h:number,bottom:number,finish:Finish='wall') {
    box(x, (h+bottom)/2, z, w, h-bottom, d, finish)
    box(x, h+0.17, z, w+0.24, 0.34, d+0.24, 'trim')
    roofRects.push({...footprint(x,z,w+0.24,d+0.24),top:h+0.34})
  }
  function mass(x: number, z: number, w: number, d: number, h: number, finish: Finish = 'wall') {
    roofMass(x,z,w,d,h,0,finish)
    solid(x,z,w,d)
  }

  // A facade is specified in its own horizontal coordinate. Four wall directions
  // share bay spacing, mullions and sash detail, including the ends of the wings.
  type Side = 'south' | 'north' | 'east' | 'west'
  function faceBox(side: Side, wall: number, along: number, y: number, w: number, h: number,
    offset: number, depth: number, finish: Finish) {
    const surface = wall + ((side === 'south' || side === 'east') ? offset : -offset)
    if(finish==='metal' && side==='south' && Math.abs(wall-31.6)<.02 && along< -40 && along> -77 && y<9) {
      // One extruded profile for vertical stiles and horizontal rails. The
      // clipped corners catch different sky directions even without direct sun.
      const rail=w>h
      working.position.set(along,y,surface)
      working.rotation.set(0,0,rail?-Math.PI/2:0)
      working.scale.set(rail?h:w,rail?w:h,depth)
      stamp('sashBar','sash')
      return
    }
    if (side === 'north' || side === 'south') box(along, y, surface, w, h, depth, finish)
    else box(surface, y, along, depth, h, w, finish)
  }
  function fenestration(side: Side, wall: number, start: number, end: number, floors: number,
    bays: number, options: {skipGround?: boolean, firstLevel?: number, topGallery?: boolean, lowerWing?: boolean, roadSideGrid?: boolean} = {}) {
    const storey = options.lowerWing ? annexPitch : floorPitch
    for (let level = options.firstLevel ?? 0; level < floors; level++) {
      if (level === 0 && options.skipGround) continue
      const bottom = level === 0 ? 0.8 : groundFloor + (level - 1) * storey + 0.74
      const gallery = options.topGallery && level === floors - 1
      const height = gallery ? 1.83 : level === 0 ? 3.0 : storey - 1.35
      const count = options.roadSideGrid ? (level < 6 ? 15 : level >= floors - 2 ? 22 : bays) : bays
      const pitch = (end - start) / count
      const width = pitch * (options.lowerWing ? 0.64 : 0.72)
      for (let i = 0; i < count; i++) {
        const center = start + (i + 0.5) * pitch
        faceBox(side, wall, center, bottom + height / 2, width + 0.15, height + 0.15, 0.055, 0.08, 'shadow')
        if (gallery) {
          faceBox(side, wall, center, bottom + height / 2, width, height, 0.12, 0.06, 'recess')
          faceBox(side, wall, center, bottom + height * 0.37, width * 0.68, height * 0.61, 0.16, 0.04, 'glazing')
          faceBox(side, wall, center, bottom + height * 0.31, width, 0.12, 0.35, 0.12, 'metal')
          faceBox(side, wall, center - pitch / 2 + 0.04, bottom + height / 2, pitch - width - 0.07, height + 1.0, 0.25, 0.50, 'wall')
        } else {
          faceBox(side, wall, center, bottom + height / 2, width - 0.12, height - 0.12, 0.11, 0.055, 'glazing')
          faceBox(side, wall, center, bottom + height / 2, 0.085, height - 0.1, 0.16, 0.07, 'metal')
          faceBox(side, wall, center, bottom + height * 0.70, width, 0.065, 0.16, 0.07, 'metal')
        }
        faceBox(side, wall, center, bottom - 0.07, width + 0.24, 0.15, 0.15, 0.29, 'sill')
      }
      if (options.lowerWing) {
        faceBox(side, wall, (start + end) / 2, bottom - 0.68,
          end - start, 0.17, 0.085, 0.17, 'pier')
      }
    }
  }
  const floorTop = (n: number) => groundFloor + (n - 1) * floorPitch

  // The paired lights and the deep shadow of the open top gallery are visible
  // in R012. Build the front 0.72 m of masonry around the openings. Grazing
  // views now see the inside of the jamb and the soffit above the actual sash.
  function upperSouthWall(left:number,right:number,floors:number,top:number,bays:number) {
    const skin=.72, width=right-left, pitch=(width-.56)/bays
    const skinBox=(x:number,y:number,w:number,h:number)=>
      box(x,y,-skin/2,w,h,skin,'wall')
    let lower=hollowTop
    for(let level=3;level<floors;level++) {
      const gallery=level===floors-1 && floors===11
      const bottom=gallery ? top-2.72 : groundFloor+(level-1)*floorPitch+.74
      const h=Math.min(gallery?2.54:2.70,top-bottom-.18)
      if(h<=0) break
      skinBox((left+right)/2,(lower+bottom)/2,width,bottom-lower)
      const aperture=pitch*(gallery?.81:.76), recess=gallery?.68:.23
      let edge=left
      for(let i=0;i<bays;i++) {
        const x=left+.28+(i+.5)*pitch
        const jamb=x-aperture/2
        skinBox((edge+jamb)/2,bottom+h/2,jamb-edge,h)
        edge=x+aperture/2
        const centreY=bottom+h/2
        box(x,centreY,-recess-.04,aperture,h,.052,'recess')
        const innerWidth=aperture*(gallery?.79:1.),innerHeight=h*(gallery?.72:1.)
        const glassY=bottom+innerHeight/2
        box(x,glassY,-recess,innerWidth-.075,innerHeight-.075,.024,'glazing')
        const lineZ=-recess+.033
        for(const sign of [-1,1]) {
          box(x+sign*(innerWidth/2-.022),glassY,lineZ,.043,innerHeight,.068,'metal')
          box(x,glassY+sign*(innerHeight/2-.022),lineZ,innerWidth,.043,.068,'metal')
        }
        box(x,glassY,lineZ,.072,innerHeight,.086,'metal')
        box(x,bottom+innerHeight*.73,lineZ,innerWidth,.048,.068,'metal')
        box(x,bottom-.021,-recess/2+.022,aperture+.045,.046,recess+.09,'sill')
      }
      skinBox((edge+right)/2,bottom+h/2,right-edge,h)
      lower=bottom+h
    }
    if(top>lower) skinBox((left+right)/2,(lower+top)/2,width,top-lower)
    box((left+right)/2,top+.17,-skin/2+.12,width+.24,.34,skin,'trim')
  }

  // Build both faces of the three occupied storeys from the window openings.
  // Shared edges with an annex neck are deliberately absent from this perimeter.
  function lowerFacade(side:Side,wall:number,left:number,right:number,levels:number[],pitch:number,base:number) {
    if(right-left < 0.08) return
    const bays=Math.max(1,Math.round((right-left)/pitch))
    const spacing=(right-left)/bays, width=spacing*.66
    const normal=side==='south'||side==='east' ? 1 : -1
    const plazaAnnex=side==='south' && Math.abs(wall-31.6)<.02
    function band(start:number,end:number,bottom:number,top:number) {
      if(end<=start || top<=bottom) return
      const x=(start+end)/2,y=(bottom+top)/2,w=end-start,h=top-bottom
      faceBox(side,wall,x,y,w,h,-.16,.32,'wall')
      faceBox(side,wall,x,y,w,h,-.332,.024,'lining')
    }
    for (const level of levels) {
      const fy=[0,groundFloor,thirdFloor][level]
      const top=[groundFloor,thirdFloor,hollowTop][level]
      const sill=(level===0?base:fy)+.74, head=top-.40
      if(side==='south' && Math.abs(wall)<.02) {
        // The occupied cross-corridor stops at Z=-2. Behind this row of
        // windows the former hollow shell allowed a sightline to open sky
        // through the far facade. Finish only the shallow, enclosed front bay.
        const length=right-left,mid=(left+right)/2,insideZ=-1.78
        box(mid,(fy+top)/2,insideZ,length,top-fy,.14,'serviceWall')
        box(mid,fy+.49,insideZ+.079,length,.98,.024,'serviceDado')
        box(mid,top-.08,-.91,length,.16,1.60,'serviceWall')
        box(mid,fy+.015,-.94,length,.030,1.65,'serviceDado')
        for(let i=2;i<bays;i+=3) box(left+i*spacing,(fy+top)/2,-.95,.12,top-fy,1.45,'serviceWall')
      }
      band(left,right,fy,sill)
      band(left,right,head,top)
      for(let i=0;i<bays;i++) {
        const l=left+i*spacing, c=l+spacing/2, r=l+spacing
        band(l,c-width/2,sill,head)
        band(c+width/2,r,sill,head)
        const h=head-sill
        // The visible rooms continue behind these real openings. A recessed
        // sash, perimeter gasket and projecting drip make the thickness legible.
        faceBox(side,wall,c,sill+h/2,width-.05,h-.05,-.129,.018,'clearGlass')
        for(const edge of [-1,1]){
          faceBox(side,wall,c+edge*(width/2-.032),sill+h/2,.065,h,-.068,.17,'metal')
          faceBox(side,wall,c+edge*(width/2-.075),sill+h/2,.020,h,-.095,.060,'recess')
        }
        faceBox(side,wall,c,head-.035,width,.07,-.077,.16,'metal')
        faceBox(side,wall,c,sill+.038,width,.076,-.051,.20,'metal')
        faceBox(side,wall,c,sill+h/2,.076,h,-.061,.14,'metal')
        faceBox(side,wall,c,sill+h*.72,width,.072,-.061,.14,'metal')
        if(side==='south' && Math.abs(wall-31.6)<.02 && c< -40 && c> -77 && level<2) {
          // Sash stop, gasket and locking lever on the room side of the glass.
          // The existing opening and its main mullions retain their dimensions.
          const leafWidth=width/2-.103, jamb=c+.05, latch=sill+Math.min(.86,h*.43)
          for(const edge of [jamb,jamb+leafWidth]) {
            faceBox(side,wall,edge,sill+h*.36,.029,h*.72-.096,-.106,.048,'metal')
          }
          faceBox(side,wall,jamb+leafWidth/2,sill+h*.72-.055,leafWidth,.027,-.105,.05,'metal')
          faceBox(side,wall,jamb+.033,latch,.028,.14,-.173,.025,'recess')
          faceBox(side,wall,jamb+.033,latch+.035,.034,.028,-.197,.043,'metal')
          faceBox(side,wall,jamb+.04,latch-.011,.028,.105,-.218,.023,'metal')
          const hingeX=jamb+leafWidth-.025,z=wall-.082
          for(const y of [sill+.31,sill+h*.72-.29]) {
            faceBox(side,wall,hingeX-.019,y,.039,.113,-.083,.021,'metal')
            bar(new THREE.Vector3(hingeX,y-.042,z),new THREE.Vector3(hingeX,y+.042,z),.011,'sash')
            for(const dy of [-.038,.038])faceBox(side,wall,hingeX-.022,y+dy,.006,.006,-.069,.006,'recess')
          }
          for(const sign of [-1,1]) {
            // Black glazing bead is behind the lip on both sides of the
            // mullion. Two slots discharge water from the bottom frame.
            faceBox(side,wall,c+sign*.044,sill+h/2,.012,h-.10,-.096,.048,'recess')
            faceBox(side,wall,c,sill+h*.72+sign*.041,width-.10,.012,-.096,.049,'recess')
            faceBox(side,wall,c+sign*width*.31,sill+.041,.043,.009,.051,.006,'recess')
          }
        }
        if(plazaAnnex) {
          if(level<2) {
            for(const sign of [-1,1]) {
              const jamb=c+sign*(width/2-.005)
              faceBox(side,wall,jamb,sill+h/2,.012,h+.008,.013,.015,'recess')
              faceBox(side,wall,c+sign*(width/2-.087),sill+h/2,.013,h-.10,-.075,.105,'sash')
              // Glazing bead face and wet-room glazing spacer. The seal is
              // recessed from the bright chamfer of the exposed aluminium.
              faceBox(side,wall,c+sign*(width/2-.104),sill+h/2,.012,h-.11,-.105,.043,'recess')
            }
            faceBox(side,wall,c,head+.004,width+.006,.010,.016,.016,'recess')
            faceBox(side,wall,c,sill+.087,width-.12,.012,-.093,.038,'recess')
            for(const sign of [-1,1]) {
              const drain=c+sign*width*.31
              faceBox(side,wall,drain,sill+.040,.063,.019,.042,.018,'metal')
              faceBox(side,wall,drain,sill+.036,.044,.008,.054,.008,'recess')
            }
          }
          // Two honed sill stones meet at the mid-mullion. The end arrises
          // and bottom drip are visible against the bedding from the side.
          const span=(width+.19)/2
          for(const sign of [-1,1]) {
            working.position.set(c+sign*span/2,sill-.055,wall+.018)
            working.rotation.set(0,0,0)
            working.scale.set(span-.008,.103,.40)
            stamp('weatherSill','trim')
          }
          faceBox(side,wall,c,sill-.114,width+.10,.014,.009,.14,'bedding')
        } else {
          faceBox(side,wall,c,sill-.066,width+.23,.132,.095,.34,'trim')
          faceBox(side,wall,c,sill-.145,width+.19,.026,.188,.08,'shadow')
        }
      }
    }
    const ext=wall-normal*.14, centre=(left+right)/2, length=right-left
    const projection=side==='south'||side==='north' ? footprint(centre,ext,length,.52) : footprint(ext,centre,.52,length)
    if (levels.includes(0)) commonSolids.push(projection)
    else upperSolids.push(projection)
    if(plazaAnnex && levels.includes(0)) {
      addMasonryRelief(group,left,right,wall,bays,base+.74,groundFloor-.40,groundFloor)
      // A narrow, outward-falling splash apron abuts the real wall. Each
      // isolated bay drains to grade; its slab joints have 5 mm clearance.
      const panels=bays*3, panelWidth=length/panels
      for(let i=0;i<panels;i++) {
        working.position.set(left+(i+.5)*panelWidth,0,wall)
        working.rotation.set(0,0,0);working.scale.set(panelWidth-.005,1,1)
        stamp('apron','trim')
      }
      // Narrow rain leaders follow two solid pier centres on each long wing.
      // Positions and bracket details are estimates, kept clear of the windows.
      const z=wall+.105
      for(const i of left<0?[3,bays-2]:[2,bays-3]) {
        const x=left+i*spacing
        const peak=groundFloor+3*annexPitch+.70
        const run=(x0:number,y0:number,z0:number,x1:number,y1:number,z1:number,r:number,finish:Finish)=>
          bar(new THREE.Vector3(x0,y0,z0),new THREE.Vector3(x1,y1,z1),r,finish)
        run(x,.28,z,x,peak-.25,z,.055,'rainLeader')
        run(x,peak-.25,z,x,peak-.13,z+.12,.055,'rainLeader')
        run(x,peak-.13,z+.12,x,peak+.06,z+.12,.055,'rainLeader')
        run(x,.28,z,x,.17,z+.12,.058,'rainLeader')
        run(x,.17,z+.12,x,.12,z+.12,.059,'rainLeader')
        for(let y=1.25;y<peak;y+=2.55) {
          faceBox(side,wall,x,y,.047,.086,.035,.081,'recess')
          run(x,y-.017,z,x,y+.017,z,.062,'metal')
          // Socket collars overlap the downward pipe. Exposed ears and bolt
          // heads are separate from the strap, with actual clearance to brick.
          run(x,y+.061,z,x,y+.117,z,.0585,'rainLeader')
          for(const edge of [-1,1]) {
            faceBox(side,wall,x+edge*.064,y,.028,.023,.105,.025,'metal')
            faceBox(side,wall,x+edge*.069,y,.012,.012,.124,.012,'recess')
          }
        }
        // Small trapped gully below the downpipe shoe. The cutout reads
        // through the bars of the inset cast grating at walking eye height.
        const gz=z+.16
        box(x,.032,gz,.33,.028,.34,'plinth')
        box(x,.048,gz,.281,.012,.291,'recess')
        for(const edge of [-1,1]) {
          box(x+edge*.146,.054,gz,.014,.014,.31,'sash')
          box(x,.054,gz+edge*.148,.29,.014,.014,'sash')
        }
        for(let k=-4;k<=4;k++)box(x+k*.030,.055,gz,.010,.015,.286,'sash')
      }
    }
  }

  // R010 shows a long high bar with stepped shoulders and a split, mostly closed end.
  // The 26 m map-informed central depth is provisional. The rear setbacks are estimates.
  const segments: [number, number, number, number][] = [
    [-buildingWidth / 2, -48, 9, 27.8], [-48, -37, 10, 26.6], [-37, -24, 11, 25.6],
    [-24, 24, 11, -backWall], [24, 37, 11, 25.6], [37, 48, 10, 26.6], [48, buildingWidth / 2, 9, 27.8],
  ]
  for (const [left, right, floors, depth] of segments) {
    const w = right - left
    const x = (left + right) / 2
    const center = left === -24
    const bays = Math.max(3, Math.round(w / 3.18))
    const setback=.72
    if (floors===11) {
      // Preserve the setback above both tower shoulders.
      for (const [near,far,top] of [[setback,7.4,floorTop(floors)-1.50],[7.4,depth,floorTop(floors)]])
        roofMass(x,-(near+far)/2,w,far-near,top,hollowTop)
    } else roofMass(x,-(depth+setback)/2,w,depth-setback,floorTop(floors),hollowTop)
    upperSouthWall(left,right,floors,floorTop(floors)-(floors===11?1.50:0),bays)
    if(center) {
      for(const side of ['south','north'] as const) {
        const wall=side==='south'?0:-depth
        lowerFacade(side,wall,left,-WIND_PASSAGE.halfWidth,[0,1,2],3.18,landingHeight)
        lowerFacade(side,wall,WIND_PASSAGE.halfWidth,right,[0,1,2],3.18,landingHeight)
        lowerFacade(side,wall,-WIND_PASSAGE.halfWidth,WIND_PASSAGE.halfWidth,[2],3.18,landingHeight)
      }
    } else {
      // The front necks reach x=±44.1..53.1. Trim their entire shared wall
      // across the three accessible floors, including the segment seam at x=±48.
      const neckL=x<0?-53.1:44.1, neckR=x<0?-44.1:53.1
      lowerFacade('south',0,left,Math.min(right,neckL),[0,1,2],3.18,landingHeight)
      lowerFacade('south',0,Math.max(left,neckR),right,[0,1,2],3.18,landingHeight)
      lowerFacade('north',-depth,left,right,[0,1,2],3.18,landingHeight)
    }
    const rearBays = center ? 20 : bays
    fenestration('north', -depth, left + 0.32, right - 0.32, floors, rearBays, {firstLevel:3, roadSideGrid:center})
    if (center) {
      // R012: vertical masonry ribs link several middle tiers below the recessed upper gallery.
      for (let i = 1; i < bays; i++) {
        const along = left + 0.28 + i * (w - 0.56) / bays
        faceBox('south', 0, along, 30.65, i % 3 === 0 ? 0.55 : 0.26, 12.85, 0.28, 0.58, 'pier')
      }
      for (let i = 1; i < rearBays; i++) {
        faceBox('north', -depth, left + i * w / rearBays, 29.3, 0.34, 13.0, 0.29, 0.59, 'pier')
      }
    } else {
      // Cornices wrap the shoulders/outer wings and stop at the full-height glazed towers.
      for (let floor = 1; floor <= floors; floor++) {
        for (const face of ['north', 'south'] as const) {
          const y = floorTop(floor) - (face === 'south' && floors === 11 && floor === 11 ? 1.50 : 0)
          faceBox(face, face === 'north' ? -depth : 0, x, y, w, 0.34, 0.15, 0.35, 'pier')
        }
      }
    }
  }

  // Through-height projections: the plaza photograph shows grouped five-light shafts;
  // R011's road-side shafts have closer glazing and pronounced masonry separators.
  function towerWindows(side: 'north' | 'south', wall: number, x: number) {
    const back = side === 'north'
    const cols = back ? 4 : 5
    const span = back ? 6.4 : 6.5
    const pitch = span / cols
    for (const [bottom, top] of [[1, 12.6], [13.5, 25.1], [26.0, 37.5], [38.4, back ? 42.6 : 41.6]]) {
      for (let i = 0; i < cols; i++) {
        const along = x + (i + 0.5 - cols / 2) * pitch
        faceBox(side, wall, along, (top + bottom) / 2, pitch * 0.72, top - bottom, 0.10, 0.16, 'shadow')
        faceBox(side, wall, along, (top + bottom) / 2, pitch * 0.54, top - bottom - 0.15, 0.18, 0.08, 'glazing')
        for (let y = bottom + floorPitch / 2; y < top; y += floorPitch / 2)
          faceBox(side, wall, along, y, pitch * 0.66, 0.10, 0.24, 0.10, 'metal')
      }
    }
    for (let i = 0; i < cols + 1; i++) {
      const along = x + (i - cols / 2) * pitch
      faceBox(side, wall, along, back ? 44.8 : 43.7, pitch * 0.52, back ? 3.14 : 2.85, 0.10, 0.16, 'shadow')
    }
  }
  for (const side of [-1, 1]) {
    const x = side * towerX
    const southX = side * 27.6
    // Front and rear shafts align differently against a common crown in R011/R012.
    roofMass(x,-17.975,10.4,20.95,towerWallTop-0.34,hollowTop,'pier')
    roofMass(southX,-2.975,8.7,9.05,45.40-0.34,hollowTop,'pier')
    // Preserve the projecting outer shafts up to the old glazing plane. Their
    // original full-depth boxes intersected the side approaches and stairs.
    box(southX,hollowTop/2,.775,8.7,hollowTop,1.55,'pier')
    solid(southX,.775,8.7,1.55)
    box(x,hollowTop/2,-26.85,10.4,hollowTop,3.2,'pier')
    solid(x,-26.85,10.4,3.2)
    towerWindows('south', 1.55, southX)
    towerWindows('north', -28.45, x)

    // Split end elevation visible under the near roof screen in R010. Short slits
    // occupy only the recessed section, with floor bands on the two closed faces.
    const wall = side * buildingWidth / 2
    const face = side === 1 ? 'east' : 'west'
    for (const [z, depth, extra] of [[-6.0, 12.0, 1.28], [-21.1, 13.4, 0.72]]) {
      mass(wall + side * extra / 2, z, extra, depth, floorTop(9) - 0.1)
      for (let floor = 1; floor <= 9; floor++)
        faceBox(face, wall + side * extra, z, floorTop(floor) - 0.2, depth + 0.15, 0.30, 0.15, 0.30, 'pier')
    }
    lowerFacade(face,wall,-14.5,-11.9,[0,1,2],3,landingHeight)
    fenestration(face, wall, -14.25, -12.14, 9, 1,{firstLevel:3})
    for (let floor = 1; floor <= 8; floor++) {
      faceBox(face, wall + side * 0.72, -22.8, floorTop(floor) - 1.7, 0.76, 1.55, 0.08, 0.14, 'shadow')
    }
  }

  // A broad roof shoulder and narrower twelfth-storey drum step up in both photographs.
  const top11 = floorTop(11)
  const top12 = floorTop(12)
  box(0, top11 - 0.73, -4.65, 27.7, 1.55, 5.5, 'wall')
  box(0, top11 + 0.30, -12.9, 27.7, 1.72, 22.0, 'pier')
  box(0, top11 + 1.25, -12.9, 27.8, 0.20, 22.1, 'trim')
  box(0, (top11 + top12) / 2, -14.5, 20.2, top12 - top11, 16.0, 'wall')
  // Round bearing drum: a square cap extending to the front corners hid the
  // lower arch from the plaza. Its silhouette follows the open crown in R012.
  working.position.set(0, crownBase - 0.53, crownDepth)
  working.rotation.set(0, 0, 0)
  working.scale.set(7.25, 1.06, 7.25)
  stamp('disc', 'pier')
  for (const [face, wall] of [['south', -6.5], ['north', -22.5]] as const) {
    for (const x of [-6.7, -3.4, 0, 3.4, 6.7])
      faceBox(face, wall, x, top12 - 0.83, 0.28, 1.25, 0.14, 0.24, 'sill')
    faceBox(face, wall, 0, top11 + 2.0, 20.2, 0.25, 0.2, 0.4, 'trim')
  }
  // R012 places the gilt plaque on a recessed rectilinear grille just below
  // the roof shoulder. The tabs sit behind the tray and stand clear of the bars.
  const {centreX,centreY,frontZ,radius}=plazaCrest
  box(centreX,centreY,.31,5.37,5.2,.46,'pier')
  box(centreX,centreY,.56,5.18,5.03,.15,'crestBacking')
  for(let i=-3;i<=3;i++) {
    box(centreX+i*.844,centreY,.72,.105,5.02,.17,'pier')
    box(centreX,centreY+i*.811,.74,5.16,.10,.17,'pier')
  }
  for(const x of [-1.15,1.15]) for(const y of [-.88,.88])
    box(centreX+x,centreY+y,.89,.19,.26,.22,'metal')
  disc(centreX,centreY,frontZ-.094,radius-.036,.16,'shadow')
  working.position.set(centreX,centreY,frontZ)
  working.rotation.set(0,0,0)
  working.scale.setScalar(1)
  stamp('crestRim','crestEdge')
  working.scale.set(radius-.046,radius-.046,1)
  stamp('crestFace','crestFace')
  const rearSealY = top11 - 1.40
  function medallion(wall: number, side: 1 | -1, sealY: number) {
    box(0, sealY, wall + side * 0.30, 6.2, 6.5, 0.54, 'pier')
    box(0, sealY, wall + side * 0.59, 5.65, 6.0, 0.16, 'shadow')
    for (const edge of [-1, 1]) {
      box(edge * 2.82, sealY, wall + side * 0.71, 0.19, 6.35, 0.22, 'trim')
      box(0, sealY + edge * 2.86, wall + side * 0.71, 5.75, 0.18, 0.22, 'trim')
    }
    disc(0, sealY, wall + side * 0.76, 2.40, 0.18, 'trim')
    disc(0, sealY, wall + side * 0.89, 2.19, 0.16, 'crown')
    disc(0, sealY, wall + side * 1.02, 1.82, 0.16, 'seal')
  }
  medallion(backWall, -1, rearSealY)

  // Use a shallow ellipsoidal rib network; the sky must show between adjacent ribs.
  function crown(cx: number, cz: number, base: number, radius: number, rise: number, ribs: number) {
    const slices = 8
    const point = (a: number, t: number) =>
      new THREE.Vector3(cx + radius * Math.cos(t) * Math.cos(a), base + rise * Math.sin(t),
        cz + radius * Math.cos(t) * Math.sin(a))
    for (let i = 0; i < ribs; i++) {
      const angle = i * 2 * Math.PI / ribs
      for (let j = 0; j < slices; j++) {
        const t = j * Math.PI / (2 * slices)
        const next = (j + 1) * Math.PI / (2 * slices)
        bar(point(angle, t), point(angle, next), radius * 0.016, 'crown')
        if (j === 0 || j === 2 || j === 4 || j === 6)
          bar(point(angle, t), point((i + 1) * 2 * Math.PI / ribs, t), radius * 0.014, 'crown')
      }
    }
    bar(point(0, Math.PI / 2), new THREE.Vector3(cx, base + rise + radius * 0.32, cz), radius * 0.045, 'crown')
    bar(new THREE.Vector3(cx, base + rise + radius * 0.30, cz),
      new THREE.Vector3(cx, base + rise + radius * 0.47, cz), radius * 0.019, 'crown')
  }
  crown(0, crownDepth, crownBase, centralRadius, centralRise, 30)
  for (const side of [-1, 1]) {
    const baseStep = towerWallTop + 1.75
    box(side * towerX, (towerWallTop + baseStep) / 2, smallDepth, 9.65, baseStep - towerWallTop, 9.4, 'pier')
    working.position.set(side * towerX, (smallBase + baseStep) / 2, smallDepth)
    working.rotation.set(0, 0, 0)
    working.scale.set(4.45, smallBase - baseStep, 4.45)
    stamp('disc', 'pier')
    crown(side * towerX, smallDepth, smallBase, 4.35, smallRise, 22)
    // R010 shows a separate flat-topped, rounded open cage with radial roof members.
    const base = floorTop(9) + 0.37
    const cx = side * 53.7
    const cz = -12.5
    const cagePoint = (index: number, y: number) => {
      const a = Math.PI * index / 18
      return new THREE.Vector3(cx + side * 5.65 * Math.sin(a), y, cz + 9.6 * Math.cos(a))
    }
    const height = 4.3
    const hub = new THREE.Vector3(cx - side * 3.1, base + height, cz)
    for (let i = 0; i <= 18; i++) {
      const top = cagePoint(i, base + height)
      bar(cagePoint(i, base), top, 0.11, 'crown')
      if (i % 3 === 0) bar(hub, top, 0.10, 'trim')
      if (i < 18) {
        bar(top, cagePoint(i + 1, base + height), 0.14, 'crown')
        bar(cagePoint(i, base + 1.28), cagePoint(i + 1, base + 1.28), 0.07, 'crown')
      }
    }
    // Straight return and outer curve together enclose the end terrace shown in the aerial.
    for (const end of [0, 18]) {
      const p = cagePoint(end, base + height)
      const inner = new THREE.Vector3(hub.x, p.y, p.z)
      bar(inner, p, 0.13, 'crown')
      bar(new THREE.Vector3(inner.x, base, inner.z), inner, 0.13, 'crown')
    }
    bar(new THREE.Vector3(hub.x, hub.y, cz - 9.6), new THREE.Vector3(hub.x, hub.y, cz + 9.6), 0.13, 'crown')
  }

  // Each south annex is a dog-leg of three masses; the rear returns are separate
  // volumes. The five mapped building parts provide topology, not surveyed dimensions.
  function wingBlock(x: number, z: number, w: number, d: number, levels: number) {
    mass(x, z, w, d, groundFloor + (levels - 1) * annexPitch + 0.7)
    const horizontalBays = Math.max(2, Math.round(w / 3.55))
    const endBays = Math.max(2, Math.round(d / 3.55))
    const opts = {lowerWing: true}
    fenestration('south', z + d / 2, x - w / 2 + 0.3, x + w / 2 - 0.3, levels, horizontalBays, opts)
    fenestration('north', z - d / 2, x - w / 2 + 0.3, x + w / 2 - 0.3, levels, horizontalBays, opts)
    fenestration('east', x + w / 2, z - d / 2 + 0.3, z + d / 2 - 0.3, levels, endBays, opts)
    fenestration('west', x - w / 2, z - d / 2 + 0.3, z + d / 2 - 0.3, levels, endBays, opts)
  }
  for (const side of [-1, 1]) {
    // Hollow the occupied front wings and their necks without moving their
    // eaves, end walls or outer corners. The actual facade separates the
    // rooms from the plaza rather than a second opaque box behind the glass.
    for(const [cx,cz,w,d] of [[side*48.6,8.4,9,16.8],[side*61.7,23.8,42.6,15.6]]) {
      roofMass(cx,cz,w,d,groundFloor+3*annexPitch+.7,hollowTop)
      const neck=d===16.8
      const left=cx-w/2,right=cx+w/2,north=cz-d/2,south=cz+d/2
      lowerFacade('west',left,north,neck?16:south,[0,1,2],3.55,landingHeight)
      lowerFacade('east',right,north,neck?16:south,[0,1,2],3.55,landingHeight)
      if(!neck) {
        lowerFacade('south',south,left,right,[0,1,2],3.55,landingHeight)
        lowerFacade('north',north,left,side*48.6-4.5,[0,1,2],3.55,landingHeight)
        lowerFacade('north',north,side*48.6+4.5,right,[0,1,2],3.55,landingHeight)
      }
      const opts={lowerWing:true,firstLevel:3}
      fenestration('south',south,left+.3,right-.3,4,Math.max(2,Math.round(w/3.55)),opts)
      fenestration('north',north,left+.3,right-.3,4,Math.max(2,Math.round(w/3.55)),opts)
      fenestration('west',left,north+.3,south-.3,4,Math.max(2,Math.round(d/3.55)),opts)
      fenestration('east',right,north+.3,south-.3,4,Math.max(2,Math.round(d/3.55)),opts)
    }
    wingBlock(side * 90.2, 19.8, 15.2, 30.0, 4)
    // Flat-roofed road-side return joined to the main slab through a lower neck.
    wingBlock(side * 50.5, -32.4, 13.0, 14.0, 4)
    wingBlock(side * 61.1, -43.9, 28.0, 14.0, 5)
    const annexRoof = groundFloor + 4 * annexPitch + 1.04
    for (const z of [-50.8, -37.0]) box(side * 61.1, annexRoof + 0.33, z, 28.2, 0.66, 0.3, 'sill')
    for (const dx of [-13.9, 13.9]) box(side * 61.1 + dx, annexRoof + 0.33, -43.9, 0.30, 0.66, 13.7, 'sill')
    // R010/R012 show vertical glazed hinge bays on the annex ends.
    for (const [vx, vz, height] of [[side * 78.4, 31.7, 16.6], [side * 69, -50.95, 20.1]]) {
      const face = vz > 0 ? 'south' : 'north'
      faceBox(face, vz, vx, height / 2, 5.1, height, 0.2, 0.4, 'shadow')
      faceBox(face, vz, vx, height / 2, 4.8, height - 0.25, 0.44, 0.10, 'glazing')
      for (let floor = 1; floor <= Math.floor(height / annexPitch); floor++)
        faceBox(face, vz, vx, floor * annexPitch, 5.3, 0.18, 0.55, 0.35, 'trim')
      for (const dx of [-1.8, 0, 1.8])
        faceBox(face, vz, vx + dx, height / 2, 0.09, height, 0.54, 0.12, 'metal')
    }
    // The courtyard-facing ends in R002/R006 rise above the four-storey wings.
    const x = side * 44.2
    const roof = groundFloor + 3 * annexPitch + 1.04
    box(x, roof + 1.28, 23.8, 7.55, 2.56, 15.6, 'pier')
    box(x, roof + 2.63, 23.8, 7.68, 0.14, 15.78, 'trim')
    for (let i = 0; i < 4; i++) {
      faceBox('south', 31.6, x + (i - 1.5) * 1.55, roof + 1.31, 1.10, 1.68, 0.08, 0.14, 'shadow')
    }
  }

  // The centre deck is open from plaza to road. A short 3.75% slope meets the
  // different landing heights without adding an unverified interior riser.
  const tunnelWidth = 2*WIND_PASSAGE.halfWidth
  box(0,landingHeight/2,-11,tunnelWidth,landingHeight,22,'step')
  const slope=.15/4, angle=Math.atan(slope), slab=.20
  working.rotation.set(angle,0,0)
  working.position.set(0,passageHeight(-24)-slab*Math.cos(angle)/2,-24-slab*Math.sin(angle)/2)
  working.scale.set(tunnelWidth,slab,Math.hypot(4,.15))
  stamp('box','step')
  box(0,(thirdFloor+WIND_PASSAGE.soffit)/2,backWall/2,tunnelWidth,thirdFloor-WIND_PASSAGE.soffit,-backWall,'lining')
  roofRects.push({...footprint(0,backWall/2,tunnelWidth,-backWall),top:thirdFloor})
  // Square prismatic columns line the sheltered central bay. Photographs only
  // fix the exterior colonnades, so interior axes and sections are provisional.
  for(const z of WIND_PASSAGE.columnZs){
    working.position.set(0,WIND_PASSAGE.soffit-.16,z)
    working.rotation.set(0,0,0)
    working.scale.set(tunnelWidth,.32,1.12)
    stamp('downstand','lining')
    for(const x of WIND_PASSAGE.columnXs) {
      const w=WIND_PASSAGE.columnWidth, base=passageHeight(z)
      cladPier(x,z,w,w,base,WIND_PASSAGE.soffit)
      lowerSolids.push(footprint(x,z,w,w))
    }
  }
  // Shallow plaster-panel reveals and service runs stay flush with the ceiling.
  // Dimensions and fittings under the roof are inferred at pedestrian scale.
  for(const x of [-10,10]){
    for(const [za,zb] of [[-25.7,-18.62],[-17.38,-8.62],[-7.38,-.25]]) {
      const a=new THREE.Vector3(x+.33,WIND_PASSAGE.soffit-.038,za)
      const b=new THREE.Vector3(a.x,a.y,zb)
      bar(a,b,.024,'metal')
    }
    for(const z of [-22,-13,-4]){
      box(x+.18,WIND_PASSAGE.soffit-.035,z,.35,.052,.075,'metal')
      box(x+.33,WIND_PASSAGE.soffit-.052,z+.84,.098,.06,.045,'shadow')
    }
  }
  for(const side of [-1,1]){
    for(const [za,zb] of [[-25.9,-7.12],[-2.88,-.08]]){
      box(side*19.96,1.13,(za+zb)/2,.065,.32,zb-za,'trim')
    }
  }

  // R012 plaza-side entrance: an open passage behind a flat continuous
  // fascia and square columns. R011 road side: thicker lintel, wider stairs and
  // piers whose feet rake towards the roadway. Pier counts/depths are estimates.
  const frontPortico = {halfWidth: 20.2, reach: 5.8, top: 7.9}
  const rearPortico = {halfWidth: 22.4, reach: 3.20, top: 9.25}
  for (const stair of [frontEntry, rearEntry]) {
    const back = stair === rearEntry
    const porch = back ? rearPortico : frontPortico
    const {side, wall} = stair
    const lintel = back ? 1.76 : 1.50
    const underside = porch.top - lintel
    roofRects.push({...footprint(0,wall+side*porch.reach/2,porch.halfWidth*2,porch.reach),top:porch.top})
    // The deep fascia is at the outer column line. The canopy behind it is a slab,
    // leaving daylight above the upper classroom window sill.
    box(0, porch.top - 0.16, wall + side*porch.reach/2, porch.halfWidth*2, 0.32, porch.reach, 'trim')
    box(0, porch.top - lintel/2, wall + side*(porch.reach-0.28), porch.halfWidth*2, lintel, 0.56, 'trim')
    // The projecting cap sheds water outside the vertical facing. Its underside
    // has a continuous drip; a setback at the lower fascia exposes the soffit.
    const faceZ=wall+side*porch.reach
    box(0,porch.top-.024,faceZ-side*.245,porch.halfWidth*2+.095,.082,.66,'trim')
    box(0,porch.top-.064,faceZ+side*.066,porch.halfWidth*2+.078,.023,.026,'metal')
    box(0,underside+.036,faceZ+side*.012,porch.halfWidth*2+.012,.072,.088,'shaftStone')
    box(0,underside-.012,faceZ-side*.12,porch.halfWidth*2-.08,.024,.027,'recess')
    for (const sign of [-1,1]) box(sign*(porch.halfWidth-0.14), porch.top-lintel/2,
      wall+side*porch.reach/2, 0.28, lintel, porch.reach, 'trim')
    const count = back ? 12 : 10
    const pierZ = wall + side * (porch.reach - 0.72)
    for (let i = 0; i < count; i++) {
      let x = (i / (count - 1) * 2 - 1) * (porch.halfWidth - 1.6)
      if (back && Math.abs(x) < 3) x += Math.sign(x) * 1.12
      const footTop = back ? stair.height + 1.9 : stair.height
      cladPier(x,pierZ,back ? .98 : .82,back ? 1.12 : .87,footTop,underside)
      if (back) {
        // A short inclined lower block gives the projecting heel visible in R011.
        working.position.set(x, (footTop + stair.height) / 2, pierZ + side * 0.34)
        working.rotation.set(-side * 0.33, 0, 0)
        working.scale.set(1.12, 2.00, 1.25)
        stamp('box', 'trim')
      }
      solid(x, pierZ + side * (back ? 0.34 : 0), back ? 1.12 : 0.82, back ? 1.95 : 0.87)
    }
    for (let i = 0; i < stair.risers; i++) {
      const height = (i + 1) * stair.height / stair.risers
      const end = stair.run - i * stair.tread
      const body=end-.22
      box(0,height/2,wall+side*body/2,stair.width,height,body,'step')
      box(0,(height-.038)/2,wall+side*(end-.015)/2,stair.width,height-.038,end-.015,'step')
      const count=Math.ceil(stair.width/1.24)
      const span=stair.width/count
      const phase=i%2 ? span*.5 : 0
      for(let slab=0;slab<=count;slab++) {
        const l=Math.max(0,slab*span-phase),r=Math.min(stair.width,(slab+1)*span-phase)
        if(r-l<.02)continue
        const x=(l+r-stair.width)/2
        working.position.set(x,height,wall+side*end)
        working.rotation.set(0,back?Math.PI:0,0)
        working.scale.set(r-l-.005,1,1)
        stamp(Math.cos(x*.43+i*.13)>.26?'wornTread':'cutTread','step')
      }
    }
  }

  for (const [key, batch] of batches) {
    const material = batch.finish==='crestFace' ? crestFaceMaterial() : new THREE.MeshStandardMaterial({
      color: materials[batch.finish], roughness: batch.finish === 'glazing' ? 0.42 : 0.86,
      metalness: batch.finish === 'crown' || batch.finish === 'metal' ? 0.20 : 0,
    })
    if (batch.finish!=='crestFace') material.name = batch.finish
    if (batch.finish==='sash') {
      material.roughness=.39
      material.metalness=.48
    }
    if (batch.finish==='rainLeader') { material.roughness=.59; material.metalness=.24 }
    if (batch.finish==='crestEdge') {
      material.roughness=.38
      material.metalness=.42
    }
    if (batch.finish === 'clearGlass') {
      material.transparent = true
      material.opacity = 0.15
      material.depthWrite = false
    }
    const mesh = new THREE.InstancedMesh(shapes[batch.shape], material, batch.matrices.length)
    mesh.name = key
    batch.matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.instanceMatrix.needsUpdate = true
    mesh.castShadow = batch.finish !== 'clearGlass'
    mesh.receiveShadow = true
    group.add(mesh)
  }
  const landmarks: Record<string, THREE.Vector3> = {
    crownLeft: new THREE.Vector3(-towerX, smallBase + smallRise + 4.35 * 0.47, smallDepth),
    crownRight: new THREE.Vector3(towerX, smallBase + smallRise + 4.35 * 0.47, smallDepth),
    crownWestEdge: new THREE.Vector3(-centralRadius, crownBase, crownDepth),
    crownEastEdge: new THREE.Vector3(centralRadius, crownBase, crownDepth),
    crownTip: new THREE.Vector3(0, crownBase + centralRise + centralRadius * 0.47, crownDepth),
    seal: new THREE.Vector3(centreX, centreY, frontZ),
    door: new THREE.Vector3(0, landingHeight, 0.42),
    rearSeal: new THREE.Vector3(0, rearSealY, backWall - 1.02),
    rearDoor: new THREE.Vector3(0, rearEntry.height, backWall - 0.42),
    frontPorticoLeft: new THREE.Vector3(-frontPortico.halfWidth, frontPortico.top, frontPortico.reach),
    frontPorticoRight: new THREE.Vector3(frontPortico.halfWidth, frontPortico.top, frontPortico.reach),
    rearPorticoLeft: new THREE.Vector3(-rearPortico.halfWidth, rearPortico.top, backWall - rearPortico.reach),
    rearPorticoRight: new THREE.Vector3(rearPortico.halfWidth, rearPortico.top, backWall - rearPortico.reach),
    rearTowerLeftHead: new THREE.Vector3(-towerX, towerWallTop, -28.45),
    rearTowerRightHead: new THREE.Vector3(towerX, towerWallTop, -28.45),
    eastEndFrontEave: new THREE.Vector3(buildingWidth / 2, floorTop(9) + 0.34, 0),
    eastEndFrontFoot: new THREE.Vector3(buildingWidth / 2, 0.1, 0),
    roofScreenLeft: new THREE.Vector3(-59.35, floorTop(9) + 4.67, -12.5),
    roofScreenRight: new THREE.Vector3(59.35, floorTop(9) + 4.67, -12.5),
  }
  const solids=commonSolids.concat(lowerSolids)
  const upstairs=commonSolids.concat(upperSolids)
  const solidsAt=(feet:number) => feet < thirdFloor-.01 ? solids : upstairs
  return {group,solids,solidsAt,roofRects,windPassage:WIND_PASSAGE,groundHeight:entryHeight,landmarks}
}
