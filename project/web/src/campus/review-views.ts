// Fixed positions in project metres, eye height above the finished floor.
// These cameras only activate when both QA URL parameters are present.
type Pose = { position: [number, number, number]; target: [number, number, number]; fov: number }
export const reviewViews = {
  treeSun: {position:[33.29,1.65,18.17],target:[24,3.235,38.05],fov:61},
  treeSunMove: {position:[34.49,1.65,18.17],target:[25.2,3.235,38.05],fov:61},
  shaftTunnel: {position:[-3.9,2.55,-18],target:[-9,3.2,8],fov:62},
  shaftTunnelMove: {position:[-2.7,2.55,-18],target:[-7.8,3.2,8],fov:62},
  shaftCourt: {position:[34,1.7,71],target:[-17,6,32],fov:60},
  shaftCourtMove: {position:[35.2,1.7,71],target:[-15.8,6,32],fov:60},
  treeCanopy: {position:[-20.8,1.70,33.0],target:[-24,2.8,38.05],fov:49},
  treeCanopyMove: {position:[-19.6,1.70,33.0],target:[-22.8,2.8,38.05],fov:49},
  masonry05: {position:[-72.48,1.65,32.08],target:[-72.62,1.65,31.60],fov:60},
  masonry2: {position:[-72.06,1.65,33.52],target:[-72.62,1.65,31.60],fov:60},
  masonry5: {position:[-71.22,1.65,36.40],target:[-72.62,1.65,31.60],fov:60},
  masonry15: {position:[-68.42,1.65,46.00],target:[-72.62,1.65,31.60],fov:60},
  southToNorth: {position:[0,1.65,23],target:[0,2.2,-20],fov:68},
  flagCourt: {position:[7.1,1.75,143.7],target:[-2.7,14.8,-7],fov:47},
  redMasonry: {position:[-75.8,1.69,34.05],target:[-73.3,2.65,31.35],fov:57},
  forecourtOblique: {position:[-36.8,1.65,60.4],target:[-2.3,10.3,2.4],fov:57},
  rainLamp: {position:[27.8,1.65,52.1],target:[15.5,.42,46.9],fov:53},
  // Level 16:9 plate for the south annex glass, looking away from the windows.
  plazaPaneSource: {position:[-57,3,32.1],target:[-57,3,102.1],fov:87},
  // The two elevated inspection cameras resolve the front badge and its mounting.
  // crestWalk is the complementary view from pedestrian eye height.
  crestDetail: {position:[0,43.1,11.5], target:[0,42.95,.85], fov:41},
  crestOblique: {position:[11,38,15], target:[0,42.95,.85], fov:34},
  crestWalk: {position:[4,1.65,55], target:[0,42.95,.85], fov:46},
  entranceTreads: {position:[3.4,1.65,12.6], target:[1,1.65,2.2], fov:60},
  plazaWalk: {position:[9,1.65,110], target:[-2,16,-8], fov:64},
  // The south court, occupied west wing, crossroad lamp and near planting bed.
  southEntrance: {position:[8.2,1.65,45], target:[-1.2,11.6,-2.8], fov:66},
  southWindow: {position:[-47.6,1.65,36.4], target:[-51.5,3.05,31.6], fov:65},
  southWetRoad: {position:[38.1,1.65,49.5], target:[23.1,1.35,48.0], fov:65},
  southPlanter: {position:[-19.1,1.65,44.7], target:[-24.35,1.49,37.8], fov:65},
  upperStudio: {position:[-43.55,6.25,21.25], target:[-56.6,6.07,25.63], fov:69},
  courtWalk: {position:[269.2,1.65,638.2], target:[389.4,3.6,639.1], fov:68},
  courtSouth: {position:[337.5,1.65,678], target:[337.5,8.2,700], fov:68},
  front: {position:[12,2.25,154], target:[-2,21,-6], fov:45},
  passage: {position:[-3,2.55,-2.6], target:[1,3.9,-24], fov:69},
  rear: {position:[-75,4.5,-111], target:[4,23,-18], fov:52},
  classroom: {position:[-43.55,2.55,21.25], target:[-56.6,2.34,25.63], fov:69},
  corridor: {position:[-68.45,2.55,17.02], target:[-46.1,2.49,18.95], fov:65},
  stairs: {position:[-32.9,2.55,-5.65], target:[-35.25,3.73,-13.3], fov:65},
  washroom: {position:[-66.35,2.55,21.55], target:[-65.35,2.04,27.88], fov:77},
  bridge: {position:[-16.5,10.41,-5.94], target:[14.2,10.52,-3.95], fov:66},
  campusPlan: {position:[120,322,230], target:[16,0,74], fov:65},
  libraryApproach: {position:[-55,1.65,118.4], target:[-150,8,117], fov:68},
  // Walking-height reconstructions for V003 C114–132, in M004 coordinates.
  libraryCrossroad: {position:[-179.8,1.65,12], target:[-177,9,76], fov:57},
  libraryStreet: {position:[-156,1.65,52.4], target:[-156,9.2,86], fov:65},
  libraryPlazaEntry: {position:[-45,1.65,118.6], target:[-109.8,6.2,119.3], fov:58},
  transportApproach: {position:[-48.5,1.65,224], target:[-68,7,257], fov:65},
  transportLink: {position:[-50,1.65,290], target:[-68.2,10,303], fov:68},
  // Hand matched to V003; the video contains no camera track or lens metadata.
  labC144: {position:[20.8,1.65,514.2], target:[51.5,3.41,553.7], fov:50},
  labC147: {position:[17.7,1.65,589.5], target:[66.36,2.25,600.98], fov:47.8},
  labC153: {position:[286,1.65,605.15], target:[338,4.15,651.2], fov:57},
  labGutter: {position:[287.6,1.65,606.30], target:[307.4,2,605.9], fov:65},
  labAsphalt: {position:[287.6,1.65,602.4], target:[307.4,2,602], fov:65},
  labPlan: {position:[212,315,788], target:[128,0,470], fov:59},
  sportsApproach: {position:[132,1.65,26], target:[242,6,-26], fov:64},
  sportsHallRoof: {position:[177,47,37], target:[278,7,-27], fov:49},
  sportsHallEntry: {position:[203,1.65,-37], target:[230,4,-25], fov:58},
  sportsHallName: {position:[257,1.65,31], target:[260,5.2,5], fov:59},
  athleticsPlan: {position:[406,187,-108], target:[248,0,-118], fov:49},
  athleticsLong: {position:[249,79,13], target:[268,0,-141], fov:43},
  athleticsApproach: {position:[220,1.65,-73], target:[224,2.35,-104], fov:64},
  athleticsStand: {position:[237,1.65,-155], target:[220,4.6,-178], fov:68},
  streetGym: {position:[206,1.68,14], target:[234,6.7,-15], fov:65},
  lampGutter: {position:[211.78,1.65,-29.5], target:[212.35,2.3,-45], fov:65},
  // One 16:9 offline plate, shot perpendicular to the gym's west glazing.
  gymReflectionSource: {position:[228,5,-42], target:[198,5,-42], fov:95},
  gymWestWindows: {position:[212.8,1.65,-34.2], target:[230.2,5.2,-45.3], fov:62},
  gymGutterAcross: {position:[207.3,1.65,-40.4], target:[214.1,.28,-40.0], fov:52},
  lampGutterSide: {position:[207.5,1.65,-29.5], target:[212.35,2.3,-45], fov:65},
  lampWestWall: {position:[208.2,1.65,-145], target:[216.35,1.7,-149], fov:65},
  lampWestPlanting: {position:[207.2,1.65,-158], target:[197.2,1.9,-168], fov:65},
  lampLibraryTree: {position:[-147.8,1.65,69.9], target:[-143.2,1.35,74.1], fov:65},
  streetCrossing: {position:[209.1,1.65,-72.7], target:[213,2.1,-113], fov:65},
  streetStand: {position:[207.9,1.65,-169], target:[211,2.35,-205], fov:64},
  streetNorth: {position:[209.1,1.65,-241], target:[209.4,2.25,-288], fov:64},
  dormC048: {position:[195.4,1.65,-274.8],target:[134,3.1,-287.0],fov:57},
  dormLane: {position:[158.6,1.65,-275.55],target:[110,3.2,-274.9],fov:61},
  dormJunction: {position:[117.1,1.65,-277.1],target:[119.6,5.6,-320],fov:64},
  // Approximate ground-level views derived from V003. Camera poses are model estimates.
  diningSightline: {position:[8,1.65,-195], target:[-22,11,-39], fov:58},
  diningNorthCorner: {position:[-5,1.65,-203], target:[-26,6.5,-154], fov:68},
  rearPassageMouth: {position:[4,1.65,-63], target:[-3,16,-19], fov:68},
  courtyardFork: {position:[3.2,1.65,-118], target:[3.6,2.4,-161], fov:67},
} satisfies Record<string, Pose>

export const windowReview: Pose = {
  position:[-49.275,2.55,29.04], target:[-48.1,2.48,39.8], fov:65,
}

export const reviewPose = (id: string | null): Pose | undefined =>
  id==='window' ? windowReview : id && Object.hasOwn(reviewViews, id) ? reviewViews[id as keyof typeof reviewViews] : undefined
