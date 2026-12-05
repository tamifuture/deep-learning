import * as THREE from 'three'
import { mappedBuildings } from './mapped-context.ts'
import type { SitePoint } from './site-plan.ts'
import { addLibraryNorthWing } from './library-street.ts'

export const libraryDetailedEdges=[0,1,2,3,4,5,6,7]
const library=mappedBuildings.find(feature=>feature.id===1263980806)!
const [eastA,eastB]=library.points.slice(7,9)
const frontWidth=Math.hypot(eastB[0]-eastA[0],eastB[1]-eastA[1])
const doorOpening=7.6,doorPlane=-1.02,canopyFront=2.12,canopyWidth=21.96,canopyTop=3.60

// Local +z is out over the forecourt; +x goes from the south corner north.
function eastPoint(x:number,z:number):SitePoint {
  const tx=(eastA[0]-eastB[0])/frontWidth,tz=(eastA[1]-eastB[1])/frontWidth
  return [(eastA[0]+eastB[0])/2+x*tx-z*tz,(eastA[1]+eastB[1])/2+x*tz+z*tx]
}
export function libraryWallOutline(points:SitePoint[]):SitePoint[] {
  return [...points.slice(0,8),eastPoint(doorOpening/2,0),eastPoint(doorOpening/2,doorPlane),
    eastPoint(-doorOpening/2,doorPlane),eastPoint(-doorOpening/2,0),...points.slice(8)]
}

// Small slabs follow the 0.4 m skew in the mapped east facade, including the
// covered area from the pane inset to the outer lip seen in A54 and C121.5.
export const libraryCanopyRoofs=Array.from({length:4},(_,i)=>{
  const a=canopyWidth*(i/4-.5),b=a+canopyWidth/4
  const corners=[eastPoint(a,doorPlane),eastPoint(b,doorPlane),eastPoint(a,canopyFront),eastPoint(b,canopyFront)]
  return {minX:Math.min(...corners.map(p=>p[0])),maxX:Math.max(...corners.map(p=>p[0])),
    minZ:Math.min(...corners.map(p=>p[1])),maxZ:Math.max(...corners.map(p=>p[1])),top:canopyTop}
})

type Finish = 'stone' | 'glass' | 'metal' | 'screen'
type Piece = [number, number, number, number, number, number, number]

/** R013 and A54 show the same double glass towers, screens and low entrance.
 * The site frame comes from the M004 east wall. All relief and heights are estimates. */
export function addLibraryFront(building: THREE.Group) {
  const [a,b]=[eastA,eastB],width=frontWidth
  const front = new THREE.Group()
  front.name = '玉泉图书馆 · R013 正门'
  front.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2)
  // Local +z is outside the library. The tower faces and threshold meet the
  // existing collision polygon; the glazed bays and their reveals extend inward.
  front.rotation.y = Math.atan2(b[1] - a[1], a[0] - b[0])
  building.add(front)
  addLibraryNorthWing(building,library.points)

  const pieces: Record<Finish, Piece[]> = {stone: [], glass: [], metal: [], screen: []}
  function box(finish: Finish, x: number, y: number, z: number,
               w: number, h: number, d: number, color: number) {
    pieces[finish].push([x, y, z, w, h, d, color])
  }
  const brick = 0xa47a68, brickShadow = 0x856659, warmStone = 0xb9a398
  const bronze = 0x66574c, frame = 0x586363, silver = 0x929b95
  const height = 19.8
  box('stone', 0, height / 2, -1.42, width, height, .22, 0x514843)
  for (const side of [-1, 1]) {
    box('stone', side * (width / 2 - .14), height / 2, -.65, .28, height, 1.31, brick)
  }
  for (const [y, h, tone] of [[19.27, 1.06, brick], [16.18, .66, brick],
    [9.54, .96, brick], [3.90, .90, brickShadow]]) {
    box('stone', 0, y, -.74, width, h, 1.03, tone)
  }
  box('stone', 0, 19.78, -.60, width, .25, 1.23, warmStone)

  // Three fields of masonry fit between the two projecting glass shafts.
  const towerCenter = 12.65, towerWidth = 3.75
  const inner = towerCenter - towerWidth / 2, outer = towerCenter + towerWidth / 2
  for (const [left, right, bays] of [
    [-width / 2, -outer, 3], [-inner, inner, 10], [outer, width / 2, 3],
  ]) {
    const span = right - left, pitch = span / bays
    box('glass', (left + right) / 2, 17.62, -1.14, span, 2.23, .14, 0x829498)
    for (let i = 0; i <= bays; i++) {
      box('metal', left + i * pitch, 17.62, -1.03, .075, 2.23, .10, frame)
    }
    for (let i = 0; i < bays; i++) {
      const x = left + (i + .5) * pitch, win = pitch * .57
      box('stone', x - pitch / 2 + (pitch - win) / 4, 9.94, -.72,
        (pitch - win) / 2, 11.82, 1.08, brick)
      box('stone', x + pitch / 2 - (pitch - win) / 4, 9.94, -.72,
        (pitch - win) / 2, 11.82, 1.08, brick)
      box('glass', x, 12.91, -1.10, win + .02, 6.03, .15, i % 3 === 0 ? 0x718589 : 0x839598)
      for (const y of [11.44, 14.06]) box('metal', x, y, -.99, win, .075, .09, frame)
      box('metal', x, 12.91, -.99, .057, 6, .09, frame)
      box('glass', x, 6.69, -1.10, win, 4.62, .14, 0x4c5352)
      // Raised angular fretwork over the lower windows, visible in the R013 close-up.
      const unit = win * .73, line = .11
      for (const y of [5.24, 6.64, 8.04]) {
        box('screen', x, y + .40, -.83, unit, line, .16, warmStone)
        box('screen', x - unit / 2, y, -.83, line, .90, .16, warmStone)
        box('screen', x - unit * .11, y - .40, -.83, unit * .80, line, .16, warmStone)
        box('screen', x + unit * .25, y - .16, -.83, line, .50, .16, warmStone)
        box('screen', x + unit * .08, y + .05, -.83, unit * .43, line, .16, warmStone)
      }
    }
  }

  // Shallow side returns and three-dimensional framing carry the same glass
  // module around both sides and above the parapet.
  const towerHeight = 21.72, tier = towerHeight / 14
  for (const side of [-1, 1]) {
    const x = side * towerCenter
    box('glass', x, towerHeight / 2, -.63, towerWidth, towerHeight, 1.18, 0x8fa3a2)
    for (let i = 0; i <= 4; i++) {
      box('metal', x + towerWidth * (i / 4 - .5), towerHeight / 2, -.016,
        .052, towerHeight, .075, frame)
    }
    for (let i = 0; i <= 14; i++) {
      box('metal', x, .028 + i * tier, -.63, towerWidth + .07, .056, 1.27, frame)
    }
    box('metal', x, towerHeight + .07, -.63, towerWidth + .16, .13, 1.37, silver)
    const outerWidth = width / 2 - outer
    box('stone', side * (outer + outerWidth / 2), 1.78, -.70, outerWidth, 3.55, 1.05, brick)
  }

  // The dark lobby glazing closes the model. Pairs of door leaves are visible
  // from the walkway through the shallow reveal below the shared canopy.
  for (const side of [-1, 1]) {
    const flanking = inner - doorOpening / 2
    const x = side * (inner + doorOpening / 2) / 2
    box('glass', x, 1.72, -.075, flanking, 3.42, .15, 0x677e80)
    for (let i = 1; i <= 4; i++) {
      box('metal', side * (doorOpening / 2 + flanking * i / 4), 1.72, .008, .075, 3.45, .045, frame)
    }
    box('metal', x, 2.49, .008, flanking, .075, .045, frame)
    box('stone',side*(doorOpening/2+.07),1.70,doorPlane/2,.14,3.40,-doorPlane,brickShadow)
  }
  for (let i = 0; i < 6; i++) {
    const pitch = doorOpening / 6, x = (i - 2.5) * pitch
    box('glass', x, 1.70, -1.09, pitch - .05, 3.38, .14, 0x394d52)
    box('metal', x - pitch / 2, 1.70, -.97, .078, 3.40, .11, bronze)
    box('metal', x + (i % 2 ? -.43 : .43), 1.14, -.92, .045, .42, .12, silver)
  }
  box('metal', 0, 2.48, -.97, doorOpening, .10, .11, bronze)
  const canopyBack=-1.17
  box('metal',0,canopyTop-.08,(canopyBack+canopyFront)/2,canopyWidth,.16,canopyFront-canopyBack,frame)
  box('metal',0,canopyTop-.10,canopyFront-.055,canopyWidth,.20,.11,silver)
  box('stone',0,.018,doorPlane/2,doorOpening,.036,-doorPlane+.10,warmStone)

  const geometry = new THREE.BoxGeometry()
  const finishes = {
    stone: new THREE.MeshStandardMaterial({roughness: .86}),
    glass: new THREE.MeshStandardMaterial({roughness: .26, metalness: .18,
      emissive: 0x62767b, emissiveIntensity: .16}),
    metal: new THREE.MeshStandardMaterial({roughness: .48, metalness: .32}),
    screen: new THREE.MeshStandardMaterial({roughness: .73, metalness: .12}),
  }
  const matrix = new THREE.Matrix4(), tint = new THREE.Color()
  for (const finish of Object.keys(finishes) as Finish[]) {
    const mesh = new THREE.InstancedMesh(geometry, finishes[finish], pieces[finish].length)
    mesh.name = '图书馆入口 · ' + finish
    for (const [i, [x, y, z, w, h, d, color]] of pieces[finish].entries()) {
      mesh.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z))
      mesh.setColorAt(i, tint.setHex(color))
    }
    mesh.castShadow = finish === 'stone'
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    front.add(mesh)
  }

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 768
    canvas.height = 96
    const g = canvas.getContext('2d')!
    g.font = 'bold 76px "Microsoft YaHei", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (const [i, letter] of ['图', '书', '馆'].entries()) {
      g.fillStyle = '#604a30'
      g.fillText(letter, 193 + 192 * i, 56)
      g.fillStyle = '#e2c181'
      g.fillText(letter, 191 + 192 * i, 53)
    }
    const sign = new THREE.CanvasTexture(canvas)
    sign.colorSpace = THREE.SRGBColorSpace
    sign.anisotropy = 4
    const lettering = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.05),
      new THREE.MeshStandardMaterial({ map: sign, transparent: true, alphaTest: .20,
        roughness: .55, emissive: 0x5d4830, emissiveIntensity: .28 }))
    lettering.name = '图书馆金色馆名'
    // The masonry piers project to z=-.18. Mount the whole inscription in
    // front of them so the upper strokes remain visible from the pavement.
    lettering.position.set(0, 4.01, -.09)
    front.add(lettering)
  }
}
