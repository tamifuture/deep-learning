import * as THREE from 'three'
import { mappedBuildings } from './mapped-context.ts'
import { polygonBlocker, type SitePoint } from './site-plan.ts'
import { addLibraryFront, libraryDetailedEdges, libraryWallOutline } from './library-front.ts'
import { addTransportFront, transportCoreOutline, transportGroundOutline } from './transport-building.ts'
import { addSportsHall, sportsWallOutline } from './sports-hall.ts'
import { addRearFacades, artsCourtEdges, diningCourtEdges } from './rear-facades.ts'
import type { Footprint } from '../movement.ts'

// Only the plan comes from M004. These heights, cladding, window bays and parapets
// are drawing assumptions for this exterior pass and can be replaced building by building.
const profiles: Record<number, {height: number; levels: number; bay: number; tone: string}> = {
  1263803699: {height: 13.2, levels: 3, bay: 3.8, tone: '#b57866'},
  1263803700: {height: 12.9, levels: 3, bay: 3.7, tone: '#b67864'},
  1263980804: {height: 12.8, levels: 3, bay: 3.4, tone: '#a97563'},
  1263980806: {height: 19.8, levels: 5, bay: 4.0, tone: '#a87460'},
  1263980807: {height: 7.6, levels: 2, bay: 2.8, tone: '#aa8977'},
  1263980808: {height: 7.6, levels: 2, bay: 2.8, tone: '#aa8977'},
  1264094953: {height: 19.2, levels: 5, bay: 3.6, tone: '#b88c7c'},
}

// An eight-bay tile keeps independent window framing readable from the pavement
// without adding a draw call for each pane. UVs are fitted to each mapped edge.
export function facade(tone: string) {
  const material = new THREE.MeshStandardMaterial({color: tone, roughness: .79, side: THREE.DoubleSide})
  if (typeof document === 'undefined') return material
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const g = canvas.getContext('2d')!
  g.fillStyle = tone
  g.fillRect(0, 0, 512, 128)
  for (let y=0; y<128; y+=8) {
    g.fillStyle='rgba(55,42,33,.11)'
    g.fillRect(0,y,512,1)
    for (let x = y%16 ? 9 : 0; x<512; x+=23) g.fillRect(x,y,1,8)
  }
  for (let i=0; i<8; i++) {
    const x = i*64 + 10, w = 44, top = 17, h = 69
    g.fillStyle = '#524f4b'
    g.fillRect(x-2,top-2,w+4,h+6)
    const glass = g.createLinearGradient(0,top,0,top+h)
    glass.addColorStop(0,i===4 ? '#b5b3a0' : '#a3b1b6')
    glass.addColorStop(.55,i===4 ? '#a79e86' : '#788b94')
    glass.addColorStop(1,i%3===1 ? '#6c6e69' : '#4b5b61')
    g.fillStyle = glass
    g.fillRect(x,top,w,h)
    g.fillStyle = '#625e58'
    g.fillRect(x+w/2-1,top,2,h)
    g.fillRect(x,top+h*.28,w,2)
    g.fillStyle = '#c3b4a2'
    g.fillRect(x-3,top+h+3,w+6,3)
  }
  g.fillStyle = '#8a776d'
  g.fillRect(0,121,512,3)
  g.fillStyle = '#c1b4a5'
  g.fillRect(0,124,512,3)
  const tile = new THREE.CanvasTexture(canvas)
  tile.colorSpace = THREE.SRGBColorSpace
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  tile.anisotropy = 4
  material.color.set(0xffffff)
  material.map = tile
  return material
}

const customFacadeEdges: Partial<Record<number, readonly number[]>> = {
  1263803699: diningCourtEdges,
  1263803700: artsCourtEdges,
  1263980806: libraryDetailedEdges,
  1264094953: [1],
}

export function wallStrip(ring: SitePoint[], bottom: number, top: number, levels: number, bay: number, detailedEdges: readonly number[]) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const clockwise = THREE.ShapeUtils.isClockWise(ring.map(([x,z]) => new THREE.Vector2(x,-z)))
  for (const [i, [x,z]] of ring.entries()) {
    const [xx,zz] = ring[(i+1)%ring.length]
    if (detailedEdges.includes(i)) continue
    const offset = positions.length/3
    positions.push(x,bottom,z, xx,bottom,zz, xx,top,zz, x,top,z)
    const repeats = Math.max(1,Math.round(Math.hypot(xx-x,zz-z)/bay)) / 8
    uvs.push(0,0, repeats,0, repeats,levels, 0,levels)
    const order = clockwise ? [2,1,0,3,2,0] : [0,1,2,0,2,3]
    for (const p of order) indices.push(offset+p)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function addNeighborBuildings(group: THREE.Group, solids:Footprint[], dusk:{value:number}) {
  const roof = new THREE.MeshStandardMaterial({color:0x888785, roughness:.92})
  const coping = new THREE.MeshStandardMaterial({color:0xc0b4a5, roughness:.76, side:THREE.DoubleSide})
  const base = new THREE.MeshStandardMaterial({color:0x8d8278, roughness:.9, side:THREE.DoubleSide})
  for (const {id,name,points} of mappedBuildings) {
    const building = new THREE.Group()
    building.name = (name || '图书馆连接体') + ' · M004 平面 / 估算立面'
    building.userData.osmWay = id
    group.add(building)
    if (id === 1263691247) {
      addSportsHall(building, points, dusk)
      continue
    }
    const {height,levels,bay,tone} = profiles[id]
    const dining=id===1263803699, arts=id===1263803700
    const library=id===1263980806, transport=id===1264094953
    const detailedEdges = customFacadeEdges[id] ?? []
    const core = transport ? transportCoreOutline(points) : points
    const cap = new THREE.ShapeGeometry(new THREE.Shape(core.map(([x,z]) => new THREE.Vector2(x,-z))))
    cap.rotateX(-Math.PI/2).translate(0,height,0)
    building.add(new THREE.Mesh(cap,roof),
      new THREE.Mesh(wallStrip(core,0,1,1,bay,detailedEdges),base),
      new THREE.Mesh(wallStrip(core,1,height-.45,levels,bay,detailedEdges),facade(tone)),
      new THREE.Mesh(wallStrip(core,height-.45,height+.25,1,bay,detailedEdges),coping))
    if (library) addLibraryFront(building)
    if (transport) addTransportFront(building,points,height)
    for (const mesh of building.children) mesh.castShadow = mesh.receiveShadow = true
    if (dining || arts) addRearFacades(building,points,dining,height,solids)
  }
  return polygonBlocker(mappedBuildings.map(b => {
    switch (b.id) {
      case 1263691247: return sportsWallOutline(b.points)
      case 1263980806: return libraryWallOutline(b.points)
      case 1264094953: return transportGroundOutline(b.points)
      default: return b.points
    }
  }))
}
