import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { Battle, type NeutralTarget } from '../src/forge/battle.ts'
import { campusBallistics } from '../src/campus/ballistics.ts'
import { ServiceRobots } from '../src/campus/service-robots.ts'
import { FLOOR_ONE, FLOOR_TWO } from '../src/campus/interior-layout.ts'
import type { WalkSurface } from '../src/movement.ts'

function neutralAt(distance:number) {
  let hp=200
  const target:NeutralTarget={
    get hp(){return hp},
    hitTest:(_o,_d,max)=>distance<=max?{id:'mock-neutral',distance}:undefined,
    hit:(_id,damage)=>{hp=Math.max(0,hp-damage);return hp===0},
  }
  return target
}

function run(neutrals:NeutralTarget[]=[]) {
  let room='hall',closed=false
  const scene=new T.Scene(),eye=new T.PerspectiveCamera()
  eye.position.set(0,2.55,4);eye.lookAt(0,2.55,-5)
  const battle=new Battle(scene,{
    normal:new T.Vector3(0,0,1),cast:(o,d,len)=>{
      const t=(2-o.z)/d.z
      return closed&&t>=0?Math.min(len,t):len
    },protectedDistance:(_o,_d,len)=>len,blocked:()=>false,
  },[{room:'lecture',kind:'skimmer',x:0,z:0,floor:FLOOR_ONE}],neutrals)
  function step(n:number,trigger=false,track=false){
    for(let i=0;i<n;i++){
      const u=battle.snapshot().units[0]
      if(track)eye.lookAt(u.x,u.y,u.z)
      eye.updateMatrixWorld();battle.update(1/60,eye,{trigger,ads:false,room,floor:FLOOR_ONE})
    }
    return battle.snapshot()
  }
  return {battle,scene,eye,step,close:()=>{closed=true},open:()=>{closed=false},enter:()=>{room='lecture'},leave:()=>{room='hall'}}
}

test('one equipped rifle can fire and reload before seeing any machine',()=>{
  const t=run();t.eye.lookAt(0,10,0)
  const s=t.step(30,true)
  assert.ok(s.shots>=4);assert.equal(s.mag,30-s.shots);assert.equal(s.reserve,'unlimited')
  t.battle.reload();assert.ok(t.step(15,true).reload>0)
  assert.equal(t.step(90).mag,30);assert.equal(t.battle.status().reserve,'unlimited')
  assert.equal(t.battle.status().capacity,30)
  assert.equal((t.battle as any).switchWeapon,undefined,'no second equipment state or switching API remains')
})

test('a half magazine reloads, a full magazine ignores R, and reload locks fire',()=>{
  const t=run();t.eye.lookAt(0,10,0)
  const fired=t.step(8,true)
  assert.ok(fired.mag<30&&fired.mag>0)
  t.battle.reload()
  const loading=t.step(2)
  assert.ok(loading.reload>0)
  const held=t.step(40,true)
  assert.equal(held.mag,fired.mag,'trigger must not fire while loading')
  assert.ok(held.reload>0)
  t.battle.reload()
  const completed=t.step(40)
  assert.equal(completed.mag,30)
  t.battle.reload()
  const full=t.step(4)
  assert.equal(full.reload,0,'a full magazine must ignore R')
  assert.equal(full.mag,30);assert.equal(full.shots,completed.shots)
})

test('four consecutive empty magazines all refill from the unlimited reserve',()=>{
  const t=run();t.eye.lookAt(0,10,0)
  let total=0
  for(let cycle=0;cycle<4;cycle++){
    const before=t.battle.status()
    const empty=t.step(240,true)
    assert.equal(empty.mag,0)
    assert.equal(empty.shots-before.shots,30)
    const idle=t.step(120,true)
    assert.equal(idle.shots,empty.shots,'an empty magazine must stop firing')
    t.battle.reload()
    assert.ok(t.step(1).reload>0)
    const full=t.step(90)
    assert.equal(full.mag,30)
    assert.equal(full.reserve,'unlimited')
    total=full.shots
  }
  assert.equal(total,120)
})

test('one trigger step spends one round and deals exactly one primary-slot hit',()=>{
  const t=run();t.enter();t.step(2,false,true)
  const before=t.battle.status(),after=t.step(1,true,true)
  assert.equal(after.shots,before.shots+1)
  assert.equal(after.mag,before.mag-1)
  assert.equal(after.hits,before.hits+1)
  assert.equal(after.units[0].hp,54-18)
  assert.equal(after.reserve,before.reserve)
})

test('one shot resolves only the nearest visible target, and walls still occlude',()=>{
  const near=neutralAt(1.5)
  const t=run([near]);t.enter()
  const before=t.battle.status()
  const shot=t.step(1,true,true)
  assert.equal(near.hp,182,'the nearest neutral surface takes one hit')
  assert.equal(shot.neutralHits,before.neutralHits+1)
  assert.equal(shot.hits,before.hits,'the resident machine behind the target is untouched')
  assert.equal(shot.units[0].hp,54)

  const hidden=neutralAt(3)
  const walled=run([hidden]);walled.close();walled.enter()
  const blocked=walled.step(90,true,true)
  assert.equal(hidden.hp,200,'a wall hides the neutral target')
  assert.equal(blocked.neutralHits,0)
  assert.equal(blocked.units[0].hp,54)
})

test('a cart wreck waits five seconds of active time, ignores extra hits and revives nearby at full health',()=>{
  const scene=new T.Scene()
  const surface:WalkSurface={bounds:{minX:-80,maxX:80,minZ:-80,maxZ:80},solids:[],groundHeight:()=>0}
  const carts=new ServiceRobots(scene,surface)
  const player=new T.Vector3(100,1,100)
  const start=carts.snapshot()
  assert.equal(start.length,3)
  assert.ok(start.every(cart=>cart.hp===54))
  const victim=start[0]
  for(let i=0;i<2;i++)assert.equal(carts.hit(victim.id,18),false)
  assert.equal(carts.hit(victim.id,18),true)
  const dead=carts.snapshot().find(cart=>cart.id===victim.id)!
  assert.equal(dead.hp,0);assert.equal(dead.state,'disabled');assert.ok(dead.revive>4.99)
  const wreckX=dead.x,wreckZ=dead.z

  carts.update(4.2,player,0)
  const waiting=carts.snapshot().find(cart=>cart.id===victim.id)!
  assert.equal(waiting.down,true)
  assert.ok(waiting.revive>.7&&waiting.revive<.9)
  carts.hit(victim.id,18)
  const afterHit=carts.snapshot().find(cart=>cart.id===victim.id)!
  assert.equal(afterHit.revive,waiting.revive,'hitting the wreck cannot reset the timer')
  assert.equal(carts.snapshot().length,3,'extra hits cannot duplicate a cart')
  carts.update(0,player,0)
  assert.equal(carts.clockNow(),dead.downAt+4.2,'pausing must not advance the wreck clock')

  carts.update(.9,player,0)
  const revived=carts.snapshot().find(cart=>cart.id===victim.id)!
  assert.equal(revived.down,false);assert.equal(revived.hp,54);assert.equal(revived.state,'patrol')
  assert.ok(Math.hypot(revived.x-wreckX,revived.z-wreckZ)<=3.6,'the same cart revives near its wreck')
  assert.ok(revived.revivedAt-dead.downAt>=4.99&&revived.revivedAt-dead.downAt<5.4)
  assert.deepEqual(carts.snapshot().map(cart=>cart.id),start.map(cart=>cart.id))
})

test('resident machines attack naturally and clearing a room preserves the world and loadout',()=>{
  const t=run();const uid=t.battle.group.children[3].uuid
  assert.equal(t.step(90).enemyShots,0)
  t.enter();const first=t.step(120)
  assert.ok(first.enemyShots>0);assert.ok(first.hp<100)
  const cleared=t.step(21,true,true)
  assert.equal(cleared.kills,1);assert.equal(cleared.units[0].alive,false)
  t.leave();const after=t.step(36)
  assert.equal(after.hp,cleared.hp);assert.equal(after.mag,cleared.mag)
  assert.equal(t.battle.group.parent,t.scene);assert.equal(t.battle.group.children[3].uuid,uid)
})

test('ray geometry follows live door cells, short furniture and floor elevations',()=>{
  const cell={minX:-.5,maxX:.5,minZ:2,maxZ:2.08},desk={minX:-.5,maxX:.5,minZ:1,maxZ:1.5}
  const cast=campusBallistics([[cell,desk],[],[]],new Set([desk]),(_x,_z,y)=>y,(_x,_z,y)=>y===FLOOR_ONE?FLOOR_TWO-.19:Infinity)
  const north=new T.Vector3(0,0,1)
  assert.equal(cast.cast(new T.Vector3(0,2.55,0),north,5),2)
  cell.minX=4;cell.maxX=5
  assert.equal(cast.cast(new T.Vector3(0,2.55,0),north,5),5)
  assert.equal(cast.cast(new T.Vector3(0,1.55,0),north,5),1)
  assert.equal(cast.cast(new T.Vector3(0,FLOOR_TWO+.5,0),new T.Vector3(0,-1,0),5),.5)
})
