// DF / XF 一楼走廊专用采样入口。复用 seamless-browser.mjs 的本机 Edge 启动、虚拟鼠标、
// snapshot() 记录与 rAF 间隔采样方式，覆盖四个取景、两档帧时间、连续路线、
// 走廊外的反射范围，以及反射刷新与站定/侧移/直走/转身的逐帧对照。
//   node web/tests/df-corridor-sample.mjs <exe> shots|perf|short|route|scope|refresh|motion
//   DF_QUALITY=high|ultra  DF_WING=df|xf  SEAMLESS_EVIDENCE=<输出目录>  DF_WIDTH/DF_HEIGHT=截图视口
// 两翼路线是同一套数值关于 x=0 的镜像：除站位 x 与朝向 yaw 取反外，起点、俯角、
// 采样窗口和步速完全相同，因此旧包与新包的帧时间可直接比较。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile, unlink } from 'node:fs/promises'
import { tmpdir, cpus } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { useVirtualPointer } from './virtual-pointer.mjs'

const [source, selection = 'shots'] = process.argv.slice(2)
assert.ok(source && ['shots', 'perf', 'short', 'route', 'scope', 'refresh', 'motion', 'pair'].includes(selection))
const quality = process.env.DF_QUALITY === 'high' ? 'high' : 'ultra'
const wing = process.env.DF_WING === 'xf' ? 'xf' : 'df'
// 西附站位、朝向与全部路线坐标都是东附关于 x=0 的镜像。
const W = wing === 'xf' ? -1 : 1
const corridorRoom = wing === 'xf' ? 'xfCorridor' : 'dfCorridor'
const out = resolve(process.env.SEAMLESS_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'rainline-df1-')))
// 帧时间取样与短路线统一 1280×720、DPR 1：与 R24 基线同条件，避免 1080p 的填充率把差异压掉。
const size = selection === 'perf' || selection === 'short'
  ? { width: Number(process.env.DF_WIDTH ?? 1280), height: Number(process.env.DF_HEIGHT ?? 720) }
  : { width: Number(process.env.DF_WIDTH ?? 1920), height: Number(process.env.DF_HEIGHT ?? 1080) }
const copyDir = await mkdtemp(join(tmpdir(), 'imu-df1-'))
await mkdir(out, { recursive: true })
console.log('走廊采样输出目录', out, wing, selection, quality, size)

// 四个同机位。at 为站位，aim 为朝向目标的水平点，pitch 为固定俯仰。
// 两版使用同一份数值，因此相机数据可直接逐项比对。
const stations = [
  { file: '01-tunnel-entry.png', at: [16.0, -5.0], aim: [20.4, -5.0], pitch: 0.10, room: 'tunnel' },
  { file: '02-main-corridor.png', at: [22.6, -5.6], aim: [36.0, -3.6], pitch: -0.18, room: corridorRoom },
  { file: '03-glass-corner.png', at: [51.0, 2.6], aim: [44.5, -1.0], pitch: -0.12, room: corridorRoom },
  { file: '04-classroom-door.png', at: [52.6, 17.5], aim: [63.5, 19.4], pitch: -0.07, room: corridorRoom },
].map(spec => ({ ...spec, at: [W * spec.at[0], spec.at[1]], aim: [W * spec.aim[0], spec.aim[1]] }))
// 主廊到教室门外的连续路线。
const corridorLegs = [[21.8, -5], [48.5, -5], [48.5, -1.2], [48.5, 15.6], [48.5, 17.6], [55, 18]]
  .map(([x, z]) => [W * x, z])
// 短路线：从走廊入口朝灯带倒影的地面正常走约 10–15 秒，到玻璃转接廊为止。
// 与 corridorLegs 用的是同一套 travel()/turn() 移动与 rAF 间隔采样，只压缩路线长度。
const shortLegs = [[48.5, -5], [48.5, -1.2]].map(([x, z]) => [W * x, z])
const entryLegs = [[0, -5], [16, -5], [21.8, -5]].map(([x, z]) => [W * x, z])
const shortAim = -0.20
const hash = buffer => createHash('sha256').update(buffer).digest('hex')
const report = {
  selection, wing, quality, checkedAt: new Date().toISOString(), viewport: size, cpu: cpus()[0].model,
  mode: 'Headless Edge GPU rendering with isolated virtual pointer and CDP keyboard input',
  errors: [], documents: [], external: [], photos: [], stations: [], checkpoints: {}, performance: [], segments: [],
}
let browser, page, server, ended, origin, marker, cdp
const state = () => page.evaluate(() => window.__campus.snapshot())
const frames = (n = 3) => page.evaluate(async n => { while (n--) await new Promise(requestAnimationFrame) }, n)
const angle = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z)
const SENSITIVITY = 0.0023
// CPU 侧成本：CDP 的累计脚本/任务时长，按帧折算。与垂直同步无关，用来分解反射绘制开销。
const metricsOf = async () => {
  if (!cdp) cdp = await page.context().newCDPSession(page)
  const { metrics } = await cdp.send('Performance.getMetrics')
  return Object.fromEntries(metrics.map(metric => [metric.name, metric.value]))
}

async function loaded() {
  await page.goto(origin + '/?verify=1&quality=' + quality + (process.env.DF_QUERY ? '&' + process.env.DF_QUERY : ''),
    { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.locator('#walk:enabled').waitFor({ state: 'attached', timeout: 150000 })
  await frames()
}
async function enter() {
  await page.locator('#walk').click()
  await page.waitForFunction(() => window.__campus.snapshot().locked && !window.__campus.snapshot().paused)
  await page.mouse.move(size.width / 2, size.height / 2)
}
async function resume() {
  await page.locator('#walk').click()
  await page.waitForFunction(() => window.__campus.snapshot().locked && !window.__campus.snapshot().paused)
  await page.mouse.move(size.width / 2, size.height / 2)
}
async function turn(yaw, pitch = 0, rounds = 6, tolerance = 0.0013) {
  for (let i = 0; i < rounds; i++) {
    const s = await state(), dx = angle(yaw, s.yaw), dy = pitch - s.pitch
    if (Math.abs(dx) < tolerance && Math.abs(dy) < tolerance * 2) return s
    await page.evaluate(([movementX, movementY]) => document.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY })),
      [Math.round(-dx / SENSITIVITY), Math.round(-dy / SENSITIVITY)])
    await frames(4)
  }
  return state()
}
// 站位对齐。先连续行走靠近，再实测一次蹲行单帧点按的位移，
// 以其 0.6 倍作为容差收敛。位移量随帧率变化，实测值可以保证收敛。
async function settle(x, z) {
  async function tap(count, crouch) {
    if (crouch) await page.keyboard.down('Control')
    await page.keyboard.down('w')
    await frames(count)
    await page.keyboard.up('w')
    if (crouch) await page.keyboard.up('Control')
    await frames(10)
  }
  const face = async () => {
    const p = (await state()).position
    return turn(Math.atan2(p.x - x, p.z - z), -0.015, 3)
  }
  await travel(x, z, { tolerance: 0.2 })
  await face()
  const a = (await state()).position
  await tap(1, true)
  const b = (await state()).position
  const step = Math.hypot(b.x - a.x, b.z - a.z)
  const tolerance = Math.max(0.012, step * 0.6)
  for (let i = 0; i < 200; i++) {
    const p = (await state()).position
    if (Math.hypot(x - p.x, z - p.z) < tolerance) break
    await face()
    await tap(1, true)
  }
  await frames(6)
  return state()
}
// 带机械避让的行走。机械会主动让出半径 0.93 米，避让向量只在该半径内生效。
// 靠近机械时改成单帧点按，避免一步跨进机械的阻挡半径；长时间无进展时先退开再重新规划。
async function travel(x, z, { sprint = false, tolerance = 0.16, timeout = 60000, pitch = -0.015 } = {}) {
  const started = Date.now()
  let best = Infinity, bestAt = Date.now()
  if (sprint) await page.keyboard.down('Shift')
  await page.keyboard.down('w')
  try {
    for (;;) {
      const s = await state(), p = s.position
      const d = Math.hypot(x - p.x, z - p.z)
      if (d < tolerance) return s
      if (Date.now() - started > timeout) throw new Error(`行走超时：目标 ${x},${z}，当前 ${p.x.toFixed(2)},${p.z.toFixed(2)}`)
      let dx = (x - p.x) / d, dz = (z - p.z) / d
      let nearest = Infinity, awayX = 0, awayZ = 0
      for (const u of s.fps.units ?? []) {
        if (!u.alive) continue
        const ux = u.x - p.x, uz = u.z - p.z, ud = Math.hypot(ux, uz)
        if (ud > 2.4 || ud < 1e-6) continue
        if ((ux * dx + uz * dz) / ud < 0.1) continue
        const push = (2.4 - ud) / 2.4
        const px = -dz, pz = dx
        const sign = (ux * px + uz * pz) >= 0 ? -1 : 1
        dx += px * sign * push * 1.5; dz += pz * sign * push * 1.5
        if (ud < nearest) { nearest = ud; awayX = -ux / ud; awayZ = -uz / ud }
      }
      const close = nearest < 1.5
      if (close) { dx += awayX * 0.9; dz += awayZ * 0.9 }
      const length = Math.hypot(dx, dz)
      await turn(Math.atan2(-dx / length, -dz / length), pitch, 2, 0.02)
      if (d < best - 0.05) { best = d; bestAt = Date.now() }
      else if (Date.now() - bestAt > 1500) {
        // 脱困：沿机械的切向两侧各试一次，选能走开的一侧，再重新规划。
        await page.keyboard.up('w')
        let freed = false
        for (const sign of [1, -1]) {
          const tx = -awayZ * sign, tz = awayX * sign
          const before = (await state()).position
          await turn(Math.atan2(-tx, -tz), pitch, 3, 0.02)
          await page.keyboard.down('w')
          await frames(12)
          await page.keyboard.up('w')
          await frames(6)
          const after = (await state()).position
          if (Math.hypot(after.x - before.x, after.z - before.z) > 0.15) { freed = true; break }
        }
        await page.keyboard.down('w')
        best = Infinity; bestAt = Date.now()
        if (!freed) await frames(20)
        continue
      }
      if (close) {
        await page.keyboard.up('w')
        await frames(2)
        await page.keyboard.down('w')
        await frames(1)
      } else await frames(3)
    }
  } finally {
    await page.keyboard.up('w')
    await page.keyboard.up('Shift')
  }
}
async function walk(legs, options) {
  for (const [x, z] of legs) await travel(x, z, options)
}
// 等到没有飞行中的光弹、也没有即将开火的机械，再冻结画面取景。
// 机械开火后 2.35 秒内不会再次开火，光弹最远飞行约 2.1 秒。
async function quiet() {
  let last = (await state()).fps.enemyShots, since = Date.now()
  for (let i = 0; i < 500; i++) {
    await frames(6)
    const s = await state()
    if (s.fps.enemyShots !== last) { last = s.fps.enemyShots; since = Date.now(); continue }
    const windup = s.fps.units.some(u => u.alive && u.phase === 'windup')
    if (!windup && Date.now() - since > 2300) return true
  }
  return false
}
// 暂停后取景。暂停会冻结机械、光弹和雨，三维画面与第一人称武器保持原样；
// 暂停界面卡片只在截图瞬间隐藏，截图后恢复并继续行走。
async function pausedPhoto(file) {
  await quiet()
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => window.__campus.snapshot().paused)
  await frames(4)
  const style = await page.addStyleTag({ content: '#brief,.dock{display:none!important}' })
  await frames(2)
  const s = await state()
  await photo(file)
  await style.evaluate(node => node.remove())
  await resume()
  return s
}
async function photo(file) {
  const buffer = await page.screenshot({ path: join(out, file), timeout: 45000 })
  report.photos.push({ file, sha256: hash(buffer) })
  return buffer
}
async function station(spec) {
  const [x, z] = spec.at
  const s0 = await settle(x, z)
  if (Math.hypot(s0.position.x - x, s0.position.z - z) >= 0.05) {
    // 站位不可达时给出各方向的实测可动性，便于定位阻挡物。
    const probes = {}
    for (const [name, yaw] of [['+x', -Math.PI / 2], ['-x', Math.PI / 2], ['+z', Math.PI], ['-z', 0]]) {
      const before = (await state()).position
      await turn(yaw, -0.015, 3)
      await page.keyboard.down('w'); await frames(24); await page.keyboard.up('w'); await frames(10)
      const after = (await state()).position
      probes[name] = +Math.hypot(after.x - before.x, after.z - before.z).toFixed(3)
      await settle(after.x, after.z)
    }
    console.log('站位不可达', spec.file, JSON.stringify(s0.position), JSON.stringify(probes))
  }
  const yaw = Math.atan2(x - spec.aim[0], z - spec.aim[1])
  await turn(yaw, spec.pitch, 8)
  await sleep(700)
  await frames(10)
  const s = await pausedPhoto(spec.file)
  const record = {
    file: spec.file, wanted: { position: { x, z }, yaw, pitch: spec.pitch },
    camera: { position: s.position, yaw: angle(s.yaw, 0), pitch: s.pitch, fov: s.fov, quality: s.quality, renderer: s.renderer,
      width: s.width, height: s.height, room: s.interior.room, floor: s.interior.floor, paused: s.paused },
    deviation: Math.hypot(s.position.x - x, s.position.z - z),
    units: s.fps.units.filter(u => u.room === corridorRoom).map(u => ({ id: u.id, x: +u.x.toFixed(3), z: +u.z.toFixed(3), hp: u.hp, alive: u.alive })),
    reflection: s.corridorReflection ?? null,
  }
  assert.equal(s.interior.room, spec.room, `${spec.file} 房间不符`)
  assert.ok(Math.abs(s.fov - 68) < 0.01, `${spec.file} 视场应为行走默认值，实测 ${s.fov}`)
  assert.ok(Math.abs(s.position.y - 2.55) < 0.01, `${spec.file} 眼高应回到站立值，实测 ${s.position.y}`)
  assert.ok(record.deviation < 0.05, `${spec.file} 站位偏差过大 ${record.deviation.toFixed(3)}`)
  record.sha256 = report.photos.at(-1).sha256
  report.stations.push(record)
  console.log(spec.file, JSON.stringify(record.camera.position), record.camera.yaw.toFixed(4), record.camera.pitch.toFixed(4), 'dev', record.deviation.toFixed(3))
  return record
}
// 沿同一段 DF 路线连续采集每帧间隔。
async function perfRun(label) {
  const s = await state()
  const sample = page.evaluate(() => new Promise(resolve => {
    const intervals = []; let start, previous
    function frame(now) {
      if (previous !== undefined) intervals.push(now - previous)
      else start = now
      previous = now
      if (intervals.length && now - start > 200 && window.__dfStop) return resolve(intervals)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }))
  await page.evaluate(() => { window.__dfStop = false })
  if (process.env.DF_STAND) {
    // 定点测量：原地站立，只采样帧间隔。
    await page.waitForTimeout(4500)
  } else await walk(corridorLegs)
  await page.evaluate(() => { window.__dfStop = true })
  const intervals = await sample
  const sorted = [...intervals].sort((a, b) => a - b), sum = intervals.reduce((a, b) => a + b, 0)
  const result = {
    label, quality: s.quality, renderer: s.renderer, width: s.width, height: s.height, drawCalls: s.drawCalls,
    triangles: s.triangles, samples: intervals.length, fps: 1000 * intervals.length / sum,
    p95: sorted[Math.ceil(sorted.length * .95) - 1], p99: sorted[Math.ceil(sorted.length * .99) - 1],
    worst: sorted.at(-1), median: sorted[Math.floor(sorted.length / 2)],
  }
  report.performance.push(result)
  console.log(label, result.fps.toFixed(2), 'p95', result.p95.toFixed(2), 'p99', result.p99.toFixed(2), 'n', result.samples)
  return result
}
// 短路线：固定俯角、正常步速一次走完 shortLegs，只采整段的逐帧间隔。
// 采样窗口与 perfRun 相同（requestAnimationFrame 间隔），回程不计入样本。
async function shortRun(label) {
  const before = await state()
  const cpu0 = await metricsOf()
  const sample = page.evaluate(() => new Promise(resolve => {
    const intervals = []; let start, previous
    function frame(now) {
      if (previous !== undefined) intervals.push(now - previous)
      else start = now
      previous = now
      if (intervals.length && now - start > 200 && window.__dfStop) return resolve(intervals)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }))
  await page.evaluate(() => { window.__dfStop = false })
  const started = Date.now()
  await walk(shortLegs, { pitch: shortAim })
  const seconds = (Date.now() - started) / 1000
  await page.evaluate(() => { window.__dfStop = true })
  const intervals = await sample
  const after = await state()
  const cpu1 = await metricsOf()
  const sorted = [...intervals].sort((a, b) => a - b), sum = intervals.reduce((a, b) => a + b, 0)
  const histogram = {}
  for (const ms of intervals) { const key = String(Math.round(ms)); histogram[key] = (histogram[key] ?? 0) + 1 }
  const result = {
    label, quality: before.quality, renderer: before.renderer, width: before.width, height: before.height,
    drawCalls: before.drawCalls, triangles: before.triangles, samples: intervals.length,
    seconds: +seconds.toFixed(1), fps: 1000 * intervals.length / sum,
    p95: sorted[Math.ceil(sorted.length * .95) - 1], p99: sorted[Math.ceil(sorted.length * .99) - 1],
    worst: sorted.at(-1), median: sorted[Math.floor(sorted.length / 2)],
    over: intervals.filter(ms => ms > 7.6).length,
    reflection: before.corridorReflection ? {
      from: before.corridorReflection.serial, to: after.corridorReflection.serial,
      frames: after.corridorReflection.frame - before.corridorReflection.frame,
      ms: after.corridorReflection.ms, calls: after.corridorReflection.calls,
      triangles: after.corridorReflection.triangles, prepareMs: after.corridorReflection.prepareMs,
      width: after.corridorReflection.width, height: after.corridorReflection.height, on: after.corridorReflection.on,
    } : null,
    histogram: Object.fromEntries(Object.entries(histogram).sort((a, b) => Number(a[0]) - Number(b[0]))),
    cpu: {
      scriptMsPerFrame: +(1000 * (cpu1.ScriptDuration - cpu0.ScriptDuration) / Math.max(1, intervals.length)).toFixed(3),
      taskMsPerFrame: +(1000 * (cpu1.TaskDuration - cpu0.TaskDuration) / Math.max(1, intervals.length)).toFixed(3),
    },
  }
  report.performance.push(result)
  console.log(label, result.fps.toFixed(2), 'p95', result.p95.toFixed(2), 'p99', result.p99.toFixed(2),
    'median', result.median, 'n', result.samples, 's', result.seconds, 'over', result.over)
  console.log('  histogram', JSON.stringify(result.histogram))
  console.log('  cpu', JSON.stringify(result.cpu))
  if (result.reflection) console.log('  reflection', JSON.stringify(result.reflection))
  if (after.corridorReflection?.bench) console.log('  bench', JSON.stringify(after.corridorReflection.bench))
  return result
}
async function backToEntry() {
  await walk([[W * 48.5, -1.2], [W * 48.5, -5], [W * 21.8, -5]], { sprint: true })
}
async function checkpoint(key) {
  const s = await state()
  report.checkpoints[key] = s
  console.log(key, JSON.stringify(s.position), s.interior.room, 'hp', s.fps.hp, 'mag', s.fps.mag)
  return s
}
async function doorCheck(id, x, z) {
  await travel(x, z - 1.55, { tolerance: 0.12 })
  await turn(Math.PI, -0.02, 8)
  await sleep(260)
  const hint = (await state()).interaction
  await page.keyboard.press('e')
  await page.waitForFunction(id => window.__campus.snapshot().interior.doors[id], id, { timeout: 8000 })
  await sleep(700)
  const open = (await state()).interior.doors[id]
  report.checkpoints['door-' + id] = { hint, open, position: (await state()).position }
  console.log('door', id, hint, open)
  await page.keyboard.press('e')
  await page.waitForFunction(id => !window.__campus.snapshot().interior.doors[id], id, { timeout: 8000 })
}


// 逐帧采样：位置、朝向与反射刷新序号。序号取自 snapshot().corridorReflection.serial，
// 两次刷新之间的帧数与相机位移就是倒影停顿、跳位的直接证据。
async function startSampling() {
  await page.evaluate(() => {
    const rows = window.__dfRows = []
    let on = true
    window.__dfStopSampling = () => { on = false }
    function frame() {
      if (!on) return
      const s = window.__campus.snapshot()
      const r = s.corridorReflection
      rows.push({ t: performance.now(), x: s.position.x, y: s.position.y, z: s.position.z, yaw: s.yaw, pitch: s.pitch,
        serial: r ? r.serial : null, on: r ? r.on : null, frames: s.frames })
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
}
async function stopSampling() {
  await page.evaluate(() => window.__dfStopSampling())
  return page.evaluate(() => window.__dfRows)
}
function refreshGaps(rows) {
  const gaps = []
  let previous = null, lastSerial
  for (const row of rows) {
    if (row.serial === null || row.serial === undefined) continue
    if (lastSerial === undefined) { lastSerial = row.serial; previous = row; continue }
    if (row.serial === lastSerial) continue
    gaps.push({ frames: row.frames - previous.frames, metres: Math.hypot(row.x - previous.x, row.z - previous.z),
      yaw: Math.abs(angle(row.yaw, previous.yaw)), pitch: Math.abs(row.pitch - previous.pitch), ms: row.t - previous.t })
    lastSerial = row.serial; previous = row
  }
  return gaps
}
function summarize(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const q = f => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * f))]
  return { n: sorted.length, min: +sorted[0].toFixed(4), median: +q(.5).toFixed(4), p95: +q(.95).toFixed(4), max: +sorted.at(-1).toFixed(4) }
}
// 每段动作的反射刷新统计：刷新间隔（帧）、两次刷新之间的相机位移与转角。
function describeSegment(name, rows) {
  const gaps = refreshGaps(rows)
  const result = {
    name, frames: rows.length, refreshes: gaps.length,
    framesBetweenRefresh: summarize(gaps.map(g => g.frames)),
    metresBetweenRefresh: summarize(gaps.map(g => g.metres)),
    yawBetweenRefresh: summarize(gaps.map(g => g.yaw)),
    serial: rows.length ? { first: rows[0].serial, last: rows.at(-1).serial } : null,
  }
  report.segments.push(result)
  console.log(name, JSON.stringify(result))
  return result
}

try {
  marker = join(copyDir, 'server.port')
  if (process.env.DF_URL) {
    // 本地迭代：直接对 dev/preview 服务取样，不复制、不启动 EXE。
    origin = new URL(process.env.DF_URL).origin
    report.exe = { url: origin }
  } else {
    const exe = join(copyDir, basename(source))
    await copyFile(resolve(source), exe)
    report.exe = { file: basename(source), sha256: hash(await readFile(exe)) }
    server = spawn(exe, ['--verify-port', marker], { cwd: copyDir, windowsHide: true, stdio: 'ignore' })
    ended = new Promise(resolve => { server.once('exit', resolve); server.once('error', resolve) })
    for (let i = 0; i < 100 && !origin; i++) {
      const url = await readFile(marker, 'utf8').catch(() => '')
      if (url.startsWith('http://127.0.0.1:')) origin = new URL(url).origin
      else await sleep(100)
    }
    assert.ok(origin, 'EXE 未启动内置本地服务')
  }
  browser = await chromium.launch({
    channel: 'msedge', headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      ...(process.env.DF_NO_VSYNC ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])],
  })
  page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 })
  await useVirtualPointer(page)
  page.on('pageerror', error => report.errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()) })
  page.on('request', request => {
    if (request.isNavigationRequest()) report.documents.push(new URL(request.url()).pathname)
    if (/^https?:/.test(request.url()) && !request.url().startsWith(origin)) report.external.push(request.url())
  })
  page.on('response', response => { if (response.url().startsWith(origin) && response.status() >= 400) report.errors.push(`${response.status()} ${response.url()}`) })
  await loaded()
  await enter()
  report.qualityAtRuntime = (await state()).quality
  assert.equal(report.qualityAtRuntime, quality, '运行档位与请求不符')

  if (selection === 'shots') {
    const legs = [
      [[0, -5], [16, -5]],
      [[21.8, -5]],
      [[48.5, -5], [48.5, -1.2], [48.5, 1.0]],
      [[48.5, 3], [48.5, 15.6], [48.5, 17.6]],
    ].map(leg => leg.map(([x, z]) => [W * x, z]))
    const only = process.env.DF_ONLY ? process.env.DF_ONLY.split(',') : null
    for (const [index, spec] of stations.entries()) {
      await walk(legs[index], { sprint: index === 0 })
      if (only && !only.includes(String(index + 1))) continue
      await station(spec)
    }
  } else if (selection === 'perf') {
    await walk(entryLegs, { sprint: true })
    await checkpoint(wing + '-entry')
    await perfRun('warm-up')
    // 回到入口后开始正式采样，三次取各次 P95 的中位数。
    await walk([[48.5, 17.6], [48.5, 15.6], [48.5, -1.2], [48.5, -5], [21.8, -5]].map(([x, z]) => [W * x, z]), { sprint: true })
    const runs = Number(process.env.DF_RUNS ?? 3)
    for (let i = 0; i < runs; i++) {
      await perfRun(`${wing}-route-${i + 1}`)
      await walk([[48.5, 17.6], [48.5, 15.6], [48.5, -1.2], [48.5, -5], [21.8, -5]].map(([x, z]) => [W * x, z]), { sprint: true })
    }
  } else if (selection === 'short') {
    // 短路线对比：同一入口站位、同一俯角、同一段 10–15 秒正常步行。
    // 以认可包内同一翼的旧走廊为基线；每次改动后只测候选。接近阈值时用 DF_RUNS 补一组。
    await walk(entryLegs, { sprint: true })
    const runs = Number(process.env.DF_RUNS ?? 2)
    for (let i = 0; i < runs; i++) {
      await page.waitForFunction(() => window.__campus.snapshot().fps.hp > 0, {}, { timeout: 30000 }).catch(() => {})
      await settle(W * 22.0, -5.0)
      await turn(W * -Math.PI / 2, shortAim, 8)
      await frames(45)
      await checkpoint(`short-entry-${i + 1}`)
      await shortRun(`short-route-${i + 1}`)
      if (i + 1 < runs) await backToEntry()
    }
  } else if (selection === 'scope') {
    // 范围核对：走廊外的室外积水反射与卫生间镜面应保持 R24 表现。
    await walk([[0, 14]], { sprint: true })
    await turn(Math.PI, -0.22, 8)
    await sleep(900); await frames(12)
    const plaza = await pausedPhoto('scope-outdoor-wet.png')
    assert.equal(plaza.interior.room, 'outside')
    await walk([[0, -5], [16, -5], [21.8, -5], [48.5, -5], [48.5, -1.2], [48.5, 15.6], [48.5, 17.6], [65, 18.45]], { sprint: true })
    await turn(Math.PI, -0.02, 8)
    await sleep(260)
    await page.keyboard.press('e')
    await page.waitForFunction(() => window.__campus.snapshot().interior.doors.dfWC, {}, { timeout: 8000 })
    await sleep(700)
    await travel(65, 21.6, { tolerance: 0.12 })
    await travel(68.2, 23.6, { tolerance: 0.16 })
    await turn(Math.atan2(68.2 - 71.73, 23.6 - 28.3), 0.02, 8)
    await sleep(700); await frames(10)
    const wc = await pausedPhoto('scope-washroom-mirror.png')
    assert.equal(wc.interior.room, 'dfWC')
    report.checkpoints['scope'] = { outdoor: plaza.position, washroom: wc.position }
  } else if (selection === 'refresh') {
    // 固定俯角走同一路线：比较两次反射刷新之间的帧数与相机位移。
    await walk(entryLegs, { sprint: true })
    await settle(W * 22.6, -5.0)
    await walk([[48.5, -5], [48.5, -1.2], [48.5, 15.6], [48.5, 17.6], [55, 18]].map(([x, z]) => [W * x, z]), { sprint: true })
    await walk([[48.5, 17.6], [48.5, 15.6], [48.5, -1.2], [48.5, -5], [22.6, -5]].map(([x, z]) => [W * x, z]), { sprint: true })
    await settle(W * 22.6, -5.0)
    await frames(30)
    await startSampling()
    await walk([[48.5, -5], [48.5, -1.2], [48.5, 15.6], [48.5, 17.6], [55, 18]].map(([x, z]) => [W * x, z]), { pitch: -0.20 })
    const rows = await stopSampling()
    const gaps = refreshGaps(rows)
    report.refresh = {
      frames: rows.length, refreshes: gaps.length,
      framesBetweenRefresh: summarize(gaps.map(g => g.frames)),
      metresBetweenRefresh: summarize(gaps.map(g => g.metres)),
      yawBetweenRefresh: summarize(gaps.map(g => g.yaw)),
      serialFirstLast: [rows[0]?.serial, rows.at(-1)?.serial],
    }
    await writeFile(join(out, 'refresh-rows.json'), JSON.stringify(rows))
    console.log('refresh', JSON.stringify(report.refresh))
  } else if (selection === 'motion') {
    // 站定、慢速侧移、直走、转身、停步。固定俯角 -0.20，逐帧记录反射刷新。
    await walk(entryLegs, { sprint: true })
    await settle(W * 26.0, -5.0)
    await turn(W * (-Math.PI / 2 + 0.14), -0.20, 8)
    await frames(40)
    await startSampling()
    await frames(60)
    describeSegment('stand-still', await stopSampling())
    await startSampling()
    await page.keyboard.down('Control'); await frames(8); await page.keyboard.down('d'); await frames(80)
    await page.keyboard.up('d'); await frames(30); await page.keyboard.up('Control'); await frames(20)
    describeSegment('slow-strafe-right', await stopSampling())
    await photo('motion-01-strafe.png')
    await startSampling()
    await page.keyboard.down('w'); await frames(75)
    await page.keyboard.up('w'); await frames(45)
    describeSegment('walk-straight-then-stop', await stopSampling())
    await photo('motion-02-walk-stop.png')
    const before = await state()
    await startSampling()
    for (let i = 0; i < 24; i++) {
      await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: -9, movementY: 0 })))
      await frames(3)
    }
    await frames(50)
    describeSegment('turn-in-place', await stopSampling())
    await photo('motion-03-turn.png')
    const after = await state()
    report.checkpoints.motion = { before: before.position, after: after.position, yawBefore: before.yaw, yawAfter: after.yaw }
  } else if (selection === 'pair') {
    // 站在风洞两端分别转向本翼入口，再往返两次：确认两翼各自用自己的贴图与投影，
    // 换翼后第一张有效贴图已经写好，且同时只有本翼在绘制。
    await walk([[0, -5]], { sprint: true })
    await checkpoint('tunnel-centre')
    const sides = [
      { id: 'xf', at: [-14.5, -5], yaw: Math.PI / 2, file: 'pair-01-xf-from-tunnel.png' },
      { id: 'df', at: [14.5, -5], yaw: -Math.PI / 2, file: 'pair-02-df-from-tunnel.png' },
    ]
    report.pairs = []
    for (let round = 1; round <= 2; round++) {
      for (const side of sides) {
        await travel(side.at[0], side.at[1], { tolerance: 0.12 })
        const arrived = await state()
        await turn(side.yaw, -0.16, 8)
        await frames(10)
        const refreshed = await state()
        const record = {
          round, wing: side.id, position: refreshed.position, arrivedRoom: arrived.interior.room,
          on: refreshed.corridorReflection.on, active: refreshed.corridorReflection.wing,
          serial: refreshed.corridorReflection.serial, frame: refreshed.corridorReflection.frame,
          ms: refreshed.corridorReflection.ms, width: refreshed.corridorReflection.width, height: refreshed.corridorReflection.height,
          wings: refreshed.corridorReflection.wings,
        }
        report.pairs.push(record)
        assert.equal(refreshed.interior.room, 'tunnel', '应站在风洞里看本翼入口')
        assert.equal(record.on, 1, side.id + ' 一侧的地坪反射应开启')
        assert.equal(record.active, side.id, '反射应归属 ' + side.id)
        assert.ok(record.serial > 0, '换翼后应有有效贴图')
        assert.ok(refreshed.corridorReflection.frame > arrived.corridorReflection.frame, '换翼后反射应继续刷新')
        await sleep(400); await frames(8)
        const shot = await pausedPhoto(round === 1 ? side.file : side.file.replace('.png', '-round2.png'))
        record.camera = shot.position
        record.sha256 = report.photos.at(-1).sha256
        console.log('pair', JSON.stringify({ round, wing: side.id, on: record.on, active: record.active, serial: record.serial, ms: record.ms }))
      }
    }
    report.wings = (await state()).corridorReflection.wings
    if (wing === 'xf' && !process.env.DF_SKIP_PAINTINGS) {
      // 西附独有的两幅自然科学挂画：俯视地坪，倒影里应映出这两幅画框；
      // 若误用东附贴图，同一位置的墙上没有挂画，地坪只会映出空墙与消防牌。
      await walk([[-48.5, -5], [-48.5, -1.2], [-48.5, 15.6], [-48.5, 17.6], [-62.0, 16.7]], { timeout: 120000 })
      await turn(Math.PI, -0.42, 8)
      await sleep(400); await frames(8)
      await pausedPhoto('pair-03-xf-paintings.png')
      console.log('paintings shot', JSON.stringify((await state()).corridorReflection.wing))
    }
  } else if (selection === 'route') {
    // 连续路线核对：进门、四台机械、折返、两扇门、楼梯、贴墙收枪、开镜与弹匣。
    const classroom = wing === 'xf' ? 'lecture' : 'seminar'
    const washroom = wing === 'xf' ? 'xfWC' : 'dfWC'
    const legs = legs => legs.map(([x, z]) => [W * x, z])
    await walk(entryLegs, { sprint: true })
    const entry = await checkpoint(wing + '-entry')
    const units = entry.fps.units.filter(u => u.room === corridorRoom)
    assert.equal(units.length, 4)
    assert.ok(units.every(u => u.alive))
    const ids = units.map(u => [u.id, u.hp])
    await walk(legs([[48.5, -5]]))
    const mid = await checkpoint(wing + '-main-corridor')
    assert.deepEqual(mid.fps.units.filter(u => u.room === corridorRoom).map(u => [u.id, u.hp]), ids)
    // 主廊斜掠地面：同一站位两个朝向，地面倒影应随视角变化。
    await settle(W * 24, -5.2)
    await turn(W * (-Math.PI / 2 + 0.28), -0.34, 8); await sleep(500); await frames(8)
    await pausedPhoto('route-floor-a.png')
    await turn(W * (-Math.PI / 2 - 0.28), -0.34, 8); await sleep(500); await frames(8)
    await pausedPhoto('route-floor-b.png')
    await walk(legs([[48.5, -5], [48.5, -1.2], [48.5, 15.6], [48.5, 17.6], [55, 18]]))
    const south = await checkpoint(wing + '-classroom-door')
    assert.equal(south.interior.room, corridorRoom)
    await doorCheck(classroom, W * 55, 20)
    await doorCheck(washroom, W * 65, 20)
    // 开镜与弹匣。教室门外没有机械威胁，等动力保护恢复后才能开火。
    await settle(W * 55, 18.2)
    await page.waitForFunction(() => window.__campus.snapshot().fps.hp > 0, {}, { timeout: 20000 })
    await page.mouse.down({ button: 'right' }); await frames(25)
    const aimed = await checkpoint('ads')
    assert.equal(aimed.fps.ads, true)
    assert.ok(aimed.fov < 60, '开镜应收窄视场，实测 ' + aimed.fov)
    await page.mouse.up({ button: 'right' }); await frames(25)
    const magBefore = (await state()).fps.mag
    await page.mouse.down(); await frames(2)
    await page.waitForFunction(m => window.__campus.snapshot().fps.mag < m, magBefore, { timeout: 6000 })
    await page.mouse.up(); await frames(3)
    const fired = await checkpoint('fired')
    assert.ok(fired.fps.mag < magBefore && fired.fps.mag >= 20, '弹匣应减少')
    await page.keyboard.press('r')
    await page.waitForFunction(() => window.__campus.snapshot().fps.reload > 0)
    await page.waitForFunction(() => window.__campus.snapshot().fps.reload === 0)
    const reloaded = await checkpoint('reloaded')
    assert.equal(reloaded.fps.mag, 30)
    // 走一段楼梯：主廊 → 楼梯间 → 上到二层平台。
    await walk(legs([[48.5, 18], [48.5, 15.6], [48.5, -1.2], [48.5, -5], [34, -5]]), { sprint: true })
    await settle(W * 34, -5.4)
    await travel(W * 34, -7.6, { tolerance: 0.1 })
    await travel(W * 34, -16.4, { tolerance: 0.16, timeout: 40000 })
    const landing = await checkpoint(wing + '-stair-landing')
    assert.equal(landing.interior.floor, 2, '楼梯应到达二层')
    await travel(W * 34, -7.2, { tolerance: 0.2, timeout: 40000 })
    const back = await checkpoint(wing + '-stair-return')
    assert.equal(back.interior.floor, 1, '应回到一层')
    // 贴墙收枪：正对墙面贴近后收枪量应明显上升。
    await settle(W * 30, -6.55)
    await turn(0, -0.05, 8)
    await sleep(700); await frames(10)
    const hugging = await checkpoint('wall-hug')
    report.checkpoints['wall-hug'].retract = hugging.fps.viewmodel.retract
    assert.ok(hugging.fps.viewmodel.retract > 0.5, '贴墙应收枪，实测 ' + hugging.fps.viewmodel.retract)
    await settle(W * 30, -4.6)
    await turn(W * -Math.PI / 2, -0.05, 8)
    await sleep(600); await frames(10)
    const free = await checkpoint('open-floor')
    report.checkpoints['open-floor'].retract = free.fps.viewmodel.retract
    assert.ok(free.fps.viewmodel.retract < 0.2, '离开墙面应恢复持枪，实测 ' + free.fps.viewmodel.retract)
    // 折返：离开走廊再进入，四台机械保持原状。
    await walk(legs([[21.8, -5], [16, -5]]), { sprint: true })
    const outside = await checkpoint(wing + '-exit')
    assert.equal(outside.interior.room, 'tunnel')
    await walk(legs([[21.8, -5]]))
    const again = await checkpoint(wing + '-reentered')
    assert.deepEqual(again.fps.units.filter(u => u.room === corridorRoom).map(u => [u.id, u.hp]), ids)
  }
  assert.deepEqual(report.errors, [])
  report.result = 'pass'
} catch (error) {
  report.result = 'fail'
  report.failure = String(error.stack ?? error)
  console.error(report.failure)
  process.exitCode = 1
} finally {
  if (page && report.result === 'fail') await photo(`${selection}-failure.png`).catch(() => {})
  await browser?.close().catch(() => {})
  if (server) {
    await unlink(marker).catch(() => {})
    if (!server.killed && server.exitCode === null) await Promise.race([ended, sleep(1800)])
    if (server.exitCode === null) server.kill()
    await ended
  }
  await writeFile(join(out, selection + '.json'), JSON.stringify(report, null, 2) + '\n')
  await rm(copyDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 })
}
