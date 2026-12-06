import * as T from 'three'
import { makeDrone } from './units.ts'

// A single large craft loiters above the south forecourt. It stays out of Battle
// so it never inherits patrol fire, room clearing or enemy retreat logic.
const anchor = new T.Vector3(-9.6, 10.1, 6.4)
const orbit = { x: 4.6, z: 3.2, speed: .105 }
export const FLYER_MAX_HP = 720

export class NeutralFlyer {
  readonly group = new T.Group()
  readonly maxHp = FLYER_MAX_HP
  private readonly art = makeDrone('core')
  private readonly spin = new T.Group()
  private readonly shadow: T.Mesh
  private readonly hitPoint = new T.Vector3()
  private readonly ray = new T.Ray()
  private readonly sphere = new T.Sphere()
  private time = 0
  private hp = FLYER_MAX_HP
  private flash = 0
  private dying = 0
  private deathY = 0

  constructor(scene: T.Scene, private readonly groundHeight: (x: number, z: number) => number) {
    this.group.name = '南广场 · 大型飞行机械'
    this.art.root.scale.multiplyScalar(2.2)
    // The sun atlas is baked once; a moving silhouette must not leave a stale shadow.
    this.art.root.traverse(o => { if (o instanceof T.Mesh) o.castShadow = false })

    const ringMaterial = new T.MeshStandardMaterial({ color: 0x2b353d, roughness: .42, metalness: .62 })
    const beaconMaterial = new T.MeshStandardMaterial({ color: 0xff7a2e, emissive: 0xff4a12, emissiveIntensity: 2.2, roughness: .3 })
    const ring = new T.Mesh(new T.TorusGeometry(3.9, .10, 6, 72), ringMaterial)
    ring.rotation.x = Math.PI / 2
    ring.position.y = -.35
    this.spin.add(ring)
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2
      const beacon = new T.Mesh(new T.BoxGeometry(.56, .16, .27), beaconMaterial)
      beacon.position.set(Math.cos(angle) * 3.9, -.35, Math.sin(angle) * 3.9)
      beacon.rotation.y = -angle
      this.spin.add(beacon)
    }

    const shadowMaterial = new T.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 p; void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 p; void main(){float a=1.-smoothstep(.05,1.,dot(p,p));gl_FragColor=vec4(.055,.061,.067,a*a*.42);}',
    })
    this.shadow = new T.Mesh(new T.PlaneGeometry(10.6, 7.8).rotateX(-Math.PI / 2), shadowMaterial)

    this.group.add(this.art.root, this.spin)
    scene.add(this.group, this.shadow)
    this.place()
  }

  private place() {
    const angle = this.time * orbit.speed
    const x = anchor.x + Math.cos(angle) * orbit.x
    const z = anchor.z + Math.sin(angle) * orbit.z
    const y = anchor.y + Math.sin(this.time * .31) * .58
    this.group.position.set(x, y, z)
    // Tangent heading keeps the long axis sweeping across the forecourt.
    this.group.rotation.y = -angle
    this.group.rotation.z = Math.sin(this.time * .19) * .045
    this.shadow.position.set(x, this.groundHeight(x, z) + .022, z)
  }

  update(dt: number) {
    if (dt <= 0) return
    this.flash = Math.max(0, this.flash - dt)
    if (this.hp > 0) {
      this.time += dt
      this.place()
      this.spin.rotation.y += dt * .26
      this.art.rotor.rotation.y += dt * 3.1
      this.art.shell.rotation.z = .05 * Math.sin(this.time * .7)
      this.art.signal.emissiveIntensity = this.flash > 0 ? 6 : 1.8 + .7 * Math.sin(this.time * 2.3)
      return
    }
    if (!this.group.visible) return
    // A single one-way shutdown: the craft loses lift, rolls and leaves the scene.
    this.dying += dt
    const fall = Math.min(1, this.dying / 2.3)
    this.group.position.y = this.deathY - fall * fall * 5.4
    this.group.rotation.y += dt * .55
    this.group.rotation.z = Math.min(.44, this.dying * .22)
    this.spin.rotation.y += dt * .32
    this.art.signal.emissiveIntensity = this.dying < 1.7 ? 4.4 * (.5 + .5 * Math.sin(this.dying * 38)) : .12
    this.shadow.visible = false
    if (this.dying > 2.4) this.group.visible = false
  }

  hitTest(from: T.Vector3, dir: T.Vector3, max: number) {
    if (this.hp <= 0) return undefined
    this.ray.set(from, dir)
    this.sphere.set(this.group.position, 3.5)
    const hit = this.ray.intersectSphere(this.sphere, this.hitPoint)
    if (!hit) return undefined
    const distance = from.distanceTo(hit)
    return distance <= max ? { id: 'flying-boss', distance } : undefined
  }

  hit(_id: string, damage: number) {
    if (this.hp <= 0) return false
    this.hp = Math.max(0, this.hp - damage)
    this.flash = .22
    if (this.hp > 0) return false
    this.dying = 0
    this.deathY = this.group.position.y
    this.shadow.visible = false
    return true
  }

  snapshot() {
    return {
      id: 'flying-boss', neutral: true, hostile: false,
      hp: this.hp, maxHp: this.maxHp, alive: this.hp > 0, visible: this.group.visible, dying: this.dying,
      x: this.group.position.x, y: this.group.position.y, z: this.group.position.z,
      radius: 3.9, time: this.time,
    }
  }
}
