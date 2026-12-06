import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'
import { views } from '../src/campus/views.ts'

const web = fileURLToPath(new URL('../', import.meta.url))
const { values } = parseArgs({ options: {
  out: { type: 'string' }, dist:{type:'string',default:'dist'}, geometry: { type: 'string' }, 'walk-rear': { type: 'boolean' },
} })
const output = resolve(values.out ?? join(web, 'test-results/calibration'))
const geometry = values.geometry
let dist = resolve(web, values.dist)
if (geometry) {
  assert.match(geometry, /^[a-f0-9]{7,40}$/i, 'Supply a Git commit hash')
  // Only swap the geometry. Both versions run the same renderer, lighting and camera code.
  const prior = new Map()
  for (const name of ['building.ts', 'site.ts', 'site-plan.ts']) {
    prior.set(name, execFileSync('git', ['show', geometry + ':web/src/campus/' + name], { cwd: web, encoding: 'utf8' }))
  }
  dist = join(web, 'test-results', 'geometry-' + geometry)
  await build({ root: web, configFile: false, logLevel: 'warn', build: { outDir: dist },
    plugins: [{ name: 'historical-campus-geometry', enforce: 'pre', load(id) {
      const path = id.replaceAll('\\', '/')
      return path.includes('/src/campus/') ? prior.get(basename(path)) ?? null : null
    } }] })
}
const sizes = { aerial: [1272, 715], rear: [1440, 1078], standard: [1280, 1706] }
const report = { geometry: geometry ?? 'production build', time: new Date().toISOString(), views: {}, errors: [], warnings: [] }
let server, browser, page
await mkdir(output, { recursive: true })
try {
  server = await preview({ root: web, configFile: false, build: { outDir: dist }, logLevel: 'error',
    preview: { host: '127.0.0.1', port: 0 } })
  const address = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
  browser = await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : { channel: 'msedge' })
  report.browser = browser.version()
  page = await browser.newPage({ deviceScaleFactor: 1 })
  page.setDefaultTimeout(45000)
  page.on('pageerror', e => report.errors.push(String(e)))
  page.on('console', e => {
    if (e.type() === 'error') report.errors.push(e.text())
    if (e.type() === 'warning') report.warnings.push(e.text())
  })
  page.on('requestfailed', r => report.errors.push(r.url() + ' ' + r.failure()?.errorText))
  page.on('response', r => { if (r.status() >= 400) report.errors.push(r.status() + ' ' + r.url()) })
  for (const [id, [width, height]] of Object.entries(sizes)) {
    await page.setViewportSize({ width, height })
    assert.equal((await page.goto(address + '?view=' + id + '&capture=1&verify=1')).status(), 200)
    await page.waitForFunction(() => window.__campus?.snapshot().frames >= 3)
    const camera = await page.evaluate(() => window.__campus.snapshot())
    assert.equal(camera.view, id)
    assert.deepEqual([camera.width, camera.height], [width, height])
    assert.ok(camera.webgl2 && camera.drawCalls > 0 && camera.triangles > 100)
    const bytes = await page.locator('#scene').screenshot({ path: join(output, id + '.png') })
    const pixelRange = await page.evaluate(async data => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]))
      const ctx = new OffscreenCanvas(96, 64).getContext('2d')
      ctx.drawImage(bitmap, 0, 0, 96, 64)
      const rgba = ctx.getImageData(0, 0, 96, 64).data
      const red = rgba.filter((_, i) => i % 4 === 0)
      return Math.max(...red) - Math.min(...red)
    }, bytes.toString('base64'))
    assert.ok(pixelRange > 30, 'PNG must contain resolved geometry')
    report.views[id] = { reference: views[id].ref, lens: views[id], camera, pixelRange,
      screenshotSHA256: createHash('sha256').update(bytes).digest('hex') }
  }
  if (values['walk-rear']) {
    await page.setViewportSize({ width: 900, height: 600 })
    await page.goto(address + '?view=rear&verify=1')
    await page.locator('#walk:enabled').click()
    const start = await page.evaluate(() => window.__campus.snapshot().position)
    assert.ok(start.z < -40)
    await page.keyboard.down('w')
    let approach
    try {
      approach = await page.evaluate(() => new Promise((done, fail) => {
        const levels = new Set()
        const startTime = performance.now()
        let maxEyeError = 0
        function sample() {
          const s = window.__campus.snapshot()
          levels.add(Number(s.groundHeight.toFixed(3)))
          maxEyeError = Math.max(maxEyeError, Math.abs(s.position.y - s.groundHeight - 1.65))
          if (s.position.z >= -22) done({ position: s.position, levels: [...levels], maxEyeError })
          else if (performance.now() - startTime > 40000) fail(Error('Could not enter the passage from its rear stairs'))
          else requestAnimationFrame(sample)
        }
        sample()
      }))
    } finally { await page.keyboard.up('w') }
    report.walk = { start, approach }
    assert.ok(approach.position.z >= -22 && approach.position.z < -21.5 && approach.levels.length >= 3 && approach.maxEyeError < 0.002)
    await page.keyboard.down('s')
    try { await page.waitForFunction(z => window.__campus.snapshot().position.z < z - 1, approach.position.z) }
    finally { await page.keyboard.up('s') }
    await page.keyboard.press('Escape')
    await page.locator('[data-view="rear"]').click()
    assert.deepEqual(await page.evaluate(() => window.__campus.snapshot().position), report.views.rear.camera.position)
  }
  assert.deepEqual(report.errors, [])
  report.passed = true
} catch (e) {
  report.passed = false
  report.failure = String(e)
  process.exitCode = 1
} finally {
  await Promise.allSettled([browser?.close(), server?.close()])
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ output, passed: report.passed, failure: report.failure }))
}
