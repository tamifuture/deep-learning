import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFile, execFileSync, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile, unlink } from 'node:fs/promises'
import { tmpdir, cpus } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { useVirtualPointer } from './virtual-pointer.mjs'

const [source, selection='route']=process.argv.slice(2)
assert.ok(source&&['views','dry','route','perf','gameplay'].includes(selection))
const out=process.env.SEAMLESS_EVIDENCE
  ? resolve(process.env.SEAMLESS_EVIDENCE)
  : await mkdtemp(join(tmpdir(),'rainline-evidence-'))
const copyDir=await mkdtemp(join(tmpdir(),'imu-rainline-'))
await mkdir(out,{recursive:true})
console.log('复验输出目录',out)
const reviewViews=[
  {file:'01-corridor.png', eye:[-68.45,2.55,17.02], aim:[-46.1,2.49,18.95], fov:65, room:'xfCorridor'},
  {file:'02-classroom.png', eye:[-43.55,2.55,21.25], aim:[-56.6,2.34,25.63], fov:69, room:'lecture'},
  {file:'03-desk.png', eye:[-47.1,2.55,23.5], aim:[-47.18,1.58,25.41], fov:59, room:'lecture'},
  {file:'04-window-light.png', eye:[-51.2,2.55,22], aim:[-53.6,1.82,30.6], fov:66, room:'lecture'},
  {file:'05-door.png', eye:[-53.5,2.55,17.8], aim:[-55.08,2.18,20.18], fov:63, room:'xfCorridor'},
  {file:'06-front.png', eye:[-42.9,2.55,27.6], aim:[-59.1,2.65,25.1], fov:64, room:'lecture'},
  {file:'07-exterior.png', eye:[-36.8,1.65,60.4], aim:[-2.3,10.3,2.4], fov:57, room:'outside'}
]
const hash=buffer=>createHash('sha256').update(buffer).digest('hex')
const size=selection==='route'||selection==='dry'||selection==='gameplay'?{width:1280,height:720}:{width:1920,height:1080}
const report={selection,checkedAt:new Date().toISOString(),viewport:size,cpu:cpus()[0].model,mode:'Headless Edge GPU rendering with isolated virtual pointer and CDP keyboard input',errors:[],documents:[],external:[],photos:[],checkpoints:{}}
let browser,page,server,ended,origin,marker
const state=()=>page.evaluate(()=>window.__campus.snapshot())
const frames=(n=3)=>page.evaluate(async n=>{while(n--)await new Promise(requestAnimationFrame)},n)
const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b))
const dist=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)
async function photo(file){
  const buffer=await page.screenshot({path:join(out,file),timeout:45000})
  report.photos.push({file,sha256:hash(buffer),camera:await state()})
}
async function loaded(review=false){
  await page.goto(origin+'/?verify=1&quality=ultra'+(review?'&review=classroom&capture=1':''),{waitUntil:'domcontentloaded',timeout:120000})
  await page.locator('#walk:enabled').waitFor({state:'attached',timeout:150000})
  await frames()
}
async function enter(){
  await page.locator('#walk').click()
  await page.waitForFunction(()=>window.__campus.snapshot().locked&&!window.__campus.snapshot().paused)
  await page.mouse.move(size.width/2,size.height/2)
}
async function face(yaw,pitch=0){
  for(let i=0;i<4;i++){
    const s=await state(),dx=angle(yaw,s.yaw),dy=pitch-s.pitch
    if(Math.abs(dx)<.004&&Math.abs(dy)<.006)return
    await page.evaluate(([movementX,movementY])=>document.dispatchEvent(new MouseEvent('mousemove',{movementX,movementY})),
      [Math.round(-dx/(s.fps.ads?.001564:.0023)),Math.round(-dy/(s.fps.ads?.001564:.0023))])
    await frames(4)
  }
}
async function aim(target){
  const {position:p}=await state()
  await face(Math.atan2(p.x-target.x,p.z-target.z),Math.atan2(target.y-p.y,dist(target,p)))
}
async function leg(x,z,sprint=false){
  for(let attempt=0;attempt<4;attempt++){
    const p=(await state()).position,t={x,z},d=dist(t,p)
    if(d<.34)return
    await face(Math.atan2(p.x-x,p.z-z),-.015)
    if(sprint&&d>5)await page.keyboard.down('Shift')
    await page.keyboard.down('w')
    try{
      await page.evaluate(({p,t,d,finish})=>new Promise((yes,no)=>{
        let best=0,advanced=performance.now(),started=advanced
        function frame(now){
          const s=window.__campus.snapshot(),q=s.position
          const forward=((q.x-p.x)*(t.x-p.x)+(q.z-p.z)*(t.z-p.z))/d
          if(forward>=d-finish)return yes()
          if(forward>best+.015){best=forward;advanced=now}
          if(s.paused||now-advanced>2600||now-started>5000+1500*d)return no(Error(JSON.stringify({target:t,position:q,room:s.interior.room,best})))
          requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }),{p,t,d,finish:sprint&&d>5?.42:.20})
    }finally{await page.keyboard.up('w');await page.keyboard.up('Shift')}
    await sleep(215)
  }
  assert.ok(dist((await state()).position,{x,z})<.38,`missed ${x},${z}`)
}
async function click(button='left'){await page.mouse.down({button});await frames();await page.mouse.up({button})}
async function checkpoint(key){const s=await state();report.checkpoints[key]=s;console.log(key,JSON.stringify(s.position),s.interior.room,s.fps.hp,s.fps.mag,s.fps.kills);return s}
async function reload(){await page.keyboard.press('r');await page.waitForFunction(()=>window.__campus.snapshot().fps.reload>0);await page.waitForFunction(()=>window.__campus.snapshot().fps.reload===0)}
async function walkthrough(){
  const entry=await checkpoint('armed-from-start')
  assert.equal(entry.mode,'walk');assert.equal(entry.fps.equipped,true);assert.equal(entry.fps.hp,100);assert.equal(entry.fps.enemyShots,0)
  if(selection==='dry'){
    await face(0,.07);await frames(18)
    await photo('south-plaza-hip.png')
  }
  const cart=entry.fps.civilians[0]
  await aim(cart);await sleep(180);await click()
  const cartShot=await checkpoint('cart-damaged')
  const hitCart=cartShot.fps.civilians.find(c=>c.id===cart.id)
  const cartHits=cartShot.fps.neutralHits-entry.fps.neutralHits
  assert.ok(cartHits>=1&&cartHits<=2)
  assert.equal(cartShot.fps.hits,0)
  assert.equal(cartShot.fps.mag,entry.fps.mag-cartHits)
  assert.equal(hitCart.hp,Math.max(0,hitCart.maxHp-18*cartHits))
  assert.ok(hitCart.hp>0&&hitCart.hp<hitCart.maxHp,'the cart takes real damage')
  await sleep(1400)
  const patrolCart=(await state()).fps.civilians.find(c=>c.id===cart.id)
  assert.ok(dist(patrolCart,cart)>.25,'service cart patrols after the shot')
  await face(0,.07)
  if(selection==='route')await photo('08-armed-forecourt.png')

  // Clear the four new west corridor units from the open passage, then walk the old route.
  await leg(-18.8,-5,true)
  const outsideWest=await checkpoint('west-clear-vantage')
  assert.equal(outsideWest.interior.room,'tunnel')
  await clearRoom('xfCorridor')
  const clearedWest=await checkpoint('west-corridor-cleared')
  assert.equal(clearedWest.fps.kills,4)
  assert.equal(clearedWest.fps.hp,100)
  for(const [x,z] of [[-48.6,-5],[-48.6,18],[-55,18.5]])await leg(x,z,true)
  await face(Math.PI,-.03)
  const hall=await checkpoint('approach-in-original-corridor')
  assert.equal(hall.interior.room,'xfCorridor')
  assert.equal(hall.fps.enemyShots,0)
  assert.ok(hall.fps.units.filter(u=>u.room==='xfCorridor').every(u=>!u.alive))
  assert.match(hall.interaction??'',/门|教室/)
  if(selection==='dry'){
    await page.keyboard.down('w');await sleep(650);await page.keyboard.up('w');await frames(8)
    const near=await checkpoint('near-wall-viewmodel-retracts')
    assert.ok(near.fps.viewmodel.retract>.05,'the view model must retract against the closed door')
    await leg(-55,18.5)
    await face(Math.PI,-.03)
  }
  await page.keyboard.press('e');await sleep(720)
  const door=await checkpoint('e-only-opened-door')
  assert.equal(door.interior.room,'xfCorridor');assert.equal(door.fps.enemyShots,0);assert.deepEqual(door.fps.units.map(u=>[u.id,u.hp]),hall.fps.units.map(u=>[u.id,u.hp]))
  await leg(-55,21.35)
  const room=await checkpoint('entered-classroom-on-foot');assert.equal(room.interior.room,'lecture')
  assert.equal(room.fps.mag,door.fps.mag)
  await page.waitForFunction(()=>window.__campus.snapshot().fps.enemyShots>0,{},{timeout:6500})
  await page.waitForFunction(()=>window.__campus.snapshot().fps.hp<100,{},{timeout:7000})
  const attacked=await checkpoint('mechanical-units-fired-first')
  assert.ok(attacked.fps.hp>0)
  await page.mouse.down({button:'right'});await frames(25);assert.equal((await state()).fps.ads,true)
  const aimed=await state();assert.ok(aimed.fps.viewmodel.focus>.95)
  assert.ok(Math.abs(aimed.fps.viewmodel.aimCentre[0])<.02&&Math.abs(aimed.fps.viewmodel.aimCentre[1])<.02,'optic centre must align with the screen centre')
  if(selection==='route')await photo('09-aimed-classroom.png')
  if(selection==='dry')await photo('indoor-ads.png')
  await page.mouse.up({button:'right'})
  await clearRoom('lecture')
  const cleared=await checkpoint('local-units-disabled')
  assert.equal(cleared.fps.kills,6,'four west corridor units plus the two classroom units')
  if(selection==='route')await photo('10-disabled-classroom.png')
  assert.ok(cleared.fps.units.filter(u=>u.room==='lecture').every(u=>!u.alive))
  assert.ok(cleared.fps.units.filter(u=>u.room==='xfCorridor').every(u=>!u.alive))
  assert.ok(cleared.fps.units.filter(u=>u.room!=='lecture'&&u.room!=='xfCorridor').every(u=>u.alive),'other rooms are independent units, not waves')
  await leg(-55,18.45)
  await leg(-52,18.30)
  const returned=await checkpoint('walking-again-after-combat')
  assert.equal(returned.interior.room,'xfCorridor');assert.equal(returned.fps.mag,cleared.fps.mag)
  assert.equal(returned.fps.hp,Math.max(0,cleared.fps.hp-12*(returned.fps.hurtSerial-cleared.fps.hurtSerial)))
  assert.equal(returned.fps.enemyShots,cleared.fps.enemyShots);assert.equal(returned.fps.reserve,cleared.fps.reserve)
  for(const s of Object.values(report.checkpoints)){
    assert.equal(s.sceneId,entry.sceneId);assert.equal(s.cameraId,entry.cameraId);assert.equal(s.environmentId,entry.environmentId)
    assert.ok(!s.paused&&s.locked&&s.fps.equipped)
  }
  const beforeNumberKeys=await state()
  for(const key of ['2','1']){
    await page.keyboard.press(key);await frames(8)
    const after=await state()
    assert.equal(after.fps.mag,beforeNumberKeys.fps.mag)
    assert.equal(after.fps.reserve,beforeNumberKeys.fps.reserve)
    assert.equal(after.fps.shots,beforeNumberKeys.fps.shots)
    assert.equal(after.fps.reload,beforeNumberKeys.fps.reload)
  }
  await page.keyboard.press('r');await page.waitForFunction(()=>window.__campus.snapshot().fps.reload>0)
  await page.waitForFunction(()=>{const f=window.__campus.snapshot().fps;return f.reload>.20&&f.reload<.82&&f.viewmodel.magazineDrop>.01})
  const loading=await state()
  for(const key of ['2','1']){
    await page.keyboard.press(key);await frames(4)
    const after=await state()
    assert.ok(after.fps.reload>0,'number keys must not interrupt reload')
    assert.equal(after.fps.mag,loading.fps.mag);assert.equal(after.fps.reserve,loading.fps.reserve)
  }
  await page.waitForFunction(()=>window.__campus.snapshot().fps.reload===0)
  assert.equal((await state()).fps.mag,30)
  await page.keyboard.press('Escape');await page.waitForFunction(()=>window.__campus.snapshot().paused)
  const paused=await state();await enter();const resumed=await state()
  assert.ok(dist(resumed.position,paused.position)<.01&&Math.abs(resumed.position.y-paused.position.y)<.01)
  assert.equal(resumed.fps.hp,paused.fps.hp);assert.equal(resumed.fps.reserve,paused.fps.reserve)
  assert.equal(report.documents.length,1);assert.deepEqual(report.external,[])
}
async function hud(){
  return page.evaluate(()=>({
    mag:document.querySelector('#fps-mag').textContent,
    stock:document.querySelector('#fps-stock').textContent,
    location:document.querySelector('#fps-location').textContent,
    feedback:document.querySelector('#fps-feedback').textContent,
  }))
}
// Mirrors the camera's YXZ basis so the boss can be verified in frame without extra test hooks.
function bossInFrame(s,target){
  const y=s.yaw,x=s.pitch,p=s.position
  const cy=Math.cos(y),sy=Math.sin(y),cx=Math.cos(x),sx=Math.sin(x)
  const v={x:target.x-p.x,y:target.y-p.y,z:target.z-p.z}
  const forward={x:-sy*cx,y:sx,z:-cy*cx}
  const right={x:cy,y:0,z:-sy}
  const up={x:sy*sx,y:cx,z:cy*sx}
  const depth=v.x*forward.x+v.y*forward.y+v.z*forward.z
  if(depth<=0)return {visible:false,ndcX:99,ndcY:99,depth}
  const tan=Math.tan(s.fov*Math.PI/360)
  const ndcX=(v.x*right.x+v.z*right.z)/(depth*tan*s.width/s.height)
  const ndcY=(v.x*up.x+v.y*up.y+v.z*up.z)/(depth*tan)
  return {visible:Math.abs(ndcX)<=1&&Math.abs(ndcY)<=1,ndcX,ndcY,depth}
}
async function emptyMagazine(){
  await page.mouse.down({button:'left'})
  await page.waitForFunction(()=>window.__campus.snapshot().fps.mag===0,{},{timeout:10000})
  await page.mouse.up({button:'left'})
  await frames(3)
}
async function reloadEmpty(){
  const before=await state()
  assert.equal(before.fps.mag,0,'an empty magazine must stop at zero')
  const emptyHud=await hud()
  assert.equal(emptyHud.mag,'00');assert.equal(emptyHud.stock,' / ∞');assert.match(emptyHud.feedback,/R 换弹/)
  await page.keyboard.press('r')
  await page.waitForFunction(()=>window.__campus.snapshot().fps.reload>0,{},{timeout:4000})
  await page.waitForFunction(()=>{const f=window.__campus.snapshot().fps;return f.reload>.2&&f.reload<.8})
  assert.ok((await state()).fps.viewmodel.magazineDrop>.01,'the original magazine-drop animation plays while reloading')
  const loading=await state()
  await page.mouse.down({button:'left'});await frames(12);await page.mouse.up({button:'left'})
  const held=await state()
  assert.equal(held.fps.reload>0,true)
  assert.equal(held.fps.shots,loading.fps.shots,'the trigger must not fire during reload')
  assert.equal(held.fps.mag,0)
  await page.waitForFunction(()=>window.__campus.snapshot().fps.reload===0,{},{timeout:5000})
  const full=await state()
  assert.equal(full.fps.mag,30)
  assert.equal(full.fps.reserve,'unlimited')
  const fullHud=await hud()
  assert.equal(fullHud.mag,'30');assert.equal(fullHud.stock,' / ∞')
}
async function reloadRifle(){
  await page.keyboard.press('r')
  await page.waitForFunction(()=>window.__campus.snapshot().fps.reload>0,{},{timeout:4000})
  await page.waitForFunction(()=>window.__campus.snapshot().fps.reload===0,{},{timeout:5000})
}
async function clearRoom(room,max=80){
  for(let attempt=0;attempt<max;attempt++){
    const s=await state(),target=s.fps.units.find(u=>u.room===room&&u.alive)
    if(!target)break
    assert.ok(s.fps.hp>0,`player was defeated while clearing ${room}`)
    if(!s.fps.mag)await reloadRifle()
    await aim(target);await click();await sleep(130)
  }
  const s=await state()
  assert.ok(s.fps.units.filter(u=>u.room===room).every(u=>!u.alive),`room ${room} was not cleared`)
  return s
}
async function gameplay(){
  const start=await checkpoint('gameplay-start')
  assert.equal(start.mode,'walk');assert.equal(start.fps.equipped,true)
  assert.equal(start.fps.mag,30);assert.equal(start.fps.reserve,'unlimited');assert.equal(start.fps.capacity,30)
  const startHud=await hud()
  assert.equal(startHud.mag,'30');assert.equal(startHud.stock,' / ∞')
  assert.equal(start.fps.units.filter(u=>u.room==='dfCorridor').length,4)
  assert.equal(start.fps.units.filter(u=>u.room==='seminar').length,1)
  assert.equal(start.fps.kills,0)

  // One round at the forecourt wall: 30 -> 29, reserve stays unlimited.
  await page.mouse.down({button:'left'});await frames(2);await page.mouse.up({button:'left'})
  const one=await state();assert.equal(one.fps.mag,29)
  const oneHud=await hud();assert.equal(oneHud.mag,'29');assert.equal(oneHud.stock,' / ∞')

  // Aiming reveals the boss bar at full health; each hit lowers it.
  await face(.42,.30);await frames(12)
  const bossFramed=await state()
  const framed=bossInFrame(bossFramed,bossFramed.neutralFlyer)
  assert.ok(framed.visible,`boss must be in frame at spawn: ${JSON.stringify(framed)}`)
  await aim(bossFramed.neutralFlyer);await frames(12)
  const bossStart=await state()
  assert.equal(bossStart.neutralFlyer.barVisible,true,'aiming at the boss reveals its health bar')
  assert.equal(bossStart.neutralFlyer.hp,bossStart.neutralFlyer.maxHp)
  assert.equal(bossStart.neutralFlyer.hostile,false)
  const bossHpBefore=bossStart.fps.hp
  const bossNeutralHitsBefore=bossStart.fps.neutralHits
  for(let i=0;i<6;i++){
    const s=await state()
    if(!s.fps.mag)await reloadRifle()
    await aim(s.neutralFlyer);await click();await sleep(130)
  }
  await frames(4)
  const partial=await state()
  assert.ok(partial.neutralFlyer.hp>0&&partial.neutralFlyer.hp<partial.neutralFlyer.maxHp)
  assert.equal(partial.neutralFlyer.barVisible,true)
  assert.ok(Math.abs(parseFloat(partial.neutralFlyer.barWidth)-100*partial.neutralFlyer.hp/partial.neutralFlyer.maxHp)<.02)
  const barText=await page.evaluate(()=>document.querySelector('#boss-hp').textContent)
  assert.equal(barText,`${Math.ceil(partial.neutralFlyer.hp)} / ${partial.neutralFlyer.maxHp}`)
  await aim(partial.neutralFlyer);await frames(3)
  await photo('01-boss-damaged.png')

  // Pause freezes the craft and its encounter clock; resuming continues the same orbit.
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>window.__campus.snapshot().paused)
  const pausedBoss=(await state()).neutralFlyer
  const pausedClock=(await state()).serviceClock
  await sleep(1100)
  const stillBoss=(await state()).neutralFlyer
  assert.ok(Math.hypot(stillBoss.x-pausedBoss.x,stillBoss.z-pausedBoss.z)<.001,'boss must hold position while paused')
  assert.equal((await state()).serviceClock,pausedClock,'pause freezes game time')
  await enter()
  await sleep(650)
  const resumedBoss=(await state()).neutralFlyer
  assert.ok(Math.hypot(resumedBoss.x-stillBoss.x,resumedBoss.z-stillBoss.z)>.02,'boss resumes its orbit smoothly')
  assert.equal((await state()).neutralFlyer.barVisible,true)

  // Empty the remaining health: the craft shuts down once and the bar leaves with it.
  for(let i=0;i<70;i++){
    const s=await state()
    if(!s.neutralFlyer.alive)break
    if(!s.fps.mag)await reloadRifle()
    await aim(s.neutralFlyer);await click();await sleep(112)
  }
  const defeated=await checkpoint('boss-defeated')
  assert.equal(defeated.neutralFlyer.alive,false)
  assert.equal(defeated.neutralFlyer.hp,0)
  assert.equal(defeated.neutralFlyer.barVisible,false,'the bar is removed when health reaches zero')
  assert.ok(defeated.fps.neutralHits-bossNeutralHitsBefore>=40)
  assert.equal(defeated.fps.kills,0,'the boss is not part of corridor clearing')
  assert.equal(defeated.fps.hp,bossHpBefore,'the boss never damages the player')
  assert.equal(defeated.fps.enemyShots,0,'the boss never fires back')
  await sleep(2700)
  assert.equal((await state()).neutralFlyer.visible,false,'the defeated craft leaves the scene')
  await checkpoint('boss-gone')

  // Ground cart: three hits stop it; the wreck waits for active game time.
  const cartStart=(await state()).fps.civilians[0]
  const cartHpBefore=(await state()).fps.hp
  const cartShotsBefore=(await state()).fps.enemyShots
  const cartIds=(await state()).fps.civilians.map(c=>c.id)
  for(let i=0;i<8;i++){
    const s=await state(),cart=s.fps.civilians.find(c=>c.id===cartStart.id)
    if(cart.down)break
    if(!s.fps.mag)await reloadRifle()
    await aim(cart);await click();await sleep(160)
  }
  const wreck=await checkpoint('cart-wreck')
  const deadCart=wreck.fps.civilians.find(c=>c.id===cartStart.id)
  assert.equal(deadCart.down,true);assert.equal(deadCart.hp,0)
  assert.equal(deadCart.state,'disabled');assert.ok(deadCart.revive>4.5)
  assert.equal(wreck.fps.civilians.length,3)
  assert.deepEqual(wreck.fps.civilians.map(c=>c.id),cartIds)
  assert.equal(wreck.fps.hp,cartHpBefore);assert.equal(wreck.fps.enemyShots,cartShotsBefore)
  const wreckX=deadCart.x,wreckZ=deadCart.z
  await photo('03-cart-wreck.png')
  await sleep(850)
  const waitingState=await state()
  const waiting=waitingState.fps.civilians.find(c=>c.id===cartStart.id)
  assert.equal(waiting.down,true)
  assert.ok(waiting.revive>0&&waiting.revive<4.4)
  assert.ok(Math.abs(waiting.x-wreckX)<.01&&Math.abs(waiting.z-wreckZ)<.01,'the wreck stays where it fell')
  for(let i=0;i<2;i++){
    const s=await state(),cart=s.fps.civilians.find(c=>c.id===cartStart.id)
    if(!s.fps.mag)await reloadRifle()
    await aim(cart);await click();await sleep(150)
  }
  const afterWreckHits=await state()
  const hitAgain=afterWreckHits.fps.civilians.find(c=>c.id===cartStart.id)
  assert.equal(hitAgain.down,true)
  assert.ok(hitAgain.revive<waiting.revive+.05,'hitting a wreck cannot reset its timer')
  assert.deepEqual(afterWreckHits.fps.civilians.map(c=>c.id),cartIds,'wreck hits cannot duplicate a cart')

  // Pause for longer than the full timer: nothing may revive while paused.
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>window.__campus.snapshot().paused)
  const pausedWreck=await state()
  const pausedCart=pausedWreck.fps.civilians.find(c=>c.id===cartStart.id)
  const pausedCartClock=pausedWreck.serviceClock
  await sleep(5600)
  const frozenWreck=await state()
  const frozenCart=frozenWreck.fps.civilians.find(c=>c.id===cartStart.id)
  assert.equal(frozenCart.down,true,'the wreck must not revive during pause')
  assert.equal(frozenCart.revive,pausedCart.revive)
  assert.equal(frozenWreck.serviceClock,pausedCartClock)
  await checkpoint('cart-paused-frozen')
  await enter()
  await page.waitForFunction(id=>{
    const cart=window.__campus.snapshot().fps.civilians.find(c=>c.id===id)
    return cart&&!cart.down
  },cartStart.id,{timeout:7000})
  const revived=await checkpoint('cart-revived')
  const cartBack=revived.fps.civilians.find(c=>c.id===cartStart.id)
  assert.equal(cartBack.hp,cartBack.maxHp,'the cart returns at full health')
  assert.equal(cartBack.state,'patrol')
  assert.ok(Math.hypot(cartBack.x-wreckX,cartBack.z-wreckZ)<=3.6,'the same cart revives near its wreck')
  assert.ok(cartBack.revivedAt-deadCart.downAt>=4.99&&cartBack.revivedAt-deadCart.downAt<5.35,'five seconds of active game time')
  assert.deepEqual(revived.fps.civilians.map(c=>c.id),cartIds)
  const respawnX=cartBack.x,respawnZ=cartBack.z
  await sleep(1400)
  const patrolAgain=await checkpoint('cart-patrolling')
  const movingCart=patrolAgain.fps.civilians.find(c=>c.id===cartStart.id)
  assert.ok(Math.hypot(movingCart.x-respawnX,movingCart.z-respawnZ)>.1||movingCart.state!=='patrol','the revived cart resumes its route')

  // A half-full magazine still completes the existing reload.
  await page.keyboard.press('r')
  await page.waitForFunction(()=>window.__campus.snapshot().fps.reload>0,{},{timeout:4000})
  await page.waitForFunction(()=>window.__campus.snapshot().fps.reload===0,{},{timeout:5000})
  const topped=await state();assert.equal(topped.fps.mag,30)
  await page.keyboard.press('r');await frames(10)
  const fullAgain=await state();assert.equal(fullAgain.fps.reload,0,'a full magazine must ignore R')

  // Four consecutive empty magazines, each refilled from the unlimited reserve.
  await face(Math.PI,.52)
  for(let cycle=0;cycle<4;cycle++){
    await emptyMagazine()
    await reloadEmpty()
  }
  const cycled=await state()
  assert.ok(cycled.fps.shots>=120)
  assert.equal(cycled.fps.reserve,'unlimited')

  // West corridor: enter through the XF sign, count four units, leave and return.
  await leg(-18.8,-5,true)
  const outsideWest=await checkpoint('west-entrance-outside')
  assert.equal(outsideWest.interior.room,'tunnel')
  await leg(-21.6,-4.5,true)
  const west=await checkpoint('west-corridor-entered')
  assert.equal(west.interior.room,'xfCorridor')
  const westHud=await hud()
  assert.match(westHud.location,/西附 XF 走廊/)
  const xf=west.fps.units.filter(u=>u.room==='xfCorridor')
  assert.equal(xf.length,4)
  assert.ok(xf.every(u=>u.alive))
  assert.equal(west.fps.units.filter(u=>u.room==='lecture').length,2)
  assert.equal(west.fps.units.filter(u=>u.room==='dfCorridor').length,4)
  await face(Math.PI/2-.07,.015);await frames(8)
  await photo('02-west-corridor.png')
  const westIds=xf.map(u=>[u.id,u.hp])
  await leg(-23.2,-3.4,true)
  const westLane=await checkpoint('west-corridor-lane')
  assert.equal(westLane.interior.room,'xfCorridor')
  assert.ok(westLane.position.x<-22.8,'a side lane remains walkable beside the first unit')
  await leg(-18.8,-5,true)
  await leg(-21.6,-4.5,true)
  const westAgain=await checkpoint('west-corridor-reentered')
  assert.equal(westAgain.interior.room,'xfCorridor')
  assert.deepEqual(westAgain.fps.units.filter(u=>u.room==='xfCorridor').map(u=>[u.id,u.hp]),westIds,
    'west corridor units stay the same across re-entry')
  assert.equal(westAgain.fps.units.filter(u=>u.room==='xfCorridor').length,4)
  await leg(-18.8,-5,true)

  // East corridor regression: four units and the independent seminar machine.
  for(const [x,z] of [[0,-5],[16,-5]])await leg(x,z,true)
  await leg(21.8,-5,true)
  const corridor=await checkpoint('df-corridor-entered')
  assert.equal(corridor.interior.room,'dfCorridor')
  const corridorHud=await hud()
  assert.match(corridorHud.location,/东附 DF 走廊/)
  const df=corridor.fps.units.filter(u=>u.room==='dfCorridor')
  assert.equal(df.length,4)
  assert.ok(df.every(u=>u.alive))
  assert.equal(corridor.fps.units.filter(u=>u.room==='seminar').length,1)
  const dfIds=df.map(u=>[u.id,u.hp])
  await leg(16,-5,true)
  await leg(21.8,-5,true)
  const returned=await checkpoint('df-corridor-reentered')
  assert.equal(returned.interior.room,'dfCorridor')
  assert.deepEqual(returned.fps.units.filter(u=>u.room==='dfCorridor').map(u=>[u.id,u.hp]),dfIds,
    'east corridor units stay the same across re-entry')
  assert.ok((await state()).fps.hp>0)
}

async function cinematics(){
  const cdp=await page.context().newCDPSession(page),samples=[],writes=[]
  let capture=true
  cdp.on('Page.screencastFrame',e=>{
    if(capture&&e.metadata.timestamp>(samples.at(-1)?.time??0)+.028){
      const file=`f${samples.length}.jpg`
      samples.push({file,time:e.metadata.timestamp});writes.push(writeFile(join(copyDir,file),Buffer.from(e.data,'base64')))
    }
    void cdp.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{})
  })
  await page.evaluate(()=>window.__gameAudio.start())
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:1280,maxHeight:720,everyNthFrame:2})
  try{await walkthrough();await sleep(900)}finally{capture=false;await cdp.send('Page.stopScreencast');await cdp.detach();await Promise.all(writes)}
  const audio=await page.evaluate(()=>window.__gameAudio.stop())
  assert.ok(samples.length>150);assert.ok(audio.data.length>2500)
  await writeFile(join(copyDir,'game-audio.webm'),Buffer.from(audio.data,'base64'))
  const duration=samples.at(-1).time-samples[0].time+1/30
  const lines=['ffconcat version 1.0',...samples.flatMap(({file,time},i)=>[`file '${file}'`,`duration ${((samples[i+1]?.time??time+1/30)-time).toFixed(6)}`]),`file '${samples.at(-1).file}'`]
  await writeFile(join(copyDir,'frames.txt'),lines.join('\n'))
  const encoder=process.env.FFMPEG_PATH||execFileSync('python',['-I','-c','import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'],{encoding:'utf8',windowsHide:true}).trim()
  const offset=audio.started-samples[0].time,file=join(out,'continuous.mp4')
  execFileSync(encoder,['-y','-v','error','-f','concat','-i','frames.txt',...(offset<0?['-ss',String(-offset)]:['-itsoffset',String(offset)]),'-i','game-audio.webm','-map','0:v','-map','1:a','-vf','fps=30,format=yuv420p','-c:v','libx264','-preset','fast','-crf','18','-c:a','aac','-b:a','144k','-af','apad','-t',String(duration),'-movflags','+faststart',file],{cwd:copyDir,windowsHide:true,timeout:180000})
  execFileSync(encoder,['-v','error','-i',file,'-f','null','-'],{windowsHide:true,timeout:120000})
  report.video={file:basename(file),seconds:duration,capturedFrames:samples.length,sha256:hash(await readFile(file)),audioStartOffsetSeconds:offset}
}
async function perf(label,move){
  const s=await state()
  const sample=page.evaluate(()=>new Promise(resolve=>{
    const intervals=[];let start,previous
    function frame(now){
      if(previous!==undefined)intervals.push(now-previous)
      else start=now
      previous=now
      if(now-start<4500)requestAnimationFrame(frame);else resolve(intervals)
    }
    requestAnimationFrame(frame)
  }))
  await move()
  const intervals=await sample,sorted=[...intervals].sort((a,b)=>a-b),sum=intervals.reduce((a,b)=>a+b,0)
  const result={label,renderer:s.renderer,width:s.width,height:s.height,drawCalls:s.drawCalls,triangles:s.triangles,
    samples:intervals.length,fps:1000*intervals.length/sum,p95:sorted[Math.ceil(sorted.length*.95)-1],p99:sorted[Math.ceil(sorted.length*.99)-1],worst:sorted.at(-1),intervals}
  ;(report.performance??=[]).push(result);console.log(label,result.fps,result.p95,result.p99,result.worst)
}
try{
  marker=join(copyDir,'server.port')
  const exe=join(copyDir,basename(source));await copyFile(resolve(source),exe)
  report.exe={file:basename(source),sha256:hash(await readFile(exe))}
  server=spawn(exe,['--verify-port',marker],{cwd:copyDir,windowsHide:true,stdio:'ignore'})
  ended=new Promise(resolve=>{server.once('exit',resolve);server.once('error',resolve)})
  for(let i=0;i<100&&!origin;i++){
    const url=await readFile(marker,'utf8').catch(()=>'')
    if(url.startsWith('http://127.0.0.1:'))origin=new URL(url).origin
    else await sleep(100)
  }
  assert.ok(origin,'The EXE did not start its embedded local server')
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-angle=d3d11','--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
  page=await browser.newPage({viewport:size,deviceScaleFactor:1})
  await useVirtualPointer(page)
  await page.addInitScript(()=>{
    let recorder, destination, chunks, started
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(node,...args){
      if(node===this.context.destination){
        destination??=this.context.createMediaStreamDestination()
        connect.call(this,destination)
      }
      return connect.call(this,node,...args)
    }
    window.__gameAudio={start(){chunks=[];recorder=new MediaRecorder(destination.stream,{mimeType:'audio/webm;codecs=opus'});
      recorder.ondataavailable=e=>chunks.push(e.data);started=Date.now()/1000;recorder.start()},stop(){return new Promise(resolve=>{
      recorder.onstop=async()=>{const bytes=new Uint8Array(await new Blob(chunks).arrayBuffer());let binary='';
        for(let i=0;i<bytes.length;i+=4096)binary+=String.fromCharCode(...bytes.subarray(i,i+4096));resolve({data:btoa(binary),started})};recorder.stop()
    })}}
  })
  page.on('pageerror',error=>report.errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text())})
  page.on('request',request=>{if(request.isNavigationRequest())report.documents.push(new URL(request.url()).pathname);if(/^https?:/.test(request.url())&&!request.url().startsWith(origin))report.external.push(request.url())})
  page.on('response',response=>{if(response.url().startsWith(origin)&&response.status()>=400)report.errors.push(`${response.status()} ${response.url()}`)})
  await loaded(selection==='views')
  if(selection==='views'){
    for(const {file,eye,aim,fov,room} of reviewViews){
      await page.evaluate(([eye,aim,fov])=>{window.__campus.setReviewPose(eye,aim,fov);window.__campus.freezeRainForPhoto()},[eye,aim,fov])
      await frames(8);const s=await state()
      assert.equal(s.interior.room,room);assert.equal(s.fov,fov);assert.deepEqual(Object.values(s.position),eye)
      await photo(file);console.log(file)
    }
  }else{
    await enter()
    if(selection==='route')await cinematics()
    else if(selection==='dry')await walkthrough()
    else if(selection==='gameplay')await gameplay()
    else {
      await perf('forecourt walking',()=>leg(0,13))
      await leg(0,-5,true);await leg(-48.6,-5,true);await leg(-48.6,18,true)
      await perf('west corridor walking',()=>leg(-55,18.5))
      await face(Math.PI,-.02);await page.keyboard.press('e');await sleep(680);await leg(-55,21.35)
      await perf('classroom live fire',async()=>{const u=(await state()).fps.units[0];await aim(u);await page.mouse.down();await sleep(1150);await page.mouse.up()})
      await checkpoint('1080p-in-classroom')
    }
  }
  assert.deepEqual(report.errors,[])
  report.result='pass'
}catch(error){report.result='fail';report.failure=String(error.stack??error);console.error(report.failure);process.exitCode=1}
finally{
  if(page&&report.result==='fail')await photo(`${selection}-failure.png`).catch(()=>{})
  await browser?.close().catch(()=>{})
  if(server){await unlink(marker).catch(()=>{});if(!server.killed&&server.exitCode===null)await Promise.race([ended,sleep(1800)]);if(server.exitCode===null)server.kill();await ended}
  await writeFile(join(out,selection+'.json'),JSON.stringify(report,null,2)+'\n')
  await rm(copyDir,{recursive:true,force:true,maxRetries:4,retryDelay:150})
}
