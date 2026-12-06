import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { CAMPUS_WALK_SPEED } from '../src/movement.ts'
import {useVirtualPointer} from './virtual-pointer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const { values } = parseArgs({ options: { out: { type: 'string' }, dist: { type: 'string', default: 'dist' }, 'profile-xf': { type: 'boolean' }, 'virtual-pointer': {type:'boolean'} } })
const dist = resolve(root, values.dist)
const output = resolve(root, values.out ?? (values['profile-xf'] ? 'test-results/interior-xf-profile' : 'test-results/interior'))
const report = { date: new Date().toISOString(), passed: false, checkpoints: {}, contacts: {},
  interactions: [], screenshots: {}, errors: [], warnings: [], loadedScripts: [] }
let server, browser, page
let stage = 'start production preview'
let mouseX = 600, mouseY = 330
const samples = new Map()
const state = () => page.evaluate(() => window.__campus.snapshot())
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
const direction = (p, x, z) => Math.atan2(p.x - x, p.z - z)
function pose(s) {
  return { ...s.position, feet: s.groundHeight, yaw: s.yaw, pitch: s.pitch,
    floor: s.interior.floor, room: s.interior.room, shelter: s.precipitation, visibleZones: s.interior.visibleZones,
    drawCalls: s.drawCalls, triangles: s.triangles }
}
async function face(yaw, pitch = 0) {
  // Turn through the normal pointer-lock listener; feedback compensates for pixel rounding.
  for (let i = 0; i < 4; i++) {
    const s = await state()
    const dx = angleDiff(yaw, s.yaw), dy = pitch - s.pitch
    if (Math.abs(dx) < 0.004 && Math.abs(dy) < 0.004) return
    mouseX -= Math.round(dx / 0.0023)
    mouseY -= Math.round(dy / 0.0023)
    await page.mouse.move(mouseX, mouseY)
  }
  const s = await state()
  assert.ok(Math.abs(angleDiff(yaw, s.yaw)) < 0.012 && Math.abs(pitch - s.pitch) < 0.012, 'Mouse aim failed')
}
async function lookAt(x, z, pitch = -0.04) {
  await face(direction((await state()).position, x, z), pitch)
}
async function walkLeg(x, z, p, length) {
  await face(direction(p, x, z))
  await page.keyboard.down('w')
  let reached
  try {
    reached = await page.evaluate(({ x, z, p, length }) => new Promise((done, fail) => {
      const start = performance.now()
      let progress = 0, simulatedMs = 0, lastFrame = start, advancedAt = 0
      let closest = p, closestDistance = length
      function sample(now) {
        // Movement clamps a long frame to 100 ms. Judge walking progress on
        // that same clock while retaining a separate wall-clock hang guard.
        simulatedMs+=Math.max(0,Math.min(100,now-lastFrame))
        lastFrame=now
        const end = window.__campus.snapshot().position
        const distance = Math.hypot(end.x - x, end.z - z)
        if (distance < closestDistance) {
          closest = end
          closestDistance = distance
        }
        const advance = ((end.x - p.x) * (x - p.x) + (end.z - p.z) * (z - p.z)) / length
        if (advance >= length - 0.14) return done({ atTarget: end, closest })
        if (advance > progress + .02) { progress = advance; advancedAt = simulatedMs }
        if (simulatedMs-advancedAt>1450 || simulatedMs>2200+length*700 || now-start>120000+length*4000)
          return fail(Error('Walking to '+JSON.stringify({x,z})+' stalled at '+
            JSON.stringify({end,progress,simulatedMs,wallMs:now-start})))
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    }), { x, z, p, length })
  } finally { await page.keyboard.up('w') }
  return { ...reached, end: (await state()).position }
}
async function walkTo(x, z) {
  const start = (await state()).position
  const target = { x, z }
  const length = distance(start, target)
  if (length < 0.15) return
  const { atTarget, closest, end } = await walkLeg(x, z, start, length)
  const miss = distance(end, target)
  if (miss < 0.34) return
  const beyond = ((end.x - x) * (x - start.x) + (end.z - z) * (z - start.z)) / length
  // The 100 ms simulation cap allows a 0.408 m step across the waypoint.
  // A genuinely sampled visit permits correction, only the stopped position passes.
  assert.ok(distance(closest, target) < 0.34 && beyond > miss * 0.98,
    'Walk missed (' + [x, z] + '), at ' + JSON.stringify({ atTarget, closest, end }))
  const correction = { x, z, atTarget, closest, end, overshootMetres: beyond, stops: [] }
  report.waypointCorrections ??= []
  report.waypointCorrections.push(correction)
  let stop = end
  for (let i = 0; i < 20 && distance(stop, target) >= 0.34; i++) {
    await face(direction(stop, x, z))
    // Schedule the genuine key-up on the controller's clock. A congested renderer
    // may wait over a second to return a per-frame position across the DevTools pipe.
    const duration = Math.min(180, Math.max(65, (distance(stop, target) - 0.10) * 1000 / CAMPUS_WALK_SPEED))
    const down = page.keyboard.down('w')
    try {
      await new Promise(done => setTimeout(done, duration))
    } finally {
      await Promise.all([down, page.keyboard.up('w')])
    }
    stop = (await state()).position
    correction.stops.push(stop)
  }
  assert.ok(distance(stop, target) < 0.34, 'Could not stop at ' + [x, z] + '; ' + JSON.stringify(correction))
}
async function checkpoint(name, room, floor, shelter) {
  const s = await state()
  report.checkpoints[name] = pose(s)
  if (room) assert.equal(s.interior.room, room, name + ': room')
  assert.equal(s.interior.floor, floor, name + ': floor')
  assert.ok(Math.abs(s.position.y - s.groundHeight - 1.65) < 0.004, name + ': eye height')
  if (shelter) assert.equal(s.precipitation, shelter, name + ': rain exposure at eye height')
  if (Object.hasOwn(s.interior.doors, room)) {
    assert.ok(s.interior.visibleZones.includes(room), name + ': occupied room must show furnishings')
    assert.ok(s.interior.visibleZones.length < Object.keys(s.interior.doors).length, name + ': omit at least some distant room detail')
  }
  assert.ok(s.webgl2 && s.drawCalls > 0 && s.triangles > 100, name + ': actual WebGL draw')
  console.log('Reached ' + name)
  return s
}
async function blocked(name, yaw, limit) {
  await face(yaw)
  const before = (await state()).position
  await page.keyboard.down('w')
  let contact, held
  try {
    await page.waitForTimeout(1050)
    contact = (await state()).position
    await page.waitForTimeout(240)
    held = (await state()).position
  } finally { await page.keyboard.up('w') }
  const travelled = distance(before, held)
  report.contacts[name] = { before, held, travelled, driftAtContact: distance(contact, held) }
  assert.ok(travelled <= limit && distance(contact, held) < 0.025,
    name + ': obstacle should keep the walker still during a continued forward press')
}
async function toggleDoor(id, open) {
  // Relative mouse input updates the camera immediately. The displayed
  // interaction hint is recalculated in the next rendered game frame.
  await page.waitForFunction(()=>Boolean(window.__campus.snapshot().interaction),
    undefined,{polling:'raf',timeout:4500})
  const before = await state()
  assert.equal(before.interior.doors[id], !open, id + ': unexpected initial state')
  assert.ok(before.interaction, id + ': no door prompt')
  await page.keyboard.press('e')
  await page.waitForFunction(({ id, open }) => window.__campus.snapshot().interior.doors[id] === open, { id, open })
  await page.waitForTimeout(650)
  report.interactions.push({ id, opened: open, prompt: before.interaction, position: before.position })
}
async function capture(name) {
  const image = await page.locator('#scene').screenshot({ path: join(output, name + '.png') })
  const pixels = await page.evaluate(async png => {
    const buffer = Uint8Array.from(atob(png), char => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([buffer], { type: 'image/png' }))
    const ctx = new OffscreenCanvas(80, 50).getContext('2d')
    ctx.drawImage(bitmap, 0, 0, 80, 50)
    const values = ctx.getImageData(0, 0, 80, 50).data
    const result = { width: bitmap.width, height: bitmap.height, rgb: [] }
    for (let i = 0; i < values.length; i += 4) result.rgb.push(values[i], values[i + 1], values[i + 2])
    bitmap.close()
    return result
  }, image.toString('base64'))
  const colors = new Set()
  let edges = 0
  for (let i = 0; i < pixels.rgb.length; i += 3) {
    const [r, g, b] = pixels.rgb.slice(i, i + 3)
    colors.add((r >> 4) * 256 + (g >> 4) * 16 + (b >> 4))
    if ((i / 3) % 80 && Math.abs(r - pixels.rgb[i - 3]) > 10) edges++
  }
  const differences = {}
  for (const [key, other] of samples) {
    let changed = 0
    for (let i = 0; i < other.length; i += 3) {
      if ([0,1,2].some(c => Math.abs(other[i + c] - pixels.rgb[i + c]) > 15)) changed++
    }
    differences[key] = Number((changed / (other.length / 3)).toFixed(3))
  }
  samples.set(name, pixels.rgb)
  report.screenshots[name] = { width: pixels.width, height: pixels.height, bytes: image.length,
    sha256: createHash('sha256').update(image).digest('hex'), colors: colors.size, edges, differences,
    pose: pose(await state()) }
  assert.ok(colors.size >= 7 && edges > 30, name + ': blank or unresolved image')
  return image
}
async function weatherProbe(name, expectedRain) {
  // The third-person boom can still be orbiting after the view input stops.
  await page.evaluate(async () => {
    const start = performance.now()
    let previous = window.__campus.snapshot().thirdPerson.eye
    let stableFrames = 0
    while (stableFrames < 4) {
      await new Promise(requestAnimationFrame)
      const eye = window.__campus.snapshot().thirdPerson.eye
      stableFrames = Math.hypot(eye.x-previous.x,eye.y-previous.y,eye.z-previous.z) < 1e-6 ? stableFrames+1 : 0
      previous = eye
      if (performance.now()-start > 5000) throw new Error('Weather probe camera failed to settle')
    }
  })
  const first = await page.locator('#scene').screenshot({ path: join(output, name + '-a.png') })
  const initial = await state()
  await page.waitForTimeout(350)
  const next = await page.locator('#scene').screenshot({ path: join(output, name + '-b.png') })
  const end = await state()
  assert.deepEqual(end.position, initial.position)
  assert.equal(end.yaw, initial.yaw)
  assert.equal(end.pitch, initial.pitch)
  const eye = initial.thirdPerson.eye, finalEye = end.thirdPerson.eye
  const cameraDrift = Math.hypot(eye.x-finalEye.x,eye.y-finalEye.y,eye.z-finalEye.z)
  assert.ok(cameraDrift < .0001, 'Weather probe requires a stationary render camera')
  const motion = await page.evaluate(async pngs => {
    const images = await Promise.all(pngs.map(async png => {
      const buffer = Uint8Array.from(atob(png), char => char.charCodeAt(0))
      return createImageBitmap(new Blob([buffer], { type: 'image/png' }))
    }))
    const { width, height } = images[0]
    const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
    const rasters = images.map(image => {
      ctx.drawImage(image, 0, 0)
      image.close()
      return ctx.getImageData(0, 0, width, height).data
    })
    let changed = 0, maxDelta = 0, totalLuma = 0
    // Sample the same upper sky or soffit patch above the animated third-person avatar.
    const roi = { x: Math.floor(width*0.25), y: Math.floor(height*0.09),
      width: Math.floor(width*0.5), height: Math.floor(height*0.25) }
    for (let y = roi.y; y < roi.y + roi.height; y++) for (let x = roi.x; x < roi.x + roi.width; x++) {
      const i = (y*width+x)*4
      totalLuma += .2126*rasters[0][i] + .7152*rasters[0][i+1] + .0722*rasters[0][i+2]
      const d = Math.max(...[0, 1, 2].map(c => Math.abs(rasters[0][i+c] - rasters[1][i+c])))
      maxDelta = Math.max(maxDelta, d)
      if (d > 4) changed++
    }
    return { width, height, roi, meanLuma8: +(totalLuma/(roi.width*roi.height)).toFixed(2),
      changedPixels: changed, maximumChannelDelta: maxDelta }
  }, [first.toString('base64'), next.toString('base64')])
  motion.framesBetween = end.frames - initial.frames
  motion.renderEye = eye
  motion.cameraDrift = cameraDrift
  motion.sha256 = [first,next].map(bytes => createHash('sha256').update(bytes).digest('hex'))
  motion.camera = pose(initial)
  report.rainProbes ??= {}
  report.rainProbes[name] = motion
  assert.ok(motion.framesBetween >= 2, 'Time must advance between weather probes')
  if (expectedRain) assert.ok(motion.changedPixels >= 12, 'Outdoor rain should move against the twilight sky')
  else assert.equal(motion.changedPixels, 0, 'Dry passage soffit must remain still from the same camera')
}
async function observeWalk() {
  // The probe only reads the rendered pose. All changes in position/doors are caused by input.
  await page.evaluate(({watchLongFrames, walkSpeed}) => {
    let previous, lastTime, lastSample, previousDraw
    const start = performance.now()
    const data = { pathMetres: 0, maxFrameTravel: 0, maxExcessTravel: 0, maxFrameRise: 0, maxEyeError: 0,
      trace: [], intervals: {}, steps: [], southRoofEdge: [] }
    if (watchLongFrames) { data.longFrames = []; data.profileStart = start }
    function read(now) {
      const s = window.__campus.snapshot()
      const p = s.position
      const room = s.interior.room
      if (previous) {
        const dxz = Math.hypot(p.x - previous.x, p.z - previous.z)
        data.pathMetres += dxz
        data.maxFrameTravel = Math.max(data.maxFrameTravel, dxz)
        const allowed = walkSpeed * Math.min(.1, (now-lastTime)/1000)
        data.maxExcessTravel = Math.max(data.maxExcessTravel, dxz-allowed)
        data.maxFrameRise = Math.max(data.maxFrameRise, Math.abs(p.y - previous.y))
        data.maxEyeError = Math.max(data.maxEyeError, Math.abs(p.y - s.groundHeight - 1.65))
        if (dxz > 0.002 && lastTime) (data.intervals[room] ??= []).push(now - lastTime)
        if (Math.abs(p.x) < 2 && p.z > -0.6 && p.z < 0 && Math.abs(p.z - previous.z) > 0.002) {
          data.southRoofEdge.push({ x: p.x, z: p.z, direction: Math.sign(p.z - previous.z), shelter: s.precipitation })
        }
        if (watchLongFrames && now-lastTime>35) {
          data.longFrames.push({ elapsedMs: Math.round(now-start), intervalMs: +(now-lastTime).toFixed(2),
            moving: dxz>.002, previousPosition: previous, position: p, priorDraw: previousDraw,
            draw: {room, visibleZones:s.interior.visibleZones, calls:s.drawCalls, triangles:s.triangles},
            doors:s.interior.doors, hint:s.interaction })
        }
      }
      if (!lastSample || lastSample.room !== room || Math.hypot(p.x-lastSample.x, p.z-lastSample.z) >= 0.55) {
        lastSample = { room, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), floor: s.interior.floor }
        data.trace.push(lastSample)
      }
      if (['xfStairs','dfStairs'].includes(room) && (data.steps.at(-1)?.height !== +s.groundHeight.toFixed(3) || data.steps.at(-1)?.wing !== Math.sign(p.x))) {
        data.steps.push({ wing: Math.sign(p.x), x: +p.x.toFixed(2), z: +p.z.toFixed(2), height: +s.groundHeight.toFixed(3) })
      }
      previous = p
      if(watchLongFrames) previousDraw = {room, visibleZones:s.interior.visibleZones, calls:s.drawCalls, triangles:s.triangles}
      lastTime = now
      requestAnimationFrame(read)
    }
    window.__interiorWalkEvidence = data
    requestAnimationFrame(read)
  }, {watchLongFrames:Boolean(values['profile-xf']), walkSpeed:CAMPUS_WALK_SPEED})
}
async function finishObservation() {
  const data = await page.evaluate(() => {
    const { intervals, ...trace } = window.__interiorWalkEvidence
    const performance = {}
    for (const [room, raw] of Object.entries(intervals)) {
      const sorted = [...raw].sort((a, b) => a - b)
      performance[room] = { samples: sorted.length, meanFps:Math.round(10000*raw.length/raw.reduce((a,b)=>a+b,0))/10, medianMs: +sorted[Math.floor((sorted.length - 1) * 0.5)].toFixed(2),
        p95Ms: +sorted[Math.floor((sorted.length - 1) * 0.95)].toFixed(2), maxMs: +sorted.at(-1).toFixed(2) }
    }
    return { ...trace, performance }
  })
  Object.assign(report, data)
  return data
}

async function tourRoom(id, doorX, aimX, photo, floor = 1) {
  await walkTo(doorX,18.5)
  await face(Math.PI)
  if (id==='lecture') await blocked('closed-classroom-door',Math.PI,1.5)
  await toggleDoor(id,true)
  await walkTo(doorX,id.endsWith('WC') ? 22.15 : 21.35)
  await checkpoint(id,id,floor,'sheltered')
  await lookAt(aimX,27,-0.06)
  await capture(photo)
  await walkTo(doorX,18.5)
  await face(Math.PI)
  await toggleDoor(id,false)
}

async function startWalk() {
  await page.locator('#walk:enabled').click()
  await page.waitForFunction(() => window.__campus.snapshot().locked)
  await page.mouse.move(mouseX, mouseY)
  await face(0)
  await observeWalk()
  const start = await checkpoint('south-plaza','outside',null,'exposed')
  report.gpu = start.renderer
  report.environment = start.environment
  assert.equal(report.environment, 'dusk-rain')
  if(start.position.z>125) {
    // The exhibition entry looks across the sculpture and pool. Follow the
    // right-hand dry paving to the open courtyard before crossing its centre.
    await walkTo(8.8,start.position.z)
    await walkTo(8.8,57)
    await walkTo(0,23)
  }
}

async function profileWestApproach() {
  await startWalk()
  stage='cold approach to west wing, enter and return to the wind passage'
  const elapsed = () => page.evaluate(() => Math.round(performance.now()-window.__interiorWalkEvidence.profileStart))
  report.profilePasses = {}
  await walkTo(0,-5)
  await walkTo(-48.6,-5)
  // Visit the threshold twice with the door closed to separate first sight of a
  // room from subsequent visibility changes. Exclude screenshot capture overhead.
  for (const pass of ['first','repeat']) {
    const startMs = await elapsed()
    await walkTo(-48.6,18)
    await walkTo(-55,18.5)
    await face(Math.PI)
    await toggleDoor('lecture',true)
    await walkTo(-55,21.35)
    await checkpoint(pass+'-xf-lecture','lecture',1,'sheltered')
    const slow = await page.evaluate(t => window.__interiorWalkEvidence.longFrames
      .filter(frame => frame.elapsedMs >= t).map(frame => frame.intervalMs), startMs)
    console.log(pass+' approach, frame intervals above 35 ms: '+JSON.stringify(slow))
    await walkTo(-55,18.5)
    await face(Math.PI)
    await toggleDoor('lecture',false)
    await walkTo(-48.6,18)
    await walkTo(-48.6,-5)
    await checkpoint(pass+'-xf-corridor','xfCorridor',1,'sheltered')
    report.profilePasses[pass] = {startMs,endMs:await elapsed()}
  }
  await walkTo(0,-5)
  await checkpoint('return-to-passage','tunnel',1,'sheltered')
  await finishObservation()
}

async function walkthrough() {
  await startWalk()
  async function soundProbe(label) {
    const sound=await page.evaluate(async()=>{
      const levels=[]
      await new Promise(r=>setTimeout(r,940))
      for(let i=0;i<7;i++){
        await new Promise(r=>setTimeout(r,175))
        levels.push(window.__campus.snapshot().sound.rms)
      }
      return {...window.__campus.snapshot().sound,medianRms:levels.sort((a,b)=>a-b)[3]}
    })
    ;(report.sound ??= {})[label]=sound
    assert.equal(sound.state,'running','Web Audio context should run after clicking Walk')
    return sound
  }
  const outdoor=await soundProbe('plaza')
  assert.ok(outdoor.medianRms>.002)
  await page.keyboard.press('m')
  const muted=await soundProbe('muted')
  assert.ok(muted.muted && muted.medianRms<outdoor.medianRms*.03,'Mute should attenuate the actual output')
  await page.keyboard.press('m')
  await capture('01-south-plaza')
  await face(Math.PI,1.32)
  await weatherProbe('rain-plaza',true)
  stage = 'follow open centreline from front square to rear road'
  await walkTo(0,-2)
  await checkpoint('south-mouth','tunnel',1,'sheltered')
  await lookAt(0,-29,0.08)
  await capture('02-south-mouth')
  await walkTo(0,-13)
  await checkpoint('passage-middle','tunnel',1,'sheltered')
  const sheltered=await soundProbe('passage')
  assert.ok(sheltered.medianRms>0 && sheltered.medianRms<outdoor.medianRms && sheltered.cutoffHz<outdoor.cutoffHz)
  await face(0,1.32)
  await weatherProbe('dry-under-roof',false)
  await walkTo(0,-42)
  await checkpoint('rear-road','outside',null,'exposed')
  await lookAt(0,-12,0.12)
  await capture('03-rear-exit')
  stage = 'square pier contact, measured approach from two perpendicular faces, then clear its edge'
  await walkTo(0,-18)
  await walkTo(-4.4,-18)
  await blocked('west-pier-east-face',Math.PI/2,1.5)
  assert.ok(Math.abs(report.contacts['west-pier-east-face'].held.x - (-6.2+0.46+0.30)) < 0.06, 'Square pier east face')
  await walkTo(-4.4,-18)
  await walkTo(-4.4,-16.1)
  await walkTo(-6.2,-16.1)
  await blocked('west-pier-south-face',0,1.6)
  assert.ok(Math.abs(report.contacts['west-pier-south-face'].held.z - (-18+0.46+0.30)) < 0.06, 'Square pier south face')
  await walkTo(-6.2,-16.1)
  await walkTo(-9,-16.1)
  await lookAt(4,-21,0.12)
  await capture('04-square-piers')
  stage = 'west wing entrance, classroom and bathroom'
  await walkTo(-9,-5)
  await walkTo(-18,-5)
  await walkTo(-18,-10)
  await blocked('xf-solid-side-wall',Math.PI/2,2.3)
  await walkTo(-18,-10)
  await walkTo(-18,-5)
  await walkTo(-22,-5)
  await checkpoint('xf-entry','xfCorridor',1,'sheltered')
  await walkTo(-48.6,-5)
  await walkTo(-48.6,18)
  await tourRoom('lecture',-55,-59,'05-xf-lecture')
  await tourRoom('xfWC',-65,-67,'06-xf-washroom')
  await walkTo(-48.6,18)
  await walkTo(-48.6,-5)
  stage = 'ascend west stairs to second landing and third floor'
  await walkTo(-34,-5)
  await walkTo(-34,-8)
  await lookAt(-34,-16,0.13)
  await capture('07-xf-stair')
  await walkTo(-34,-16)
  await checkpoint('xf-floor-two',null,2,'sheltered')
  assert.ok(Math.abs((await state()).groundHeight - 4.6) < 0.005)
  stage = 'west second floor classroom and closed central boundary'
  await walkTo(-42.55,-16)
  await walkTo(-42.55,-5)
  await walkTo(-22,-5)
  await blocked('xf-second-floor-wall',-Math.PI/2,1.8)
  assert.ok(report.contacts['xf-second-floor-wall'].held.x < -20.29, 'Second-level wing may not open into the void')
  await walkTo(-48.6,-5)
  await walkTo(-48.6,18)
  await tourRoom('studio',-55,-59,'07b-xf-upper-classroom',2)
  await walkTo(-48.6,18)
  await walkTo(-48.6,-5)
  await walkTo(-42.55,-5)
  await walkTo(-42.55,-16)
  await walkTo(-38,-16)
  await walkTo(-38,-6)
  await walkTo(-38,-5)
  await checkpoint('xf-floor-three',null,3,'sheltered')
  assert.ok(Math.abs((await state()).groundHeight - 8.76) < 0.005)
  stage = 'walk west to east across the real third-floor connector'
  await lookAt(34,-5,0)
  await capture('08-xf-to-df')
  await walkTo(0,-5)
  await checkpoint('centre-floor-three','bridge',3,'sheltered')
  const indoor=await soundProbe('bridge')
  assert.ok(indoor.medianRms>0 && indoor.medianRms<sheltered.medianRms && indoor.cutoffHz<sheltered.cutoffHz)
  await lookAt(40,-5,0.02)
  await capture('09-third-floor-link')
  await walkTo(38,-5)
  await checkpoint('df-floor-three',null,3,'sheltered')
  stage = 'descend separate east stairs and enter both east rooms'
  await walkTo(38,-6)
  await walkTo(38,-16)
  await checkpoint('df-floor-two',null,2,'sheltered')
  await walkTo(34,-16)
  await walkTo(34,-6)
  await walkTo(34,-5)
  await checkpoint('df-floor-one',null,1,'sheltered')
  await walkTo(48.6,-5)
  await walkTo(48.6,18)
  await tourRoom('seminar',55,59,'10-df-seminar')
  await tourRoom('dfWC',65,67,'11-df-washroom')
  await walkTo(48.6,18)
  await walkTo(48.6,-5)
  await walkTo(0,-5)
  await walkTo(0,16)
  await checkpoint('plaza-return','outside',null,'exposed')
  await face(0,0.14)
  await capture('12-return')
  const observation = await finishObservation()
  assert.ok(observation.southRoofEdge.some(s => s.direction === -1) && observation.southRoofEdge.some(s => s.direction === 1),
    'Cross the southern roof edge in both directions')
  assert.ok(observation.southRoofEdge.every(s => s.shelter === 'sheltered'),
    'The physical southern soffit covers the final 0.6 metres inside the mouth')
  const bridge = observation.trace.filter(s=>s.room==='bridge')
  assert.ok(bridge.length > 40 && bridge.every(s=>s.floor===3 && Math.abs(s.y - (8.76+1.65)) < .015)
    && bridge[0].x < -19 && bridge.at(-1).x > 19, 'Traverse the continuous upper floor across the full tunnel width')
  assert.ok(observation.pathMetres > 300 && observation.maxExcessTravel < .005, 'Continuous keyboard walk within the elapsed frame time')
  assert.ok(observation.maxFrameRise <= 0.25 && observation.maxEyeError < 0.005, 'Sub-step heights and consistent eye level')
  for (const wing of [-1,1]) {
    const heights = new Set(observation.steps.filter(s=>s.wing===wing).map(s=>s.height))
    assert.ok(heights.size >= 40, 'Two independently climbed flights per wing, wing '+wing+' had '+heights.size+' heights')
  }
}

await mkdir(output, { recursive: true })
try {
  server = await preview({ root, logLevel: 'error', build: { outDir: dist }, preview: { host: '127.0.0.1', port: 0 } })
  const url = 'http://127.0.0.1:' + server.httpServer.address().port
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
    ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {channel:'msedge'})})
  report.browser = browser.version()
  page = await browser.newPage({ viewport: { width: 1280, height: 840 }, deviceScaleFactor: 1 })
  report.pointer=values['virtual-pointer']?'simulated DOM grant and relative mouse input':'native browser request'
  if(values['virtual-pointer'])await useVirtualPointer(page)
  page.on('console', msg => {
    if (msg.type() === 'error') report.errors.push(msg.text())
    if (msg.type() === 'warning') report.warnings.push(msg.text())
  })
  page.on('pageerror', err => report.errors.push(err.message))
  page.on('requestfailed', r => report.errors.push(r.url() + ' ' + r.failure()?.errorText))
  page.on('response', r => {
    if (r.status() >= 400) report.errors.push(r.status() + ' ' + r.url())
    const path = new URL(r.url()).pathname
    if (path.startsWith('/assets/') && path.endsWith('.js')) report.loadedScripts.push(path)
  })
  stage = 'start actual keyboard/mouse walkthrough'
  assert.equal((await page.goto(url + '/?verify=1')).status(), 200)
  await page.locator('#walk:enabled').waitFor()
  report.navigationToWalkReadyMs = await page.evaluate(() => Math.round(performance.now()))
  if (values['profile-xf']) await profileWestApproach()
  else await walkthrough()
  assert.deepEqual(report.errors, [])
  const files = {}
  assert.ok(report.loadedScripts.length > 0, 'The production entry must load bundled modules')
  for (const path of ['index.html', ...new Set(report.loadedScripts.map(s => s.slice(1)))]) {
    files[path] = createHash('sha256').update(await readFile(join(dist, path))).digest('hex')
  }
  await writeFile(join(output, 'production.json'), JSON.stringify({ command: 'pnpm build', files }, null, 2) + '\n')
  report.passed = true
} catch (error) {
  report.failure = { stage, message: String(error) }
  if (page && !page.isClosed()) {
    try {
      report.lastPose = pose(await state())
      await finishObservation()
      await page.screenshot({ path: join(output, 'failure.png'), timeout: 4000 })
    } catch {}
  }
  process.exitCode = 1
} finally {
  await Promise.allSettled([browser?.close(), server?.close()])
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ output, passed: report.passed, stage, failure: report.failure, lastPose: report.lastPose }))
}
