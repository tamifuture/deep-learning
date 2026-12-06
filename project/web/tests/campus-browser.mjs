import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const { values: args } = parseArgs({ options: {
  out: { type: 'string' }, dist:{type:'string',default:'dist'}, port: { type: 'string' }, 'captures-only': { type: 'boolean' },
} })
const output = args.out ? resolve(args.out) : join(root, 'test-results', 'campus')
const port = Number(args.port ?? 0)
assert.ok(Number.isInteger(port) && port >= 0 && port <= 65535, 'Invalid preview port')
const views = [
  { id: 'front', width: 1400, height: 750, reference: 'R002', originalSize: [2204, 1181] },
  { id: 'shore', width: 1000, height: 750, reference: 'R005', originalSize: [800, 600] },
  { id: 'long', width: 1496, height: 787, reference: 'R007', originalSize: [1496, 787] },
  { id: 'detail', width: 1005, height: 753, reference: 'R001', originalSize: [670, 502] },
]
const report = {
  date: new Date().toISOString(), passed: false, capturesOnly: Boolean(args['captures-only']),
  views: {}, walk: {}, pixelDifferences: {}, deviceScaleFactor: 1,
  consoleErrors: [], pageErrors: [], warnings: [], failedRequests: [], httpErrors: [],
}
let server, browser, page, entry
let stage = 'start preview'

async function snapshot() {
  return page.evaluate(() => window.__campus.snapshot())
}

async function openScene(search) {
  const response = await page.goto(entry + search)
  assert.equal(response?.status(), 200, 'Scene document must be served')
  await page.waitForFunction(() => window.__campus?.snapshot().frames >= 3)
}

async function renderedFrames(count) {
  const initial = await snapshot()
  await page.waitForFunction(end => window.__campus.snapshot().frames >= end, initial.frames + count)
}

async function screenshot(name) {
  const bytes = await page.locator('canvas').first().screenshot({ path: join(output, name) })
  const sample = await page.evaluate(async ({ base64, detail }) => {
    const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = 96
    canvas.height = 64
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const size = [image.width, image.height]
    const rgba = Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
    const skyline = []
    if (detail) {
      // Independently sample the screenshot itself. R001 has open sky at the left.
      // A tree, flag or piece of trim can be the first edge. Inspect the PNG before attributing drift.
      canvas.width = image.width
      canvas.height = image.height
      ctx.drawImage(image, 0, 0)
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      const probes = [[370, 143], [400, 128], [425, 105], [450, 76], [500, 53], [525, 44], [545, 37]]
      for (const [refX, refY] of probes) {
        const x = Math.floor(refX * image.width / 670)
        const skyX = Math.floor(image.width * 0.035)
        let consecutive = 0, firstY = null
        for (let y = 0; y < image.height * 0.55; y++) {
          const i = 4 * (y * image.width + x), sky = 4 * (y * image.width + skyX)
          const contrast = Math.max(...[0, 1, 2].map(c => Math.abs(pixels[i + c] - pixels[sky + c])))
          consecutive = contrast >= 20 ? consecutive + 1 : 0
          if (consecutive === 4) { firstY = y - 3; break }
        }
        skyline.push({ referenceXY: [refX, refY], screenshotXY: [x, firstY],
          deltaHeightFraction: firstY === null ? null : firstY / image.height - refY / 502 })
      }
    }
    image.close()
    return { size, rgba, skyline }
  }, { base64: bytes.toString('base64'), detail: name === 'detail.png' })
  const colors = new Set()
  let edges = 0
  for (let i = 0; i < sample.rgba.length; i += 4) {
    const [r, g, b] = sample.rgba.slice(i, i + 3)
    colors.add((r >> 4) * 256 + (g >> 4) * 16 + (b >> 4))
    if ((i / 4) % 96 > 0 && Math.abs(r - sample.rgba[i - 4]) > 12) edges++
  }
  assert.ok(colors.size >= 7 && edges >= 35, 'Nonblank geometric content in ' + name)
  return {
    rgba: sample.rgba, skyline: sample.skyline, details: { name, size: sample.size, bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'), quantizedColors: colors.size, horizontalEdges: edges },
  }
}

function compareFrames(a, b) {
  let changed = 0
  for (let i = 0; i < a.length; i += 4) {
    if (Math.max(...[0, 1, 2].map(c => Math.abs(a[i + c] - b[i + c]))) > 12) changed++
  }
  return changed / (a.length / 4)
}

function frontProjection(state) {
  const { crownLeft, crownRight, crownWestEdge, crownEastEdge } = state.landmarks
  for (const point of [crownLeft, crownRight, crownWestEdge, crownEastEdge]) {
    assert.ok(point?.visible && Number.isFinite(point.x) && Number.isFinite(point.y),
      'Front view must frame all four crown landmarks')
  }
  const axisSpanPx = Math.abs(crownRight.x - crownLeft.x)
  const crownSpanPx = Math.abs(crownEastEdge.x - crownWestEdge.x)
  assert.ok(axisSpanPx > crownSpanPx && crownSpanPx > 5, 'Front crown landmarks must resolve in the screenshot')
  // R002 uses top-left pixel coordinates. Frame residuals depend on both camera and building.
  const source = { size: [2204, 1181], leftTip: [897, 407], rightTip: [1340, 410], centralEdges: [[1064, 420], [1173, 420]] }
  const modelRatio = axisSpanPx / crownSpanPx
  const sourceRatio = (1340 - 897) / (1173 - 1064)
  return { source, sourceRatio, axisSpanPx, crownSpanPx, modelRatio, ratioResidual: modelRatio - sourceRatio,
    referenceUncertainty: 0.2, modelTipMidpointUV: [(crownLeft.x + crownRight.x) / (2 * state.width),
      (crownLeft.y + crownRight.y) / (2 * state.height)],
    sourceTipMidpointUV: [(897 + 1340) / (2 * 2204), (407 + 410) / (2 * 1181)] }
}

async function movePast(key, axis, goal, sign) {
  await page.keyboard.down(key)
  try {
    await page.waitForFunction(({ axis, goal, sign }) =>
      (window.__campus.snapshot().position[axis] - goal) * sign >= 0, { axis, goal, sign })
    return await snapshot()
  } finally {
    await page.keyboard.up(key)
  }
}

async function approachEntrance(start) {
  await page.keyboard.down('w')
  try {
    return await page.evaluate(async start => {
      const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))
      const deadline = performance.now() + 65000
      const trace = []
      let lastHeight = -Infinity, previous = start
      let maxEyeError = 0
      while (performance.now() < deadline) {
        await nextFrame()
        const s = window.__campus.snapshot()
        maxEyeError = Math.max(maxEyeError, Math.abs(s.position.y - s.groundHeight - 1.65))
        if (Math.abs(s.groundHeight - lastHeight) > 0.01) {
          trace.push({ frame: s.frames, z: s.position.z, groundHeight: s.groundHeight, eyeY: s.position.y })
          lastHeight = s.groundHeight
        }
        if (s.position.z <= -3) {
          return { trace, entered: s, maxEyeError }
        }
        previous = s
      }
      throw new Error('W did not pass the south opening into the wind passage. Last pose ' +
        JSON.stringify({ position: previous.position, groundHeight: previous.groundHeight, trace }))
    }, start)
  } finally {
    await page.keyboard.up('w')
  }
}

async function frameSample() {
  return await page.evaluate(async () => {
    const read = () => window.__campus.snapshot().frames
    const next = () => new Promise(resolve => requestAnimationFrame(resolve))
    const intervalsMs = []
    let previous = await next()
    const start = read()
    for (let i = 0; i < 60; i++) {
      const now = await next()
      intervalsMs.push(now - previous)
      previous = now
    }
    const frames = read() - start
    const sorted = [...intervalsMs].sort((a, b) => a - b)
    return { frames, intervalsMs, medianMs: sorted[29], p95Ms: sorted[56],
      fps: frames * 1000 / intervalsMs.reduce((a, b) => a + b, 0) }
  })
}

async function checkWalk() {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openScene('?verify=1&debug=1')
  await page.locator('#walk').click()
  await page.waitForFunction(() => window.__campus.snapshot().mode === 'walk')
  await renderedFrames(4)
  const start = report.walk.start = await snapshot()
  assert.ok(Math.abs(start.position.y - start.groundHeight - 1.65) < 0.001, 'Walk starts at standing eye height')
  report.walk.left = await movePast('a', 'x', start.position.x - 1, -1)
  await movePast('d', 'x', start.position.x, 1)
  await movePast('w', 'z', 13.5, -1)
  await renderedFrames(2)
  report.walk.entranceView = await snapshot()
  report.walk.entranceImage = (await screenshot('entrance.png')).details
  const approach = report.walk.approach = await approachEntrance(await snapshot())
  assert.ok(start.position.z - approach.entered.position.z >= 20, 'Walk from the plaza through the south opening')
  const expectedHeights = [0, 0.15, 0.30, 0.45, 0.60, 0.75, 0.90]
  const observedHeights = approach.trace.map(step => step.groundHeight)
  assert.equal(observedHeights.length, expectedHeights.length, 'Read the initial ground and all six risers')
  expectedHeights.forEach((height, i) =>
    assert.ok(Math.abs(observedHeights[i] - height) < 0.002, 'Expected stair level ' + i))
  assert.ok(approach.maxEyeError < 0.002, 'Maintain a constant eye height above every tread')
  report.walk.retreated = await movePast('s', 'z', start.position.z - 1, 1)
  assert.ok(Math.abs(report.walk.retreated.groundHeight - start.groundHeight) < 0.001, 'Descend from landing to plaza')
  const beforeLook = await snapshot()
  assert.ok(beforeLook.locked, 'Walking requires native pointer lock')
  await page.mouse.move(775, 415, { steps: 6 })
  await renderedFrames(3)
  const looked = report.walk.looked = await snapshot()
  assert.ok(Math.abs(looked.yaw - beforeLook.yaw) > 0.01 || Math.abs(looked.pitch - beforeLook.pitch) > 0.01,
    'Mouse input changes the look direction')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.pointerLockElement)
  const stopped = await snapshot()
  await page.keyboard.down('w')
  try { await renderedFrames(12) } finally { await page.keyboard.up('w') }
  const paused = report.walk.paused = await snapshot()
  assert.deepEqual(paused.position, stopped.position, 'Movement stops on Escape')
  await page.waitForFunction(()=>window.__campus.snapshot().sound.state==='suspended')
  report.walk.suspendedAudio=(await snapshot()).sound
  await page.locator('#walk').click()
  await page.waitForFunction(()=>{
    const sound=window.__campus.snapshot().sound
    return sound.playing && sound.state==='running' && sound.rms>.001
  })
  const resumed=await snapshot()
  assert.deepEqual(resumed.position,paused.position,'Resume from the same point')
  report.walk.resumedAudio=resumed.sound
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>!document.pointerLockElement)
  await page.locator('[data-view="front"]').click()
  await page.waitForFunction(() => window.__campus.snapshot().mode === 'view' && window.__campus.snapshot().view === 'front')
  const returned = report.walk.returned = await snapshot()
  assert.deepEqual(returned.position, report.views.front.camera.position, 'Return to the identical fixed camera')
}

await mkdir(output, { recursive: true })
try {
  server = await preview({ root, logLevel: 'error', build:{outDir:resolve(root,args.dist)}, preview: { host: '127.0.0.1', port, strictPort: true } })
  entry = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
  stage = 'launch browser'
  const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH
  browser = await chromium.launch(executablePath ? { executablePath, headless: true } : { channel: 'msedge', headless: true })
  report.browserVersion = browser.version()
  page = await browser.newPage({ deviceScaleFactor: 1 })
  page.setDefaultTimeout(45000)
  page.on('console', msg => {
    if (msg.type() === 'error') report.consoleErrors.push(msg.text())
    if (msg.type() === 'warning') report.warnings.push(msg.text())
  })
  page.on('pageerror', error => report.pageErrors.push(error.message))
  page.on('requestfailed', request => report.failedRequests.push({ url: request.url(), error: request.failure()?.errorText }))
  page.on('response', response => {
    if (response.status() >= 400) report.httpErrors.push({ url: response.url(), status: response.status() })
  })
  stage = 'ordinary homepage'
  assert.equal((await page.goto(entry))?.status(), 200)
  await page.locator('#walk:enabled').waitFor()
  assert.equal(await page.evaluate(() => '__campus' in window), false, 'Diagnostics are opt-in')
  const samples = {}
  for (const view of views) {
    stage = 'render fixed view ' + view.id
    await page.setViewportSize({ width: view.width, height: view.height })
    await openScene('?view=' + view.id + '&verify=1&capture=1')
    const state = await snapshot()
    assert.equal(state.mode, 'view')
    assert.equal(state.view, view.id)
    assert.ok(state.webgl2 && state.drawCalls > 0 && state.triangles > 0, 'Real WebGL 2 geometry')
    assert.ok(Number.isFinite(state.fov) && state.fov > 0 && state.fov < 150, 'Stored camera field of view')
    const { details, rgba, skyline } = await screenshot(view.id + '.png')
    assert.deepEqual(details.size, [view.width, view.height], 'Capture the complete specified canvas')
    report.views[view.id] = { reference: view.reference, originalSize: view.originalSize,
      screenshot: details, camera: state }
    if (view.id === 'front') report.frontProjection = frontProjection(state)
    if (view.id === 'detail') {
      const rightTip = [state.landmarks.crownLeft, state.landmarks.crownRight]
        .reduce((a, b) => a.x > b.x ? a : b)
      report.detailProjection = {
        source: { id: 'R001', size: [670, 502], rightSmallCrownTipApprox: [573, 16], centralCrownTipApprox: [477, 40] },
        rightTipInFrame: rightTip.visible,
        rightTipUV: [rightTip.x / state.width, rightTip.y / state.height],
        referenceRightTipUV: [573 / 670, 16 / 502],
        centralTipUV: [state.landmarks.crownTip.x / state.width, state.landmarks.crownTip.y / state.height],
        referenceCentralTipUV: [477 / 670, 40 / 502],
        skyline, edgeRule: 'First 4 consecutive pixels differing by >=20 in any RGB channel from same-row left sky. This can include foreground objects.',
      }
    }
    for (const [id, existing] of Object.entries(samples)) {
      const fraction = compareFrames(existing, rgba)
      report.pixelDifferences[id + '/' + view.id] = fraction
      assert.ok(fraction > 0.04, 'Distinct views must produce visibly different images')
    }
    samples[view.id] = rgba
  }
  if (!report.capturesOnly) {
    stage = 'front crown proportion'
    report.frontProjection.regressionTolerance = 0.30
    assert.ok(Math.abs(report.frontProjection.ratioResidual) <= report.frontProjection.regressionTolerance,
      'Projected crown ratio exceeds the R002 regression tolerance')
    stage = 'walk from plaza to steps, collide with door and return to camera'
    await checkWalk()
    stage = 'frame sample'
    report.performance = await frameSample()
    assert.ok(report.performance.frames > 0, 'Rendered frames during performance sample')
  }
  stage = 'browser and network diagnostics'
  assert.equal(report.consoleErrors.length + report.pageErrors.length + report.failedRequests.length + report.httpErrors.length,
    0, 'Console, page, or resource errors; see report.json')
  report.passed = true
} catch (error) {
  report.failure = { stage, message: error.message }
  if (page && !page.isClosed()) {
    try { await page.screenshot({ path: join(output, 'failure.png'), timeout: 4000 }) } catch { /* Browser may have exited */ }
  }
  process.exitCode = 1
} finally {
  await Promise.allSettled([browser?.close(), server?.close()])
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ passed: report.passed, failure: report.failure, output, ratio: report.frontProjection?.modelRatio }))
}
