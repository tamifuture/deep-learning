// M003: © OpenStreetMap contributors, Open Database License 1.0.
// https://www.openstreetmap.org/copyright
// WGS84 local east/north rotated to bearing 72.5° (+X), then shifted (+6.5, -1.8)
// to the estimated middle of the high block's south face. Rounded to 0.1 model metres.
import { mappedWestBasin } from './mapped-context.ts'

export type SitePoint = readonly [x: number, z: number]

// OSM way 1263803715. This water body has no mapped name.
export const eastBasin: SitePoint[] = [
  [76.4,113.9], [78.1,114.5], [95.6,114.5], [97.1,115.6], [104.3,122.7],
  [106.7,123.5], [110.1,123.2], [112.6,122.6], [124.3,111.9], [127.3,110.4],
  [130,110.1], [134.8,111.5], [144,115.3], [150,117.3], [155.9,122],
  [160.5,123.5], [165,123.6], [168.7,121.5], [172.6,115.5], [174.6,111.2],
  [176.6,104.2], [177.1,92.4], [182.4,92.4], [181.9,82.6], [180.8,80.7],
  [176.9,78.9], [157.7,74.6], [154,74.8], [149,76.4], [144,79],
  [137,83.4], [134.5,84.4], [130.3,83.1], [123.6,81.5], [117,80.2],
  [107.8,76.2], [101,74.1], [93.4,74.1], [87.4,77.9], [85,81.3],
  [78,100.5], [75.1,109.2], [75.2,112.8],
]

// OSM way 1263691291; material and internal layout are provisional.
export const southPlaza: SitePoint[] = [
  [-26.3,62.2], [-26.5,102.4], [-26.7,126.1], [-26.8,136], [-27.1,195.2],
  [-3,195.5], [2.4,195.5], [7.9,195.5], [30.4,195.7], [30.8,136.9],
  [30.8,125.8], [31,101.8], [31.2,62.7], [2.9,62.4],
]

// M004 way 1263803713 supplies the mapped western shoreline. The way has no lake name.
export const westLake = mappedWestBasin

// R002 shows a long, interrupted channel. The crosswalk at z≈126 is mapped;
// the widths and end positions of the two provisional pools are visual estimates.
export const axisPools = [
  { minX: -4.8, maxX: 4.8, minZ: 68, maxZ: 120 },
  { minX: -2.6, maxX: 2.6, minZ: 132, maxZ: 155 },
]

// Collision uses the very same shoreline as the visible surface, including its concave inlets.
export function touchesWater(ring: SitePoint[], x: number, z: number, radius: number) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j]
    const [bx, bz] = ring[i]
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside
    const dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    if ((x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 <= radius * radius) return true
  }
  return inside
}

// The cheap bounds test keeps nonrectangular walls and shorelines off the walking hot path.
export function polygonBlocker(rings: SitePoint[][]) {
  const regions = rings.map(ring => {
    const xs = ring.map(p => p[0]), zs = ring.map(p => p[1])
    return {ring, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs)}
  })
  return (x: number, z: number, radius: number) => regions.some(region =>
    x >= region.minX - radius && x <= region.maxX + radius &&
    z >= region.minZ - radius && z <= region.maxZ + radius && touchesWater(region.ring, x, z, radius))
}
