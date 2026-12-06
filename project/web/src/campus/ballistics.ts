import { Box3, Ray, Vector3 } from 'three'
import type { Footprint } from '../movement.ts'
import { FLOOR_ONE, FLOOR_TWO, FLOOR_THREE, TOP } from './interior-layout.ts'

export function campusBallistics(
  floors: readonly (readonly Footprint[])[], furniture: ReadonlySet<Footprint>,
  ground: (x:number,z:number,floor:number)=>number, ceiling: (x:number,z:number,floor:number)=>number,
) {
  const box=new Box3(), ray=new Ray(), hit=new Vector3()
  const normal=new Vector3()
  const elevations=[FLOOR_ONE,FLOOR_TWO,FLOOR_THREE]
  const tops=[FLOOR_TWO,FLOOR_THREE,TOP]
  function cast(from:Vector3,dir:Vector3,limit:number) {
    let distance=limit
    normal.copy(dir).negate()
    ray.set(from,dir)
    const x1=from.x+dir.x*limit,z1=from.z+dir.z*limit
    const minX=Math.min(from.x,x1),maxX=Math.max(from.x,x1)
    const minZ=Math.min(from.z,z1),maxZ=Math.max(from.z,z1)
    const endY=from.y+dir.y*limit
    const lo=Math.min(from.y,endY),hi=Math.max(from.y,endY)
    for(let i=0;i<floors.length;i++) {
      const floor=elevations[i],top=tops[i],base=i===0?-.05:floor
      if(lo>top||hi<base)continue
      for(const solid of floors[i]) {
        if(solid.minX>maxX||solid.maxX<minX||solid.minZ>maxZ||solid.maxZ<minZ)continue
        const low=furniture.has(solid)?floor:base, high=furniture.has(solid)?floor+.98:top
        if(lo>high||hi<low)continue
        box.min.set(solid.minX,low,solid.minZ);box.max.set(solid.maxX,high,solid.maxZ)
        if(!ray.intersectBox(box,hit))continue
        const d=box.containsPoint(from)?0:from.distanceTo(hit)
        if(d>=distance)continue
        distance=d
        normal.set(0,0,0)
        if(Math.abs(hit.x-box.min.x)<.0001)normal.x=-1
        else if(Math.abs(hit.x-box.max.x)<.0001)normal.x=1
        else if(Math.abs(hit.y-low)<.0001)normal.y=-1
        else if(Math.abs(hit.y-high)<.0001)normal.y=1
        else normal.z=Math.abs(hit.z-box.min.z)<.0001?-1:1
      }
      if(Math.abs(dir.y)>.001) {
        // Check support at the exact ray/level intersection, not at the shooter's feet.
        const shell=dir.y<0?floor:top-.19
        const d=(shell-from.y)/dir.y
        if(d>0&&d<distance) {
          hit.copy(from).addScaledVector(dir,d)
          const actual=dir.y<0?ground(hit.x,hit.z,floor):ceiling(hit.x,hit.z,floor)
          if(Math.abs(shell-actual)<.44) {distance=d;normal.set(0,dir.y<0?1:-1,0)}
        }
      }
    }
    if(dir.y<-.001) {
      const d=-from.y/dir.y
      if(d>0&&d<distance) {distance=d;normal.set(0,1,0)}
    }
    return distance
  }
  return {cast,normal}
}
