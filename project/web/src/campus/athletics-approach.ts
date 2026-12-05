import { mappedBuildings } from './mapped-context.ts'
import type { SitePoint } from './site-plan.ts'

// The court-side apron already reaches the northwestern corner of the gym.
// Use the same mapped wall as its southern boundary; the opposite edge
// overlaps the stadium foundation below the track and seats.
const gym = mappedBuildings.find(building => building.id === 1263691247)!
const plazaEdge: SitePoint[] = [[345.3,-53],[348.7,-64.5],[348.4,-94],
  [347.6,-115],[346.1,-129],[345.4,-140]]
const eastEdge: SitePoint[] = [plazaEdge.at(-1)!,[345.4,-151],[345.5,-211],
  [344.2,-225],[341.6,-238],[336.7,-250],[330.8,-260],[323.1,-269.3],[318.6,-275]]
export const stadiumForecourt: SitePoint[] = [
  [212.0,-61.8], ...gym.points.slice(3).reverse(), ...plazaEdge, [335.0,-140],
  [330.2,-123.0],[319.3,-106.7],[302.0,-96.3],[281.0,-90.0],
  [263.5,-91.3],[246.8,-100.0],[235.2,-113.8],[221.5,-112.8],[212.1,-111.5],
]

// On the image the plaza narrows to a shoulder outside the east terrace.
// Continue the paving around the bend rather than ending it across the lane.
export const stadiumEastWalk: SitePoint[] = [...eastEdge,[315.8,-274.2],[310.6,-267.7],
  [317.8,-260.8],[328,-253],[333,-240],[337,-224],[338,-211],[338,-151],[335,-140]]
const outerEdge = [...plazaEdge.slice(1,-1), ...eastEdge]
export const stadiumPavementEdge: SitePoint[] = [...outerEdge,
  ...outerEdge.map(([x,z]):SitePoint=>[x-.24,z]).reverse()]

// Pale apron west of the seats, continuous with the southwest access. The
// satellite image also shows a narrow hard surface around the northern bend.
// Model its outer edge as an estimate, with no assumed parking bays.
export const stadiumPerimeter: SitePoint[] = [
  [212.1,-110.8],[226.1,-110.8],[226.3,-256.7],[227.1,-269.5],
  [240.5,-269.1],[254.8,-277.0],[272.6,-281.4],[289.4,-281.5],
  [307.6,-277.3],[319,-270.7],[321.5,-277.3],[320,-290.5],
  [308.4,-295.2],[214.3,-295.2],[213.0,-265.7],
]

// © OpenStreetMap contributors, ODbL. The two polygons retain their
// georeferenced shapes from references/athletics/osm-control.geojson.
export const gymPlantingBeds: SitePoint[][] = [
  [[339.5,-64.4],[289.8,-64.5],[289.8,-60.9],[295,-59.1],[339.5,-59.2]],
  [[293.8,5.9],[339.3,6.2],[339.5,-59.2],[339.5,-64.4],[345.3,-64.4],
   [345.1,11.2],[293.8,11]],
]

// A37 and the aligned optical image show a band of pale transverse markings
// on the service lane at the stadium forecourt. Dimensions are illustrative.
export const stadiumCrossing = {x:207.65, z:-82.8, length:4.7, width:8.7}
