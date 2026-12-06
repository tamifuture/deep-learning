import { FLOOR_ONE } from './interior-layout.ts'

export interface Destination {
  id:string
  name:string
  x:number
  z:number
  // Floor used to resolve overlapping levels before sampling the actual walk surface.
  floor:number
  lookAt:[number,number,number]
}

// Rounded from the Phase 7 keyboard walks (interior, rear, street, library, labs and court).
// All arrivals are on established through-routes, clear of door swings and lamp bases.
export const destinations:readonly Destination[] = [
  {id:'plaza', name:'卓越楼南广场', x:0, z:52.4, floor:0, lookAt:[0,12,-5]},
  {id:'passage', name:'卓越楼风洞', x:0, z:-13, floor:FLOOR_ONE, lookAt:[0,2.7,-45]},
  {id:'rear', name:'卓越楼背侧', x:3.45, z:-67.77, floor:0, lookAt:[0,7,-22]},
  {id:'west-wing', name:'卓越楼西附教学区', x:-22, z:-5, floor:FLOOR_ONE, lookAt:[-46,2.55,-5]},
  {id:'gym', name:'体育馆西侧道路', x:206, z:13.74, floor:0, lookAt:[234,6.7,-15]},
  {id:'library', name:'图书馆东侧广场路', x:-45, z:118.6, floor:0, lookAt:[-109.8,6.2,119.3]},
  {id:'transport', name:'交通楼东街', x:-50, z:290, floor:0, lookAt:[-68.2,10,303]},
  {id:'lab', name:'实验楼 A 座西侧', x:20.8, z:514.2, floor:0, lookAt:[51.5,3.41,553.7]},
  {id:'southeast', name:'东南庭院', x:269.2, z:638.2, floor:0, lookAt:[389.4,3.6,639.1]},
]
