// Type-only excerpt used by the original ServiceRobots module.
import type * as T from 'three'

export interface NeutralTarget {
  hitTest(from:T.Vector3,dir:T.Vector3,max:number):{id:string;distance:number}|undefined
  /** Apply one shot. Returns true only when this shot destroys the target. */
  hit(id:string,damage:number,point:T.Vector3):boolean
}
