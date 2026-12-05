import * as THREE from 'three'
import { EYE_HEIGHT, moveWalker, START } from './movement.ts'
import { buildYard, inspectBuilding } from './yard.ts'
import './style.css'

const viewport = document.querySelector<HTMLElement>('#viewport')!
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
const start = document.querySelector<HTMLButtonElement>('#start')!
const status = document.querySelector<HTMLElement>('#status')!
const action = document.querySelector<HTMLElement>('#action')!
const buttonIcon = document.querySelector<HTMLElement>('.button-icon')!
const lookHelp = document.querySelector<HTMLElement>('#look-help')!
const coords = document.querySelector<HTMLElement>('#coords')!
const bearing = document.querySelector<HTMLElement>('#bearing')!
const compassArrow = document.querySelector<HTMLElement>('.compass-arrow')!

async function init() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const { scene, building } = await buildYard(renderer)
  const camera = new THREE.PerspectiveCamera(59, 1, 0.05, 80)
  camera.rotation.order = 'YXZ'
  camera.position.set(START.x, EYE_HEIGHT, START.z)
  camera.rotation.x = -0.14
  const updateSize = () => {
    const { width, height } = viewport.getBoundingClientRect()
    if (!width || !height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  updateSize()
  new ResizeObserver(updateSize).observe(viewport)

  let active = false
  let dragId: number | null = null
  let lastDragX = 0
  let lastDragY = 0
  const held = new Set<string>()
  const controls = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight'])
  const isLocked = () => document.pointerLockElement === canvas
  const stop = () => {
    held.clear()
    if (dragId !== null && canvas.hasPointerCapture(dragId)) canvas.releasePointerCapture(dragId)
    dragId = null
    active = false
    document.body.classList.remove('walking')
    status.textContent = '已暂停'
    action.textContent = '继续漫游'
    buttonIcon.textContent = '↗'
    lookHelp.textContent = '鼠标或 ← → 转向，Esc 暂停'
    if (isLocked()) document.exitPointerLock()
  }
  const dragHelp = () => {
    if (!active) return
    status.textContent = '漫游中'
    lookHelp.textContent = '拖动鼠标或 ← → 转向，Esc 暂停'
  }
  start.addEventListener('click', () => {
    if (active) { stop(); return }
    active = true
    document.body.classList.add('walking')
    action.textContent = '暂停漫游'
    buttonIcon.textContent = 'Ⅱ'
    canvas.focus({ preventScroll: true })
    dragHelp()
    try {
      canvas.requestPointerLock?.()?.catch(dragHelp)
    } catch {
      dragHelp()
    }
  })
  document.addEventListener('pointerlockchange', () => {
    if (isLocked() && active) {
      lookHelp.textContent = '鼠标或 ← → 转向，Esc 暂停'
    } else if (active || isLocked()) {
      stop()
    }
  })
  document.addEventListener('pointerlockerror', dragHelp)
  window.addEventListener('blur', () => { if (active) stop() })
  document.addEventListener('visibilitychange', () => { if (document.hidden && active) stop() })
  window.addEventListener('keydown', (event) => {
    if (!active) return
    if (event.code === 'Escape') {
      stop()
    } else if (controls.has(event.code)) {
      event.preventDefault()
      held.add(event.code)
    }
  })
  window.addEventListener('keyup', (event) => held.delete(event.code))

  const look = (dx: number, dy: number) => {
    camera.rotation.y -= dx * 0.0023
    camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - dy * 0.0023, -1.4, 1.4)
  }
  document.addEventListener('mousemove', (event) => {
    if (active && isLocked()) look(event.movementX, event.movementY)
  })
  canvas.addEventListener('pointerdown', (event) => {
    if (!active || isLocked() || event.button !== 0) return
    dragId = event.pointerId
    lastDragX = event.clientX
    lastDragY = event.clientY
    canvas.setPointerCapture(dragId)
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!active || isLocked() || event.pointerId !== dragId) return
    look(event.clientX - lastDragX, event.clientY - lastDragY)
    lastDragX = event.clientX
    lastDragY = event.clientY
  })
  canvas.addEventListener('lostpointercapture', (event) => {
    if (event.pointerId === dragId) dragId = null
  })

  let previousTime = 0
  let lastHudUpdate = -Infinity
  let frames = 0
  function draw(time: number) {
    const seconds = previousTime ? Math.min((time - previousTime) / 1000, 0.1) : 0
    previousTime = time
    if (active) {
      const pressed = (code: string) => Number(held.has(code))
      camera.rotation.y += (pressed('ArrowLeft') - pressed('ArrowRight')) * 1.65 * seconds
      const position = moveWalker(camera.position, pressed('KeyW') - pressed('KeyS'), pressed('KeyD') - pressed('KeyA'), camera.rotation.y, 3.2 * seconds)
      camera.position.set(position.x, EYE_HEIGHT, position.z)
    }
    renderer.render(scene, camera)
    frames++
    if (time - lastHudUpdate >= 100) {
      const degrees = THREE.MathUtils.euclideanModulo(Math.round(-THREE.MathUtils.radToDeg(camera.rotation.y)), 360)
      const direction = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8]
      bearing.textContent = direction + ' · ' + degrees.toString().padStart(3, '0') + '°'
      compassArrow.style.transform = 'rotate(' + -degrees + 'deg)'
      coords.textContent = `X ${camera.position.x.toFixed(2)}　Z ${camera.position.z.toFixed(2)}`
      lastHudUpdate = time
    }
  }
  if (new URLSearchParams(window.location.search).get('test') === '1') {
    const gl = renderer.getContext()
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info')
    const glVersion: string = gl.getParameter(gl.VERSION)
    const rendererName: string = gl.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
    Object.defineProperty(window, '__imuTest', {
      value: Object.freeze({
        asset: () => inspectBuilding(building),
        snapshot: () => Object.freeze({
          x: camera.position.x, y: camera.position.y, z: camera.position.z,
          yaw: camera.rotation.y, pitch: camera.rotation.x, frames,
          drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
          glVersion, renderer: rendererName, locked: isLocked(),
        }),
      }),
    })
  }
  renderer.setAnimationLoop(draw)
  status.textContent = '待进入'
  start.disabled = false
}

init().catch((error: unknown) => {
  const message = document.querySelector<HTMLDivElement>('#error')!
  status.textContent = '加载失败'
  message.textContent = '无法打开测试场。' + (error instanceof Error ? error.message : '')
  message.hidden = false
  console.error(error)
})
