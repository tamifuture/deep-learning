import { WALKER_RADIUS } from '../movement.ts'
import { CROSSING, DOOR_HEIGHT, DOOR_WIDTH, doors, floorY, FLOOR_TWO, FLOOR_THREE, inSample,
  insidePassage, STAIR, storeyAt, TOP } from './interior-layout.ts'

// Interior ceilings use the slab undersides and cutouts built by interior.ts.
// Test the doorway header across the width of the body, including the frame's depth.
export function campusCeiling(x:number,z:number,floor:number) {
  if(!inSample(x,z))return Infinity
  if(insidePassage(x,z)){
    const onBridge=storeyAt(floor)===3 && z>=CROSSING.far-.12 && z<=CROSSING.near+.12
    return onBridge?TOP-.20:FLOOR_THREE-.20
  }
  const absX=Math.abs(x)
  let capped=TOP-.20
  for(const [slab,shaft] of [[FLOOR_TWO,STAIR.firstX],[FLOOR_THREE,STAIR.secondX]]) {
    if(slab<=floor+.01)continue
    const inShaft=z>=STAIR.far && z<=STAIR.near && Math.abs(absX-shaft)<STAIR.halfWidth
    if(!inShaft){capped=slab-.199;break}
  }
  for(const door of doors){
    if(door.floor===storeyAt(floor) && Math.abs(x-door.x)<DOOR_WIDTH/2+WALKER_RADIUS &&
       Math.abs(z-door.z)<.12+WALKER_RADIUS)
      return Math.min(capped,floorY(door.floor)+DOOR_HEIGHT)
  }
  return capped
}
