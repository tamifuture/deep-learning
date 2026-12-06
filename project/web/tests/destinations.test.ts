import { test } from 'node:test'
import assert from 'node:assert/strict'
import { destinations } from '../src/campus/destinations.ts'
import { buildBuilding } from '../src/campus/building.ts'
import { buildSite, SITE_BOUNDS } from '../src/campus/site.ts'
import { buildInterior } from '../src/campus/interior.ts'
import { moveWalker, WALKER_RADIUS } from '../src/movement.ts'

test('all fast-travel arrivals stand on their walked route and have room to continue facing the landmark',()=>{
  const building=buildBuilding(), site=buildSite(), interior=buildInterior()
  assert.equal(new Set(destinations.map(p=>p.id)).size,9)
  for(const point of destinations) {
    const {x,z,floor}=point
    const solids=[...building.solidsAt(floor),...site.solids,...interior.solidsAt(floor)]
    const groundHeight=(px:number,pz:number)=>interior.groundHeight(px,pz,floor)
      ?? (site.southernLabGroundHeight(px,pz,floor) || site.scienceKerbHeight(px,pz) ||
        site.rearCourtHeight(px,pz) || building.groundHeight(px,pz))
    const surface={bounds:SITE_BOUNDS,solids,isWaterBlocked:site.isWaterBlocked,
      isBuildingBlocked:site.isBuildingBlocked,groundHeight,maxDrop:.24}
    assert.ok(x>SITE_BOUNDS.minX+WALKER_RADIUS && x<SITE_BOUNDS.maxX-WALKER_RADIUS,point.id)
    assert.ok(z>SITE_BOUNDS.minZ+WALKER_RADIUS && z<SITE_BOUNDS.maxZ-WALKER_RADIUS,point.id)
    assert.equal(groundHeight(x,z),floor,point.id)
    assert.ok(!site.isWaterBlocked(x,z,WALKER_RADIUS) && !site.isBuildingBlocked(x,z,WALKER_RADIUS),point.id)
    for(const box of solids) {
      const dx=Math.max(box.minX-x,0,x-box.maxX), dz=Math.max(box.minZ-z,0,z-box.maxZ)
      assert.ok(Math.hypot(dx,dz)>WALKER_RADIUS,point.id+' starts inside a solid')
    }
    const [lookX,,lookZ]=point.lookAt
    const yaw=Math.atan2(x-lookX,z-lookZ)
    const next=moveWalker(point,1,0,yaw,1.2,surface)
    assert.ok(Math.hypot(next.x-x,next.z-z)>1.19,point.id+' needs a clear approach')
  }
})
