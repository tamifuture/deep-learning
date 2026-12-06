import assert from 'node:assert/strict'
import {test} from 'node:test'
import {buildSite} from '../src/campus/site.ts'

test('the core keeps southern silhouettes until first approach, then loads the playable district exactly once',()=>{
  const site=buildSite(undefined,'high','core')
  assert.equal(site.hasSouthDetail(),false)
  assert.ok(site.group.getObjectByName('远处实验楼与东南庭院 · 建筑轮廓'))
  const before=site.solids.length
  assert.equal(site.ensureSouthDetail(125),false)
  assert.equal(site.ensureSouthDetail(252),true)
  assert.ok(site.group.getObjectByName('南校区实验楼 A 座 · 北化工与南生态'))
  assert.equal(site.group.getObjectByName('远处实验楼与东南庭院 · 建筑轮廓'),undefined)
  const after=site.solids.length
  assert.ok(after>before)
  assert.equal(site.ensureSouthDetail(640),false)
  assert.equal(site.solids.length,after)
})

test('the photographed plaza sculpture blocks its plinth and leaves the crosswalk passable',()=>{
  const site=buildSite(undefined,'ultra','core')
  assert.equal(site.isBuildingBlocked(0,122,.28),true)
  assert.equal(site.isBuildingBlocked(3.4,122,.28),false)
  assert.equal(site.isBuildingBlocked(0,126,.28),false)
  assert.ok(site.reflectionTarget.width>768)
})
