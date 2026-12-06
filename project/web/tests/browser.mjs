import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const {values} = parseArgs({options:{dist:{type:'string',default:'dist'}, out:{type:'string',default:'test-results/asset-pipeline'}}})
const output = resolve(root, values.out)
const modelPath = '/models/neutral-building.glb'
const viewport = { width: 1280, height: 720 }
const report = {
  date: new Date().toISOString(), viewport, deviceScaleFactor: 1, headless: true,
  passed: false, states: {}, checks: [], screenshots: [],
  consoleErrors: [], warnings: [], pageErrors: [], failedRequests: [], httpErrors: [],
}
let server
let browser
let page
let stage = 'start production preview'

async function loadScene(url, sourceHash) {
  const [model, document] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === modelPath),
    page.goto(url),
  ])
  assert.equal(document?.status(), 200)
  assert.equal(model.status(), 200, 'GLB HTTP response')
  const bytes = await model.body()
  assert.ok(bytes.length > 12, 'GLB header and payload')
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  assert.equal(bytes.readUInt32LE(4), 2, 'glTF version')
  assert.equal(bytes.readUInt32LE(8), bytes.length, 'GLB length matches the response body')
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  assert.equal(sha256, sourceHash, 'Served GLB matches the Blender export in public/models')
  await page.locator('#start:enabled').waitFor()
  return { path: modelPath, status: model.status(), bytes: bytes.length, sha256 }
}

function near(value, expected, label, tolerance = 0.001) {
  assert.ok(Number.isFinite(value) && Math.abs(value - expected) < tolerance,
    label + ' expected ' + expected + ', received ' + value)
}

function checkVector(value, expected, label, tolerance) {
  assert.equal(value.length, expected.length, label)
  expected.forEach((component, index) => near(value[index], component, label + '[' + index + ']', tolerance))
}

function checkAsset({ bounds, nodes }) {
  checkVector(bounds.min, [-1.5, 0, -1], 'World-space minimum in meters')
  checkVector(bounds.max, [1.5, 2.8, 1], 'World-space maximum in meters')
  const materials = {
    Body: ['WallPlaster', [0.52, 0.59, 0.51], 0.82, 0],
    FrontDoor: ['DoorBlue', [0.035, 0.19, 0.28], 0.45, 0],
    EastPanel: ['EastAmber', [0.81, 0.30, 0.055], 0.55, 0],
    Roof: ['RoofGraphite', [0.10, 0.14, 0.14], 0.48, 0.25],
    DoorFrame: ['DarkFrame', [0.044, 0.068, 0.070], 0.61, 0],
    WindowGlass: ['SmokedGlass', [0.14, 0.27, 0.29], 0.20, 0],
    Plinth: ['CastConcrete', [0.31, 0.34, 0.32], 0.88, 0],
    DoorPull: ['LightHardware', [0.62, 0.68, 0.65], 0.44, 0],
  }
  for (const [mesh, [name, color, roughness, metalness]] of Object.entries(materials)) {
    assert.ok(nodes[mesh], 'Missing mesh ' + mesh)
    const material = nodes[mesh].material
    assert.equal(material.name, name, mesh + ' material')
    checkVector(material.color, color, name + ' linear RGB')
    near(material.roughness, roughness, name + ' roughness')
    near(material.metalness, metalness, name + ' metalness')
  }
  checkVector(nodes.FrontDoor.center, [-0.55, 1.165, 0.887], 'Front door (-X offset, +Z facade)', 0.02)
  checkVector(nodes.EastPanel.center, [1.440, 1.51, -0.03], 'East panel (+X facade)', 0.02)
  checkVector(nodes.Roof.center, [0, 2.71, 0], 'Roof (+Y up)', 0.02)
}

async function record(name) {
  const state = await page.evaluate(() => window.__imuTest.snapshot())
  report.states[name] = state
  assert.ok(Math.abs(state.y - 1.65) < 0.001, 'Eye height at ' + name)
  return state
}

async function frames(count) {
  const start = await page.evaluate(() => window.__imuTest.snapshot().frames)
  await page.waitForFunction(end => window.__imuTest.snapshot().frames >= end, start + count)
}

async function move(key, axis, target, sign) {
  await page.keyboard.down(key)
  try {
    await page.waitForFunction(({ axis, target, sign }) =>
      (window.__imuTest.snapshot()[axis] - target) * sign >= 0, { axis, target, sign })
  } finally {
    await page.keyboard.up(key)
  }
}

async function pressAgainst(key, axis, target, name) {
  await page.keyboard.down(key)
  try {
    await page.waitForFunction(({ axis, target }) =>
      Math.abs(window.__imuTest.snapshot()[axis] - target) < 0.001, { axis, target })
    await frames(12)
    const stopped = await record(name)
    assert.ok(Math.abs(stopped[axis] - target) < 0.001, 'Collision at ' + name)
  } finally {
    await page.keyboard.up(key)
  }
}

async function screenshot(name) {
  const png = await page.screenshot({ path: join(output, name) })
  report.screenshots.push(name)
  // Decode the actual PNG. Sample the rendered scene away from the HUD and the crosshair.
  return page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + base64)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = 60
    canvas.height = 36
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(bitmap, bitmap.width * 0.20, bitmap.height * 0.33,
      bitmap.width * 0.60, bitmap.height * 0.46, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
  }, png.toString('base64'))
}

function checkScenePixels(before, after) {
  const colors = [new Set(), new Set()]
  let changed = 0
  for (let i = 0; i < before.length; i += 4) {
    for (const [index, image] of [before, after].entries()) {
      colors[index].add((image[i] >> 4) * 256 + (image[i + 1] >> 4) * 16 + (image[i + 2] >> 4))
    }
    if (Math.max(...[0, 1, 2].map(c => Math.abs(before[i + c] - after[i + c]))) > 10) changed++
  }
  const changedFraction = changed / (before.length / 4)
  report.pixels = { quantizedColors: colors.map(set => set.size), changedFraction, sampleSize: [60, 36] }
  assert.ok(colors.every(set => set.size >= 4), 'Rendered scenes need multiple distinct colors')
  assert.ok(changedFraction > 0.05, 'Moving the camera must change visible scene pixels')
}

function checkVisibleMarkers(pixels) {
  let blue = 0
  let amber = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]]
    if (g - r > 20 && b - r > 30 && b >= g) blue++
    if (r - g > 25 && g - b > 15) amber++
  }
  report.markerPixelCounts = { blue, amber, sampleSize: [60, 36] }
  assert.ok(blue >= 3 && amber >= 3, 'Blue door and amber east panel both visible in oblique screenshot')
}

async function measureFrames(condition) {
  const { durations, renderedFrames, width, height } = await page.evaluate(async () => {
    const samples = []
    const read = () => window.__imuTest.snapshot().frames
    const nextTime = () => new Promise(resolve => requestAnimationFrame(resolve))
    let previous = await nextTime()
    const first = read()
    for (let i = 0; i < 120; i++) {
      const time = await nextTime()
      samples.push(time - previous)
      previous = time
    }
    const canvas = document.querySelector('#scene')
    return { durations: samples, renderedFrames: read() - first, width: canvas.width, height: canvas.height }
  })
  const sorted = [...durations].sort((a, b) => a - b)
  const elapsedMs = durations.reduce((sum, value) => sum + value, 0)
  assert.ok(renderedFrames > 0 && elapsedMs > 0, 'No rendered frames during sample')
  return {
    condition, canvasPixels: [width, height], durationsMs: durations,
    renderedFrames, elapsedMs, fps: renderedFrames * 1000 / elapsedMs,
    medianMs: sorted[Math.ceil(sorted.length / 2) - 1],
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1], worstMs: sorted.at(-1),
  }
}

try {
  await mkdir(output, { recursive: true })
  server = await preview({ root, logLevel: 'error', build:{outDir:resolve(root, values.dist)}, preview: { host: '127.0.0.1', port: 0 } })
  const { port } = server.httpServer.address()
  stage = 'launch isolated Edge/Chromium'
  const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH
  report.browserSelection = executablePath || 'msedge'
  browser = await chromium.launch(executablePath ? { executablePath, headless: true } : { channel: 'msedge', headless: true })
  report.browserVersion = browser.version()
  page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.setDefaultTimeout(15000)
  page.on('console', msg => {
    if (msg.type() === 'error') report.consoleErrors.push(msg.text())
    if (msg.type() === 'warning') report.warnings.push(msg.text())
  })
  page.on('pageerror', error => report.pageErrors.push(error.message))
  page.on('requestfailed', req => report.failedRequests.push({ url: req.url(), error: req.failure()?.errorText }))
  page.on('response', res => {
    if (res.status() >= 400) report.httpErrors.push({ url: res.url(), status: res.status() })
  })

  stage = 'load the exported GLB through the ordinary production entry'
  const entry = 'http://127.0.0.1:' + port + '/yard.html'
  const modelBytes = await readFile(join(root, 'public', 'models', 'neutral-building.glb'))
  const sourceHash = createHash('sha256').update(modelBytes).digest('hex')
  const ordinary = await loadScene(entry, sourceHash)
  report.assetRequests = { ordinary }
  assert.equal(await page.evaluate(() => '__imuTest' in window), false, 'Test API is opt-in')
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const before = await screenshot('01-entry.png')
  report.checks.push(stage)

  stage = 'check loaded Three.js bounds, orientation, and PBR materials'
  report.assetRequests.instrumented = await loadScene(entry + '?test=1', sourceHash)
  await page.waitForFunction(() => window.__imuTest?.snapshot().frames >= 3)
  report.asset = await page.evaluate(() => window.__imuTest.asset())
  checkAsset(report.asset)
  const initial = await record('initial')
  assert.deepEqual([initial.x, initial.z, initial.yaw], [0, 6, 0])
  assert.match(initial.glVersion, /WebGL 2/i)
  assert.ok(initial.drawCalls > 0 && initial.triangles > 0)
  report.rendererType = /swiftshader|llvmpipe|software|basic render|warp/i.test(initial.renderer)
    ? 'software' : /nvidia|amd|radeon|intel|apple|adreno|mali/i.test(initial.renderer) ? 'hardware' : 'unidentified'
  report.checks.push(stage)

  stage = 'WASD, obstacle contact, walk around obstacle, yard boundary, stationary eye height'
  await page.locator('#start').click()
  await frames(5)
  const entered = await record('entered')
  await move('w', 'z', 5, -1)
  await record('walkForward')
  await pressAgainst('w', 'z', 1.3, 'obstacleFace')
  await move('s', 'z', 2.5, 1)
  await record('walkBackward')
  await move('a', 'x', -1, -1)
  await record('strafeLeft')
  await move('d', 'x', 2, 1)
  const beforeWalkingSample = await record('strafeRight')
  await page.keyboard.down('w')
  try {
    report.walkingPerformance = await measureFrames('holding W along the east side of the obstacle')
  } finally {
    await page.keyboard.up('w')
  }
  const afterWalkingSample = await record('afterWalkingSample')
  assert.ok(afterWalkingSample.z < beforeWalkingSample.z - 0.1, 'Camera moved during frame sampling')
  // Stay outside the east face and pass the far face without moving the camera directly.
  await move('w', 'z', -1.5, -1)
  const pastBox = await record('pastObstacle')
  assert.ok(pastBox.x > 1.8 && pastBox.z < -1.3, 'Walk past the outside of the box')
  await move('s', 'z', 2.5, 1)
  await pressAgainst('d', 'x', 8.7, 'yardEastEdge')
  const released = await record('keysReleased')
  await frames(12)
  const still = await record('stationary')
  assert.deepEqual([released.x, released.z, released.yaw], [still.x, still.z, still.yaw])
  report.checks.push(stage)

  stage = 'view front door and east panel together by walking and turning'
  await move('a', 'x', 3.5, -1)
  await move('s', 'z', 4.3, 1)
  const approach = await record('approachBuilding')
  await move('ArrowLeft', 'yaw', Math.atan2(approach.x, approach.z), 1)
  const oblique = await record('obliqueBuilding')
  checkVisibleMarkers(await screenshot('02-front-east.png'))
  report.checks.push(stage)

  stage = 'keyboard turn and rendered pixel change'
  await move('ArrowLeft', 'yaw', oblique.yaw + 0.65, 1)
  const left = await record('turnedLeft')
  await move('ArrowRight', 'yaw', left.yaw - 0.25, -1)
  await record('turnedRight')
  checkScenePixels(before, await screenshot('03-walk-and-turn.png'))
  report.checks.push(stage)

  stage = 'mouse look, Escape, pause and re-entry'
  const prior = await record('beforeMouse')
  if (!prior.locked) {
    await page.mouse.move(680, 360)
    await page.mouse.down()
  }
  await page.mouse.move(780, 405, { steps: 5 })
  if (!prior.locked) await page.mouse.up()
  const looked = await record('mouseLook')
  assert.ok(Math.abs(looked.yaw - prior.yaw) > 0.01 || Math.abs(looked.pitch - prior.pitch) > 0.01, 'Mouse look')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.pointerLockElement && !document.body.classList.contains('walking'))
  const paused = await record('paused')
  await page.keyboard.down('w')
  await frames(8)
  await page.keyboard.up('w')
  const pausedInput = await record('pausedInput')
  assert.deepEqual([pausedInput.x, pausedInput.z], [paused.x, paused.z])
  await page.locator('#start').click()
  await page.waitForFunction(() => document.body.classList.contains('walking'))
  if (entered.locked) await page.waitForFunction(() => window.__imuTest.snapshot().locked)
  await frames(4)
  const resumed = await record('resumed')
  report.pointerLock = { initial: entered.locked, afterEscape: paused.locked, resumed: resumed.locked }
  await page.keyboard.down('s')
  try {
    await page.waitForFunction(({ x, z }) => {
      const current = window.__imuTest.snapshot()
      return Math.hypot(current.x - x, current.z - z) > 0.1
    }, resumed)
  } finally {
    await page.keyboard.up('s')
  }
  await record('resumedMotion')
  report.checks.push(stage)

  stage = 'sample frame times and check browser errors'
  report.performance = await measureFrames('stationary after interaction')
  assert.equal(report.pageErrors.length + report.consoleErrors.length +
    report.failedRequests.length + report.httpErrors.length, 0, 'Browser/network errors; see report.json')
  report.checks.push(stage)

  stage = 'display a loading error for a missing GLB'
  const missingPage = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  try {
    await missingPage.route(new URL(modelPath, entry).href, route =>
      route.fulfill({ status: 404, contentType: 'text/plain', body: 'Missing test model' }))
    const [missingResponse] = await Promise.all([
      missingPage.waitForResponse(response => new URL(response.url()).pathname === modelPath),
      missingPage.goto(entry),
    ])
    assert.equal(missingResponse.status(), 404)
    const alert = missingPage.getByRole('alert')
    await alert.waitFor({ state: 'visible' })
    report.missingAsset = { status: missingResponse.status(), message: await alert.innerText() }
    assert.match(report.missingAsset.message, /模型|GLB/i)
    assert.ok(await missingPage.locator('#start').isDisabled(), 'A missing model prevents entering the scene')
  } finally {
    await missingPage.close()
  }
  report.checks.push(stage)
  report.passed = true
} catch (error) {
  report.failure = { stage, message: error.message }
  if (page) {
    try {
      await page.screenshot({ path: join(output, 'failure.png'), timeout: 3000 })
      report.screenshots.push('failure.png')
    } catch { /* The page can already have closed. */ }
  }
  process.exitCode = 1
} finally {
  await Promise.allSettled([browser?.close(), server?.close()])
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ passed: report.passed, failure: report.failure, output }))
}
