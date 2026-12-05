import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

// node tests/campus-tour.e2e.mjs <Windows EXE or localhost URL> <evidence directory>
const [target, evidence] = process.argv.slice(2)
assert.ok(target && evidence, 'Supply the Windows EXE or localhost URL and an evidence directory')
await mkdir(evidence, { recursive: true })
const temp = await mkdtemp(path.join(os.tmpdir(), 'rainline-tour-e2e-'))
const marker = path.join(temp, 'address.txt')
let launched, exitPromise, browser
const browserErrors = []
const events = []
const event = (name, detail) => {
  events.push({ name, detail })
  console.log(name, JSON.stringify(detail))
}

try {
  let address = target
  if (!/^https?:\/\//.test(target)) {
    launched = spawn(path.resolve(target), ['--serve-url-file', marker], { windowsHide: true, stdio: 'ignore' })
    exitPromise = new Promise((resolve, reject) => {
      launched.once('error', reject)
      launched.once('exit', resolve)
    })
    const deadline = Date.now() + 45000
    while (!existsSync(marker) && Date.now() < deadline && launched.exitCode === null) await delay(100)
    address = (await readFile(marker, 'utf8')).trim()
  }
  const url = new URL(address)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname), 'The tour must run locally')
  url.searchParams.set('verify','1')
  const installRoots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
  const binaries = [process.env.CHROMIUM_PATH, ...installRoots.flatMap(root => [
    path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ]), '/usr/bin/chromium']
  const executablePath = binaries.find(candidate => candidate && existsSync(candidate))
  assert.ok(executablePath, 'Set CHROMIUM_PATH to an installed Chromium browser')
  browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: {width: 1440, height: 810}, deviceScaleFactor: 1 })
  page.on('pageerror', error => browserErrors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 400) browserErrors.push(response.status() + ' ' + new URL(response.url()).pathname)
  })
  const response = await page.goto(url.toString(), {waitUntil:'domcontentloaded', timeout: 90000})
  assert.equal(response.status(), 200)
  event('entry', { title: await page.title(), startButtons: await page.locator('#start-tour').count() })
  assert.equal(await page.locator('#start-tour').count(), 1, 'The production page must offer the campus tour')
  await page.waitForFunction(() => window.__campusTour?.snapshot().ready, null, { timeout: 120000 })
  const snapshot = () => page.evaluate(() => window.__campusTour.snapshot())
  const waitForPlay = () => page.waitForFunction(() => !window.__campusTour.snapshot().paused)
  const visibleText = () => page.locator('body').innerText()
  const screenshot = name => page.screenshot({ path: path.join(evidence, name + '.png'), timeout: 90000 })
  const start = page.locator('#start-tour')
  const stop = page.locator('#tour-stop')
  await screenshot('01-menu')
  await stop.selectOption('plaza')
  await start.click()
  await waitForPlay()
  const initial = await snapshot()
  assert.ok(initial.nearestRobot, 'A patrol vehicle must be nearby')
  const cartId = initial.nearestRobot.id
  const vehicle = state => state.robots.find(robot => robot.id === cartId)
  const pausedBefore = vehicle(initial).paused
  await page.keyboard.press('e')
  await page.waitForFunction(({cartId, pausedBefore}) =>
    window.__campusTour.snapshot().robots.find(robot => robot.id === cartId)?.paused !== pausedBefore,
    {cartId, pausedBefore})
  const held = await snapshot()
  event('vehicleInteraction', {id:cartId, before:pausedBefore, after:vehicle(held).paused, feedback:held.message})
  await screenshot('02-plaza-vehicle')
  // Step back in the same view for a picture of the building and the complete parked vehicle.
  await page.keyboard.down('Shift')
  await page.keyboard.down('s')
  try {
    await page.waitForFunction(origin => {
      const pos = window.__campusTour.snapshot().position
      return Math.hypot(pos.x - origin.x, pos.z - origin.z) > 7
    }, held.position, {timeout: 75000})
  } finally { await page.keyboard.up('s'); await page.keyboard.up('Shift') }
  await screenshot('02b-plaza-overview')
  await page.keyboard.down('Shift')
  await page.keyboard.down('w')
  try {
    await page.waitForFunction(origin => {
      const pos = window.__campusTour.snapshot().position
      return Math.hypot(pos.x - origin.x, pos.z - origin.z) < .55
    }, held.position, {timeout: 75000})
  } finally { await page.keyboard.up('w'); await page.keyboard.up('Shift') }
  await page.keyboard.press('e')
  await page.waitForFunction(({cartId, pausedBefore}) =>
    window.__campusTour.snapshot().robots.find(robot => robot.id === cartId)?.paused === pausedBefore,
    {cartId, pausedBefore})
  const beforeMove = await snapshot()
  await page.keyboard.down('s')
  try {
    await page.waitForFunction(({x,z}) => {
      const p = window.__campusTour.snapshot().position
      return Math.hypot(p.x - x, p.z - z) > .35
    }, beforeMove.position, {timeout: 20000})
  } finally { await page.keyboard.up('s') }
  event('movement', {before:beforeMove.position, after:(await snapshot()).position})
  const heading = (await snapshot()).yaw
  await page.keyboard.down('ArrowLeft')
  try {
    await page.waitForFunction(before => Math.abs(window.__campusTour.snapshot().yaw - before) > .04,
      heading, {timeout: 20000})
  } finally { await page.keyboard.up('ArrowLeft') }
  event('turn', {before:heading, after:(await snapshot()).yaw})
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => window.__campusTour.snapshot().paused)
  const paused = await snapshot()
  await page.keyboard.down('w')
  await delay(250)
  await page.keyboard.up('w')
  assert.deepEqual((await snapshot()).position, paused.position, 'Movement must stop in the pause menu')
  await start.click()
  await waitForPlay()
  const resumed = await snapshot()
  assert.ok(Math.hypot(resumed.position.x - paused.position.x, resumed.position.z - paused.position.z) < .15,
    'Resuming must preserve the player location')
  event('pauseResume', {paused:paused.paused, resumed:resumed.paused})
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => window.__campusTour.snapshot().paused)
  await stop.selectOption('lecture')
  await start.click()
  await waitForPlay()
  const doorway = await snapshot()
  assert.ok(doorway.doors.length, 'The classroom station must contain an interactive door')
  await page.keyboard.press('e')
  await page.waitForFunction(before => window.__campusTour.snapshot().doors.some((door) =>
    before.find(item => item.id === door.id)?.open !== door.open), doorway.doors)
  const opened = await snapshot()
  const door = opened.doors.find(door => doorway.doors.find(item => item.id === door.id)?.open !== door.open)
  await screenshot('03-classroom-door')
  await page.keyboard.press('e')
  await page.waitForFunction(({id,open}) => window.__campusTour.snapshot().doors.find(door => door.id === id)?.open !== open, door)
  const closed = await snapshot()
  assert.deepEqual(closed.doors, doorway.doors)
  event('doorInteraction', {id:door.id, before:!door.open, after:door.open, restored:true})
  assert.doesNotMatch(await visibleText(), /击杀数|剩余弹药|开火|攻击目标|弹匣/)
  assert.deepEqual(browserErrors, [])
  event('result','passed')
} catch (error) {
  event('failure', error.message)
  process.exitCode = 1
} finally {
  await browser?.close()
  await rm(marker, { force: true })
  if (exitPromise && launched.exitCode === null) {
    const exit = await Promise.race([exitPromise, delay(1500, 'timeout', {ref:false})])
    if (exit === 'timeout') launched.kill()
  }
  await rm(temp, {recursive:true, force:true})
  await writeFile(path.join(evidence, 'result.json'), JSON.stringify({ events, browserErrors }, null, 2))
}
