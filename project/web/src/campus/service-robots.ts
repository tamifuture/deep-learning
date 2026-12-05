import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { MAX_STEP_HEIGHT, WALKER_RADIUS, type WalkSurface } from '../movement.ts'
import type { NeutralTarget } from '../forge/battle.ts'

type Stop = readonly [x: number, z: number, inspect?: number]
type Activity = 'patrol' | 'inspect' | 'yield' | 'disabled'
type Robot = {
  id: string
  root: THREE.Group
  pod: THREE.Group
  wheels: THREE.Group[]
  status: THREE.MeshStandardMaterial
  smoke: THREE.Group
  smokeMaterial: THREE.MeshBasicMaterial
  route: readonly Stop[]
  next: number
  ground: number
  wait: number
  phase: number
  speed: number
  activity: Activity
  hp: number
  maxHp: number
  flash: number
  down: boolean
  revive: number
  wreckTime: number
  wreck: THREE.Vector2
  downAt: number
  revivedAt: number
}

// Short, separate loops on the entrance forecourt, clear of the stairs, tree beds and curb.
const routes: readonly (readonly Stop[])[] = [
  [[-2.8, 18, 1.3], [-4.0, 14.0], [-7.2, 14.5, 2.4], [-7.4, 19.5], [-5.0, 21.5]],
  [[4.8, 16.5], [4.9, 12.7, 1.8], [9.6, 13.5], [11.5, 20.9, 2.7], [5.8, 21.1]],
  [[-12.2, 24.9], [-17.8, 24.0, 2.7], [-17.1, 30.8], [-11.1, 30.5, 1.4]],
]

const BODY_RADIUS = .88
const WALK_CLEARANCE = BODY_RADIUS + WALKER_RADIUS
const FLOOR_TOLERANCE = .55
const PAVER_LIFT = .018 // The forecourt's visual surface sits just above its movement datum.
const AIM_Y = .69
const AXLE_HALF_TRACK = .48
const TIRE_RADIUS = .235
const MAX_HP = 54
const REVIVE_SECONDS = 5
const UP = new THREE.Vector3(0, 1, 0)
const STATUS = {
  patrol: new THREE.Color(0x59d7a7),
  inspect: new THREE.Color(0xffc67b),
  yield: new THREE.Color(0xdf8b48),
  disabled: new THREE.Color(0x7d2d24),
}

// Local-space solid volumes, in metres. Keep the gap beneath the chassis and
// the air above the lid open rather than using the larger walking clearance.
const occluders = [
  new THREE.Box3(new THREE.Vector3(-.48, .25, -.657), new THREE.Vector3(.48, .47, .657)),
  new THREE.Box3(new THREE.Vector3(-.47, .445, -.578), new THREE.Vector3(.47, .977, .578)),
  new THREE.Box3(new THREE.Vector3(-.137, .977, -.132), new THREE.Vector3(.297, 1.26, .302)),
  ...[-1, 1].flatMap(side => [-.40, .40].map(z => new THREE.Box3(
    new THREE.Vector3(side * AXLE_HALF_TRACK - .091, 0, z - TIRE_RADIUS),
    new THREE.Vector3(side * AXLE_HALF_TRACK + .091, TIRE_RADIUS * 2, z + TIRE_RADIUS),
  ))),
]

function texture(size: number, pixel: (x: number, y: number) => readonly [number, number, number, number], srgb = false) {
  const bytes = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    bytes.set(pixel(x, y), (y * size + x) * 4)
  }
  const map = new THREE.DataTexture(bytes, size, size)
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.generateMipmaps = true
  if (srgb) map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  return map
}

function paintWear() {
  const size = 96
  return texture(size, (x, y) => {
    const grain = Math.sin(x * 63.63 + y * 91.07) * 43758.55
    const noise = grain - Math.floor(grain)
    const edge = Math.min(x, y, size - 1 - x, size - 1 - y)
    const runoff = Math.max(0, Math.sin(x * .21 + .6 * Math.cos(y * .12))) ** 5
    const dirt = 8 * Math.sin(x * .12 + y * .07) + 12 * runoff * (1 - y / size)
    const chip = noise > .9 && edge < 7 ? 82 : 0
    const wear = Math.round(243 - dirt - 12 * noise - chip)
    return [wear, wear - 3, wear - 7, 255]
  }, true)
}

function groundShade() {
  return texture(48, (x, y) => {
    const u = (x - 23.5) / 23.5, v = (y - 23.5) / 23.5
    const body = Math.max(0, 1 - u * u - v * v) ** 2
    const tires = Math.exp(-38 * (Math.abs(u) - .43) ** 2 - 43 * (Math.abs(v) - .35) ** 2)
    return [15, 18, 17, Math.min(255, Math.round(143 * body + 49 * tires))]
  }, true)
}

function makeKit() {
  const wear = paintWear()
  const paint = (color: number, roughness: number) => new THREE.MeshStandardMaterial({ color, map: wear, roughness, metalness: .13 })
  return {
    ivory: paint(0xe9e1cb, .59),
    green: [0x526c57, 0x456761, 0x69714c].map(color => paint(color, .61)),
    rubber: new THREE.MeshStandardMaterial({ color: 0x242826, roughness: .91 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8e9990, roughness: .47, metalness: .62 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x243c3a, roughness: .22, metalness: .35 }),
    stripe: new THREE.MeshStandardMaterial({ color: 0xbcc58e, roughness: .68 }),
    shadow: new THREE.MeshBasicMaterial({ map: groundShade(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    shadowPlane: new THREE.PlaneGeometry(2.25, 2.60),
    deck: new RoundedBoxGeometry(.92, .215, 1.20, 2, .055),
    shell: new RoundedBoxGeometry(.94, .455, 1.12, 3, .096),
    lid: new RoundedBoxGeometry(.865, .117, .99, 2, .05),
    bumper: new RoundedBoxGeometry(.96, .13, .105, 2, .03),
    hatch: new RoundedBoxGeometry(.025, .228, .53, 2, .011),
    band: new RoundedBoxGeometry(.57, .082, .053, 2, .023),
    diode: new RoundedBoxGeometry(.097, .029, .024, 2, .01),
    badge: new THREE.PlaneGeometry(.29, .126),
    collar: new THREE.CylinderGeometry(.164, .184, .076, 24),
    pod: new THREE.CylinderGeometry(.212, .216, .122, 28),
    cap: new THREE.CylinderGeometry(.174, .219, .065, 28),
    // The profile rolls around X. Circumferential grooves alternate with broad wet tread shoulders.
    tire: new THREE.LatheGeometry([
      [.131, -.091], [.177, -.091], [.219, -.082], [.232, -.063], [.235, -.041],
      [.228, -.035], [.228, -.024], [.235, -.018], [.235, .018], [.228, .024],
      [.228, .035], [.235, .041], [.232, .063], [.219, .082], [.177, .091], [.131, .091],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 28).rotateZ(Math.PI / 2),
    hub: new THREE.CylinderGeometry(.134, .134, .185, 20).rotateZ(Math.PI / 2),
    hubCap: new THREE.CylinderGeometry(.080, .096, .026, 8).rotateZ(-Math.PI / 2),
    rib: new THREE.BoxGeometry(.015, .024, .32),
    bolt: new THREE.SphereGeometry(.014, 6, 4),
  }
}

type Kit = ReturnType<typeof makeKit>

function serialBadge(number: number) {
  const glyphs = ['111/101/101/101/111', '010/110/010/010/111', '111/001/111/100/111', '111/001/111/001/111']
  const digits = [glyphs[0].split('/'), glyphs[number].split('/')]
  return texture(32, (x, y) => {
    const row = Math.floor((25 - y) / 4)
    const digit = x >= 17 ? 1 : 0
    const col = Math.floor((x - (digit ? 17 : 4)) / 3)
    if (digits[digit][row]?.[col] === '1') return [232, 226, 204, 255]
    if (x < 2 || y < 2 || x > 29 || y > 29) return [115, 132, 101, 255]
    return [42, 66, 56, 255]
  }, true)
}

function buildRobot(kit: Kit, index: number, ground: number): Robot {
  const route = routes[index]
  const [x, z] = route[0]
  const root = new THREE.Group()
  const id = `service-${String(index + 1).padStart(2, '0')}`
  root.name = `Campus facilities cart · ${id}`
  root.position.set(x, ground + PAVER_LIFT, z)
  root.rotation.y = Math.atan2(route[1][0] - x, route[1][1] - z)
  const green = kit.green[index]
  function part(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent = root) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.receiveShadow = material !== kit.shadow
    parent.add(mesh)
    return mesh
  }

  // Layer the moving contact patch over the wet-paving reflection plane (Y=.041).
  // The carts do not cast into the campus's cached sun shadow map.
  const shadow = part(kit.shadowPlane, kit.shadow, 0, .027, 0)
  shadow.rotation.x = -Math.PI / 2
  shadow.renderOrder = 1
  part(kit.deck, green, 0, .36, 0)
  part(kit.shell, kit.ivory, 0, .6725, 0)
  part(kit.lid, green, 0, .9185, .013)
  const status = new THREE.MeshStandardMaterial({ color: 0xd8e6db, emissive: STATUS.patrol, emissiveIntensity: .6, roughness: .3 })
  for (const end of [-1, 1]) {
    part(kit.bumper, kit.rubber, 0, .329, end * .605)
    part(kit.band, kit.rubber, 0, .619, end * .552)
    for (const side of [-1, 1]) part(kit.diode, status, side * .193, .619, end * .577)
  }
  const badge = new THREE.MeshStandardMaterial({ map: serialBadge(index + 1), roughness: .77 })
  part(kit.badge, badge, 0, .768, -.563).rotation.y = Math.PI

  const wheels: THREE.Group[] = []
  for (const side of [-1, 1]) {
    part(kit.hatch, green, side * .467, .666, .026)
    part(kit.rib, kit.stripe, side * .480, .668, .026)
    for (const end of [-1, 1]) {
      part(kit.bolt, kit.steel, side * .477, .735, end * .182 + .026)
      const wheel = new THREE.Group()
      wheel.position.set(side * AXLE_HALF_TRACK, TIRE_RADIUS, end * .40)
      root.add(wheel)
      part(kit.tire, kit.rubber, 0, 0, 0, wheel)
      part(kit.hub, kit.steel, 0, 0, 0, wheel)
      const cap = part(kit.hubCap, green, side * .099, 0, 0, wheel)
      if (side < 0) cap.rotation.y = Math.PI
      wheels.push(wheel)
    }
  }

  // A low, glazed weather scanner; it sweeps independently of the parked chassis.
  const pod = new THREE.Group()
  pod.position.set(.08, .978, .085)
  root.add(pod)
  part(kit.collar, kit.steel, 0, .035, 0, pod)
  part(kit.pod, kit.glass, 0, .133, 0, pod)
  part(kit.cap, kit.ivory, 0, .226, 0, pod)
  part(kit.diode, status, 0, .14, .214, pod)

  // A compact low-poly plume marks a stopped cart without adding another draw call per puff.
  const smokeMaterial = new THREE.MeshBasicMaterial({ color: 0x1d211e, transparent: true, opacity: 0, depthWrite: false })
  const smoke = new THREE.Group()
  for (let i = 0; i < 5; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(.11 + i * .05, 0), smokeMaterial)
    puff.position.set((i % 2 ? -1 : 1) * i * .12, i * .10, (i % 2 ? 1 : -1) * i * .09)
    smoke.add(puff)
  }
  smoke.position.set(0, .98, 0)
  smoke.visible = false
  root.add(smoke)

  return { id, root, pod, wheels, status, smoke, smokeMaterial, route, ground, next: 1, wait: 0, phase: index * 1.8,
    speed: [.89, .79, .84][index], activity: 'patrol', hp: MAX_HP, maxHp: MAX_HP, flash: 0,
    down: false, revive: 0, wreckTime: 0, wreck: new THREE.Vector2(x, z), downAt: 0, revivedAt: 0 }
}

// Only yield to something ahead of travel, so a cart can move away from
// someone who walks up alongside it. Check the whole lookahead, not its tip.
function inTravelLane(x: number, z: number, dx: number, dz: number, distance: number, ox: number, oz: number, radius: number) {
  const vx = ox - x, vz = oz - z
  const ahead = vx * dx + vz * dz
  if (ahead <= 0) return false
  const t = Math.min(ahead, distance)
  return (vx - dx * t) ** 2 + (vz - dz * t) ** 2 < radius ** 2
}

export class ServiceRobots implements NeutralTarget {
  private readonly robots: Robot[]
  private readonly ray = new THREE.Ray()
  private readonly rayOrigin = new THREE.Vector3()
  private readonly rayDirection = new THREE.Vector3()
  private readonly hitPoint = new THREE.Vector3()
  private readonly player = new THREE.Vector3()
  private clock = 0
  private readonly surface: WalkSurface

  constructor(scene: THREE.Scene, surface: WalkSurface) {
    this.surface = surface
    const kit = makeKit()
    this.robots = routes.map((route, index) => {
      const [x, z] = route[0]
      const bot = buildRobot(kit, index, surface.groundHeight?.(x, z) ?? 0)
      scene.add(bot.root)
      return bot
    })
  }

  private clearGround(x: number, z: number, ground: number) {
    const { bounds, solids, isWaterBlocked, isBuildingBlocked, groundHeight, maxDrop } = this.surface
    if (x - BODY_RADIUS < bounds.minX || x + BODY_RADIUS > bounds.maxX ||
        z - BODY_RADIUS < bounds.minZ || z + BODY_RADIUS > bounds.maxZ) return undefined
    if (isWaterBlocked?.(x, z, BODY_RADIUS) || isBuildingBlocked?.(x, z, BODY_RADIUS)) return undefined
    for (const box of solids) {
      const dx = Math.max(box.minX - x, x - box.maxX, 0)
      const dz = Math.max(box.minZ - z, z - box.maxZ, 0)
      if (dx * dx + dz * dz < BODY_RADIUS ** 2) return undefined
    }
    const y = groundHeight?.(x, z) ?? ground
    if (!Number.isFinite(y) || y - ground > MAX_STEP_HEIGHT || ground - y > (maxDrop ?? MAX_STEP_HEIGHT)) return undefined
    return y
  }

  private step(bot: Robot, dt: number, player: THREE.Vector3, floor: number) {
    if (bot.wait > 0) {
      bot.wait = Math.max(0, bot.wait - dt)
      bot.activity = 'inspect'
      return
    }
    const p = bot.root.position
    const [tx, tz, inspect] = bot.route[bot.next]
    const vx = tx - p.x, vz = tz - p.z
    const distance = Math.hypot(vx, vz)
    const dx = distance > 0 ? vx / distance : 0
    const dz = distance > 0 ? vz / distance : 0
    const stride = Math.min(distance, bot.speed * dt)
    const lookahead = Math.min(distance, 1.05)
    const resumeMargin = bot.activity === 'yield' ? .12 : 0
    if ((Math.abs(floor - bot.ground) < FLOOR_TOLERANCE &&
        inTravelLane(p.x, p.z, dx, dz, lookahead, player.x, player.z, WALK_CLEARANCE + .25 + resumeMargin)) ||
        this.robots.some(other => other !== bot && Math.abs(other.ground - bot.ground) < FLOOR_TOLERANCE &&
          inTravelLane(p.x, p.z, dx, dz, lookahead, other.root.position.x, other.root.position.z, 2 * BODY_RADIUS + .12 + resumeMargin))) {
      bot.activity = 'yield'
      return
    }
    const x = p.x + dx * stride, z = p.z + dz * stride
    const ground = this.clearGround(x, z, bot.ground)
    if (ground === undefined) {
      bot.activity = 'yield'
      return
    }

    const heading = distance > 0 ? Math.atan2(dx, dz) : bot.root.rotation.y
    const delta = heading - bot.root.rotation.y
    const error = Math.atan2(Math.sin(delta), Math.cos(delta))
    const turn = THREE.MathUtils.clamp(error, -2.3 * dt, 2.3 * dt)
    bot.root.rotation.y += turn
    // Rotate before rolling; both wheel tracks turn in place when the cart pivots.
    const rolling = Math.abs(error - turn) < .02
    bot.wheels.forEach((wheel, i) => {
      const side = i < 2 ? -1 : 1
      wheel.rotation.x += ((rolling ? stride : 0) - side * turn * AXLE_HALF_TRACK) / TIRE_RADIUS
    })
    bot.activity = 'patrol'
    if (!rolling) return
    bot.ground = ground
    p.set(x, ground + PAVER_LIFT, z)
    if (distance <= stride + 1e-6) {
      bot.next = (bot.next + 1) % bot.route.length
      bot.wait = inspect ?? 0
      if (bot.wait > 0) bot.activity = 'inspect'
    }
  }

  private updateWreck(bot: Robot, dt: number) {
    bot.wreckTime += dt
    const settle = Math.min(1, bot.wreckTime / .45)
    bot.root.rotation.z = .18 * settle
    bot.root.position.y = bot.ground + PAVER_LIFT - .05 * settle
    bot.pod.rotation.y = THREE.MathUtils.damp(bot.pod.rotation.y, .85, 4, dt)
    bot.status.emissive.setHex(0x7d2d24)
    bot.status.emissiveIntensity = .2 + .05 * Math.sin(bot.phase * 4)
    bot.smoke.visible = true
    bot.smokeMaterial.opacity = .62 * Math.max(0, 1 - bot.wreckTime / REVIVE_SECONDS)
    bot.smoke.position.y = .98 + Math.min(.7, bot.wreckTime * .16)
    bot.smoke.rotation.y += dt * .5
  }

  // Revive on the first clear ring point that respects ground, solids, the player and other carts.
  private revive(bot: Robot): boolean {
    const phase = bot.wreck.x * .37 + bot.wreck.y * .19
    for (const radius of [1.25, 1.9, 2.55, 3.2]) {
      for (let i = 0; i < 12; i++) {
        const angle = phase + i * Math.PI / 6
        const x = bot.wreck.x + Math.cos(angle) * radius
        const z = bot.wreck.y + Math.sin(angle) * radius
        const ground = this.clearGround(x, z, bot.ground)
        if (ground === undefined) continue
        if (Math.hypot(this.player.x - x, this.player.z - z) < WALK_CLEARANCE + .45) continue
        if (this.robots.some(other => other !== bot &&
          Math.hypot(other.root.position.x - x, other.root.position.z - z) < 2 * BODY_RADIUS + .3)) continue
        bot.root.position.set(x, ground + PAVER_LIFT, z)
        bot.ground = ground
        bot.hp = bot.maxHp
        bot.down = false
        bot.revive = 0
        bot.wreckTime = 0
        bot.wait = 0
        bot.activity = 'patrol'
        bot.root.rotation.z = 0
        bot.smoke.visible = false
        bot.smokeMaterial.opacity = 0
        bot.revivedAt = this.clock
        return true
      }
    }
    return false
  }

  update(dt: number, player: THREE.Vector3, playerFloor: number) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const elapsed = Math.min(dt, .20)
    this.clock += dt
    this.player.copy(player)
    const steps = Math.ceil(elapsed / .05)
    for (const bot of this.robots) {
      bot.flash = Math.max(0, bot.flash - elapsed)
      if (bot.down) {
        bot.revive = Math.max(0, bot.revive - dt)
        this.updateWreck(bot, elapsed)
        if (bot.revive === 0) this.revive(bot)
        continue
      }
      for (let i = 0; i < steps; i++) this.step(bot, elapsed / steps, player, playerFloor)
      bot.phase += elapsed
      const scan = bot.activity === 'inspect' ? .97 * Math.sin(bot.phase * 2.5) : bot.activity === 'yield' ? .24 : 0
      bot.pod.rotation.y = THREE.MathUtils.damp(bot.pod.rotation.y, scan, 5, elapsed)
      if (bot.flash > 0) {
        bot.status.emissive.setHex(0xffe3c2)
        bot.status.emissiveIntensity = 5
      } else {
        bot.status.emissive.copy(STATUS[bot.activity])
        bot.status.emissiveIntensity = bot.activity === 'yield' ? .56 + .24 * Math.sin(bot.phase * 6) : .6
      }
    }
  }

  /** One shot applied to a specific cart; wrecks ignore further hits without resetting. */
  hit(id: string, damage: number): boolean {
    const bot = this.robots.find(candidate => candidate.id === id)
    if (!bot || bot.down || bot.hp <= 0) return false
    bot.hp = Math.max(0, bot.hp - damage)
    bot.flash = .2
    if (bot.hp > 0) return false
    bot.down = true
    bot.activity = 'disabled'
    bot.revive = REVIVE_SECONDS
    bot.wreckTime = 0
    bot.wreck.set(bot.root.position.x, bot.root.position.z)
    bot.downAt = this.clock
    bot.smoke.visible = true
    bot.smokeMaterial.opacity = .62
    return true
  }

  clockNow() {
    return this.clock
  }

  blocks(x: number, z: number, floor: number): boolean {
    return this.robots.some(({ root, ground }) => Math.abs(floor - ground) < FLOOR_TOLERANCE &&
      (x - root.position.x) ** 2 + (z - root.position.z) ** 2 < WALK_CLEARANCE ** 2)
  }

  /** Nearest cart or wreck surface for one player shot. */
  hitTest(from: THREE.Vector3, dir: THREE.Vector3, max: number): { id: string; distance: number } | undefined {
    const length = dir.length()
    if (!(max > 0) || !Number.isFinite(length) || length === 0) return undefined
    let nearest = max, id: string | undefined
    for (const bot of this.robots) {
      const yaw = -bot.root.rotation.y
      this.rayOrigin.copy(from).sub(bot.root.position).applyAxisAngle(UP, yaw)
      this.rayDirection.copy(dir).multiplyScalar(1 / length).applyAxisAngle(UP, yaw)
      this.ray.set(this.rayOrigin, this.rayDirection)
      for (const box of occluders) {
        if (box.containsPoint(this.rayOrigin)) return { id: bot.id, distance: 0 }
        if (this.ray.intersectBox(box, this.hitPoint)) {
          const distance = this.hitPoint.distanceTo(this.rayOrigin)
          if (distance < nearest) { nearest = distance; id = bot.id }
        }
      }
    }
    return id ? { id, distance: nearest } : undefined
  }

  /** Distance to the nearest solid cart surface, or max for an unobstructed segment. */
  distanceToRay(from: THREE.Vector3, dir: THREE.Vector3, max: number): number {
    const length = dir.length()
    if (!(max > 0) || !Number.isFinite(length) || length === 0) return max
    let nearest = max
    for (const { root } of this.robots) {
      const yaw = -root.rotation.y
      this.rayOrigin.copy(from).sub(root.position).applyAxisAngle(UP, yaw)
      this.rayDirection.copy(dir).multiplyScalar(1 / length).applyAxisAngle(UP, yaw)
      this.ray.set(this.rayOrigin, this.rayDirection)
      for (const box of occluders) {
        if (box.containsPoint(this.rayOrigin)) return 0
        if (this.ray.intersectBox(box, this.hitPoint)) nearest = Math.min(nearest, this.hitPoint.distanceTo(this.rayOrigin))
      }
    }
    return nearest
  }

  snapshot(): { id: string; x: number; y: number; z: number; state: string; hp: number; maxHp: number; down: boolean; revive: number; downAt: number; revivedAt: number }[] {
    return this.robots.map(({ id, root, activity, hp, maxHp, down, revive, downAt, revivedAt }) => {
      const { x, y, z } = root.position
      return { id, x, y: y + AIM_Y, z, state: activity, hp, maxHp, down, revive, downAt, revivedAt }
    })
  }
}
