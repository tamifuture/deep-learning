export type Position = { x: number; z: number }
export type Footprint = { minX: number; maxX: number; minZ: number; maxZ: number }
export type WalkSurface = {
  bounds: Footprint
  solids: readonly Footprint[]
  isWaterBlocked?: (x: number, z: number, radius: number) => boolean
  isBuildingBlocked?: (x: number, z: number, radius: number) => boolean
  groundHeight?: (x: number, z: number) => number
  maxDrop?: number
}

export const YARD_HALF_SIZE = 9
export const BUILDING_FOOTPRINT = { width: 3, depth: 2 } as const
export const WALKER_RADIUS = 0.3
export const CAMPUS_WALK_SPEED = .74 // model metres per second
export const CAMPUS_SPRINT_SPEED = 1.82
export const MAX_STEP_HEIGHT = 0.24

/** Hold Shift to reach running pace in a quarter second; release to ease back to a walk. */
export function approachWalkSpeed(current:number, sprint:boolean, dt:number) {
  const rate = (CAMPUS_SPRINT_SPEED - CAMPUS_WALK_SPEED) / (sprint ? .25 : .20)
  return sprint ? Math.min(CAMPUS_SPRINT_SPEED, current + rate * dt)
                : Math.max(CAMPUS_WALK_SPEED, current - rate * dt)
}
export const EYE_HEIGHT = 1.65
export const START: Readonly<Position> = { x: 0, z: 6 }

const yardSurface: WalkSurface = {
  bounds: { minX: -YARD_HALF_SIZE, maxX: YARD_HALF_SIZE, minZ: -YARD_HALF_SIZE, maxZ: YARD_HALF_SIZE },
  solids: [{
    minX: -BUILDING_FOOTPRINT.width / 2, maxX: BUILDING_FOOTPRINT.width / 2,
    minZ: -BUILDING_FOOTPRINT.depth / 2, maxZ: BUILDING_FOOTPRINT.depth / 2,
  }],
}

function slide(from: number, delta: number, other: number, axis: 'x' | 'z', site: WalkSurface) {
  if (!delta) return from
  const alongX = axis === 'x'
  const min = alongX ? 'minX' : 'minZ'
  const max = alongX ? 'maxX' : 'maxZ'
  let target = Math.max(site.bounds[min] + WALKER_RADIUS, Math.min(site.bounds[max] - WALKER_RADIUS, from + delta))
  for (const box of site.solids) {
    const gap = Math.max(0, box[alongX ? 'minZ' : 'minX'] - other, other - box[alongX ? 'maxZ' : 'maxX'])
    if (gap >= WALKER_RADIUS) continue
    const margin = Math.sqrt(WALKER_RADIUS ** 2 - gap ** 2)
    const low = box[min] - margin
    const high = box[max] + margin
    if (delta > 0 && from <= low + 1e-9) target = Math.min(target, low)
    if (delta < 0 && from >= high - 1e-9) target = Math.max(target, high)
  }
  const x = alongX ? target : other
  const z = alongX ? other : target
  if (site.isWaterBlocked?.(x, z, WALKER_RADIUS) || site.isBuildingBlocked?.(x, z, WALKER_RADIUS)) return from
  if (site.groundHeight) {
    const before = site.groundHeight(alongX ? from : other, alongX ? other : from)
    const change = site.groundHeight(x, z) - before
    if (change > MAX_STEP_HEIGHT || (site.maxDrop !== undefined && change < -site.maxDrop)) return from
  }
  return target
}

export function moveWalker(position: Position, forward: number, right: number, yaw: number, distance: number,
  site: WalkSurface = yardSurface, acceptStep?: (x:number,z:number)=>boolean): Position {
  const length = Math.hypot(forward, right)
  if (length === 0 || distance <= 0) return position
  const scale = distance / length
  const dx = (-Math.sin(yaw) * forward + Math.cos(yaw) * right) * scale
  const dz = (-Math.cos(yaw) * forward - Math.sin(yaw) * right) * scale
  const steps = Math.ceil(distance / (WALKER_RADIUS * 0.5))
  let { x, z } = position
  for (let i = 0; i < steps; i++) {
    const nextX = slide(x, dx / steps, z, 'x', site)
    const nextZ = slide(z, dz / steps, nextX, 'z', site)
    if (acceptStep && !acceptStep(nextX,nextZ)) break
    x = nextX
    z = nextZ
  }
  return { x, z }
}
