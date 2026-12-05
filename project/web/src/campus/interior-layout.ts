// Local model metres. The through-passage and third-floor link are confirmed by the
// user. The storey elevations, annex fit-outs, stairs and column grid are estimates.
export const FLOOR_ONE = 0.90
export const FLOOR_TWO = 4.60
export const FLOOR_THREE = 8.76
export const TOP = 12.46
export const DOOR_WIDTH = 1.46
export const DOOR_HEIGHT = 2.32
export const PASSAGE_HALF = 20
export const CROSSING = { near: -2, far: -7 }
export const STAIR = { firstX: 34, secondX: 38, near: -8, far: -14.6, halfWidth: 1.55, count: 22, tread: .3 }
export const doors = [
  {id: 'lecture', label: 'XF · 讲授教室', floor: 1, x: -55, z: 20},
  {id: 'seminar', label: 'DF · 研讨教室', floor: 1, x: 55, z: 20},
  {id: 'xfWC', label: 'XF · 卫生间', floor: 1, x: -65, z: 20},
  {id: 'dfWC', label: 'DF · 卫生间', floor: 1, x: 65, z: 20},
  {id: 'studio', label: 'XF · 多媒体教室', floor: 2, x: -55, z: 20},
] as const
export type DoorId = (typeof doors)[number]['id']
export type Storey = 1 | 2 | 3
export const storeys = [1,2,3] as const
export const floorY = (f: Storey) => [FLOOR_ONE,FLOOR_TWO,FLOOR_THREE][f-1]
export const storeyAt = (feet: number): Storey => feet < (FLOOR_ONE+FLOOR_TWO)/2 ? 1
  : feet < (FLOOR_TWO+FLOOR_THREE)/2 ? 2 : 3
export const insidePassage = (x:number,z:number) => Math.abs(x)<PASSAGE_HALF && z>=-26 && z<=0
export const occupiedWingSections=[
  [20,53.1,-18,-1.8],[44.1,53.1,-2,16.8],[40.4,82.8,16,31.6],
] as const
export function inSample(x:number,z:number) {
  const a=Math.abs(x)
  return insidePassage(x,z) || occupiedWingSections.some(([minX,maxX,minZ,maxZ])=>
    a>=minX&&a<=maxX&&z>=minZ&&z<=maxZ)
}
export function groundHeight(x: number, z: number, previousFeet = FLOOR_ONE) {
  if (!inSample(x,z)) return undefined
  const floor=storeyAt(previousFeet)
  if(insidePassage(x,z)) {
    // The shell owns the raised wind passage and its rear grade transition.
    return floor===3 && z>=CROSSING.far-.12 && z<=CROSSING.near+.12 ? FLOOR_THREE : undefined
  }
  const {near,far,firstX,secondX,count,halfWidth,tread}=STAIR
  if(z>=far && z<near) {
    let low=0, high=0, travel=0
    const a=Math.abs(x)
    if (Math.abs(a-firstX)<halfWidth && previousFeet<=FLOOR_TWO+.24) {
      low=FLOOR_ONE; high=FLOOR_TWO; travel=near-z
    } else if (Math.abs(a-secondX)<halfWidth && previousFeet>=FLOOR_TWO-.24) {
      low=FLOOR_TWO; high=FLOOR_THREE; travel=z-far
    }
    if(high) return low + Math.min(count,1+Math.floor(travel/tread))*(high-low)/count
  }
  return floorY(floor)
}
export type Room = DoorId | 'outside' | 'tunnel' | 'bridge' | 'xfCorridor' | 'dfCorridor' | 'xfStairs' | 'dfStairs'
export function roomAt(x:number,feet:number,z:number):Room {
  if (!inSample(x,z)) return 'outside'
  const floor=storeyAt(feet), a=Math.abs(x)
  if(insidePassage(x,z)) return floor===3 && z>=CROSSING.far-.12 && z<=CROSSING.near+.12 ? 'bridge' : 'tunnel'
  if(a>=32 && a<41 && z< -7) return x<0?'xfStairs':'dfStairs'
  if(z>20.10 && a>=41.5 && a<59.6) {
    if(floor===1) return x<0?'lecture':'seminar'
    if(floor===2 && x<0) return 'studio'
  }
  if(floor===1 && z>20.1 && z<28.9 && a>60.45 && a<74.2) return x<0?'xfWC':'dfWC'
  return x<0?'xfCorridor':'dfCorridor'
}
