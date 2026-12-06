import * as THREE from 'three'
import { moveWalker, EYE_HEIGHT, MAX_STEP_HEIGHT, type WalkSurface } from '../movement.ts'
import { destinations } from './destinations.ts'
import { buildBuilding } from './building.ts'
import { buildInterior } from './interior.ts'
import { rainAmbience } from './ambience.ts'
import { FLOOR_ONE, FLOOR_TWO, FLOOR_THREE, storeyAt } from './interior-layout.ts'
import { buildWeather } from './weather.ts'
import { buildSite, SITE_BOUNDS } from './site.ts'
import { isView, views, type ViewId } from './views.ts'
import { reviewPose } from './review-views.ts'
import {campusHorizon} from './horizon.ts'
import {loadParkedSedan} from './parked-sedan.ts'
import {createCinema,type SectionHook} from './cinema.ts'
import {imagingControls} from './imaging-controls.ts'
import { FirstPersonWalk } from '../first-person-walk.ts'
import { campusCeiling } from './head-clearance.ts'
import { Battle } from '../forge/battle.ts'
import { NeutralFlyer } from '../forge/flyer.ts'
import { createWeapon } from '../forge/weapon.ts'
import { campusBallistics } from './ballistics.ts'
import { ServiceRobots } from './service-robots.ts'
import './screen.css'
import './lobby.css'

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
const viewport = document.querySelector<HTMLElement>('#viewport')!
const walk = document.querySelector<HTMLButtonElement>('#walk')!
const sound = document.querySelector<HTMLButtonElement>('#sound')!
const sensitivity = document.querySelector<HTMLInputElement>('#sensitivity')!
const sensitivityValue = document.querySelector<HTMLOutputElement>('#sensitivity-value')!
const sensitivityKey = 'imu-campus.mouse-sensitivity'
try {
  const saved = Number(localStorage.getItem(sensitivityKey))
  if (Number.isFinite(saved) && saved >= 0.5 && saved <= 2) sensitivity.value = String(saved)
} catch { /* The slider also works when site storage is restricted. */ }
let lookScale = Number(sensitivity.value)
function showSensitivity() {
  lookScale = sensitivity.valueAsNumber
  sensitivityValue.value = lookScale.toFixed(1) + '×'
}
showSensitivity()
sensitivity.addEventListener('input', () => {
  showSensitivity()
  try { localStorage.setItem(sensitivityKey, sensitivity.value) } catch { /* Use the session value. */ }
})
const readout = document.querySelector<HTMLElement>('#readout')!
const openCampusLink = document.querySelector<HTMLAnchorElement>('#open-campus')!
openCampusLink.href = location.href
const reference = document.querySelector<HTMLAnchorElement>('#reference')!
const interactionHint = document.querySelector<HTMLElement>('#interaction')!
const params = new URLSearchParams(location.search)
const verify = params.get('verify') === '1'
const photo = verify && params.get('capture') === '1'
const qualitySelect=document.querySelector<HTMLSelectElement>('#quality')!
let savedQuality:string|null=null
try {savedQuality=localStorage.getItem('imu-campus.quality')} catch { /* private browsing */ }
const requestedQuality=params.get('quality')
const quality=requestedQuality==='high'||requestedQuality==='ultra'
  ?requestedQuality
  :savedQuality==='high'?'high':'ultra'
const scope=params.get('scene')==='campus'?'campus':'core'
qualitySelect.value=quality
const debugViews = verify && (params.get('debug') === '1' || isView(params.get('view')))
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-view]')]
document.querySelector<HTMLElement>('#views')!.hidden = !debugViews
document.body.classList.toggle('capture', photo)
function hudNode(id:string){return document.getElementById(id)!}
const cockpit=hudNode('fps-hud'),reticle=hudNode('pulse-reticle'),damage=hudNode('pulse-damage'),hitMark=hudNode('pulse-hit')
const hpText=hudNode('fps-hp'),hpTrack=hudNode('fps-health'),mag=hudNode('fps-mag'),stock=hudNode('fps-stock'),charge=hudNode('fps-charge')
const weaponName=hudNode('fps-weapon'),feedback=hudNode('fps-feedback'),place=hudNode('fps-location')
const bossHud=hudNode('boss-hud'),bossHealth=hudNode('boss-health'),bossHpLabel=hudNode('boss-hp')
const setText=(el:HTMLElement,value:string)=>{if(el.textContent!==value)el.textContent=value}

async function openCampus() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  // All geometry and the light are static during a walk.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  renderer.info.autoReset = false
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xe2e9e9)
  scene.fog = new THREE.FogExp2(0xe2e9e9, 0.00115)
  const sky = new THREE.HemisphereLight(0xfffdf2, 0xc3ced0, 2.05)
  const sun = new THREE.DirectionalLight(0xfff5e4, 2.25)
  sun.position.set(-115, 148, 106)
  sun.target.position.set(0, 0, 27)
  sun.castShadow = true
  sun.shadow.autoUpdate = false
  sun.shadow.needsUpdate = true
  Object.assign(sun.shadow.camera, { left: -171, right: 171, top: 147, bottom: -147, near: 1, far: 490 })
  sun.shadow.camera.updateProjectionMatrix()
  const shadowSize=quality==='ultra'?4096:2048
  sun.shadow.mapSize.set(shadowSize,shadowSize)
  if(scope==='core') {
    Object.assign(sun.shadow.camera,{left:-105,right:105,top:104,bottom:-104})
    sun.shadow.camera.updateProjectionMatrix()
  }
  sun.shadow.normalBias = 0.055
  sun.shadow.bias = -0.00018
  scene.add(sky, sun, sun.target)
  const cinema=createCinema(renderer,quality,sun)
  const imaging=imagingControls(cinema.settings,()=>cinema.setSize(),params)
  let sectionHook:SectionHook|undefined
  const parkedSedan=loadParkedSedan()

  const building = buildBuilding()
  const site = buildSite(scene,quality,scope)
  site.reflectionTarget.texture.name='Court planar reflections'
  const interior = buildInterior()
  const audio = rainAmbience()
  scene.add(site.group, building.group, interior.group)
  // Earlier photo-calibration snapshots predate floor-specific collisions and roof masks.
  const roofs = [...(building.roofRects ?? []), ...(site.roofRects ?? [])]
  const [sedan]=await Promise.all([parkedSedan,site.forecourtReady])
  site.group.add(sedan)
  const weather = buildWeather(scene,sun,sky,building.group,site.group,roofs,building.windPassage,quality)
  const horizon=campusHorizon()
  scene.add(horizon)
  // The same sun and texel density cover both sides of the campus. Keep a
  // margin around the walker before moving the static shadow map to a new cell.
  function placeOutdoorShadow(position:THREE.Vector3) {
    const centre=sun.target.position
    if (Math.abs(position.x-centre.x)<72 && Math.abs(position.z-centre.z)<72) return
    const x=80*Math.round(position.x/80)
    const z=80*Math.round(position.z/80)
    if (x===centre.x && z===centre.z) return
    sun.position.x+=x-centre.x
    sun.position.z+=z-centre.z
    centre.set(x,0,z)
    sun.shadow.needsUpdate=true
    renderer.shadowMap.needsUpdate=true
  }
  let feet = 0
  // Door leaves update their collision cells in place as their hinges turn.
  const levelSolids = [FLOOR_ONE,FLOOR_TWO,FLOOR_THREE].map(y =>
    [...(building.solidsAt?.(y) ?? building.solids), ...site.solids, ...interior.solidsAt(y)])
  function updateDistrict(x:number,z:number) {
    const prior=site.solids.length
    const south=site.ensureSouthDetail(z),north=site.ensureNorthDetail(x,z)
    if(!south && !north)return
    weather.refreshDistrictLighting()
    const added=site.solids.slice(prior)
    for(const floor of levelSolids)floor.push(...added)
    sun.shadow.needsUpdate=renderer.shadowMap.needsUpdate=true
  }
  function outdoorGroundHeight(x:number,z:number,feetY:number) {
    return site.southernLabGroundHeight?.(x,z,feetY) || site.scienceKerbHeight?.(x,z) ||
      site.rearCourtHeight?.(x,z) || building.groundHeight(x,z)
  }
  const groundAt=(x:number,z:number,floor:number)=>interior.groundHeight(x,z,floor) ?? outdoorGroundHeight(x,z,floor)
  const groundHeight=(x:number,z:number)=>groundAt(x,z,feet)
  const surface:WalkSurface={
    bounds: SITE_BOUNDS, solids: levelSolids[0],
    isWaterBlocked: site.isWaterBlocked, isBuildingBlocked:site.isBuildingBlocked,
    groundHeight, maxDrop: MAX_STEP_HEIGHT,
  }
  const civilians=new ServiceRobots(scene,{...surface,groundHeight:(x,z)=>groundAt(x,z,0)})
  const furniture=new Set(interior.furnitureZones.flatMap(zone=>zone.solids))
  const shotGeometry=campusBallistics(levelSolids,furniture,groundAt,campusCeiling)
  const flyer=new NeutralFlyer(scene,(x,z)=>groundAt(x,z,0))
  const battle=new Battle(scene,{
    ...shotGeometry,
    protectedDistance:(from,dir,limit)=>civilians.distanceToRay(from,dir,limit),
    blocked:(x,y,z,floor,r)=>levelSolids[storeyAt(floor)-1].some(b=>
      b.minX<x+r&&b.maxX>x-r&&b.minZ<z+r&&b.maxZ>z-r&&(!furniture.has(b)||y<floor+.98)),
  },[
    {room:'lecture',kind:'skimmer',x:-52.5,z:22.65,floor:FLOOR_ONE},
    {room:'lecture',kind:'warden',x:-56.2,z:26.5,floor:FLOOR_ONE},
    {room:'seminar',kind:'skimmer',x:50.5,z:22.75,floor:FLOOR_ONE},
    {room:'studio',kind:'warden',x:-53.5,z:25.5,floor:FLOOR_TWO},
    {room:'dfCorridor',kind:'skimmer',x:27.6,z:-5.8,floor:FLOOR_ONE},
    {room:'dfCorridor',kind:'skimmer',x:33.8,z:-3.0,floor:FLOOR_ONE},
    {room:'dfCorridor',kind:'skimmer',x:39.8,z:-4.95,floor:FLOOR_ONE},
    {room:'dfCorridor',kind:'skimmer',x:45.6,z:-3.2,floor:FLOOR_ONE},
    {room:'xfCorridor',kind:'skimmer',x:-25.5,z:-6.0,floor:FLOOR_ONE,zSway:.2},
    {room:'xfCorridor',kind:'skimmer',x:-25.5,z:-3.0,floor:FLOOR_ONE,zSway:.2},
    {room:'xfCorridor',kind:'skimmer',x:-33.5,z:-6.0,floor:FLOOR_ONE,zSway:.2},
    {room:'xfCorridor',kind:'skimmer',x:-33.5,z:-3.0,floor:FLOOR_ONE,zSway:.2},
  ],[flyer,civilians])
  const weapon=await createWeapon(renderer,scene)
  battle.setMuzzle(weapon.muzzleWorld)
  const camera = new THREE.PerspectiveCamera(68,1,.09,2350)
  camera.rotation.order = 'YXZ'
  const walker = new FirstPersonWalk()
  const brief=hudNode('brief')
  let sprint=false,crouch=false,indoor=false,started=false,trigger=false,ads=false
  let speed=0,lastStride=0,lookX=0,lookY=0,handX=0,handY=0,walked=0
  let weaponTime=0,kick=0,damageTime=0,hitTime=0,feedbackTime=0,notice='',bossEngaged=false
  if(params.get('mute')==='1')audio.setMuted(true)


  const target = new THREE.Vector3()
  const lookDirection = new THREE.Vector3()
  const bossAim = new THREE.Vector3()
  let hint: string | null = null
  let currentArea = ''
  function locationLabel(room = interior.roomAtPosition(camera.position)) {
    return room === 'outside' && site.outdoorLocation
      ? site.outdoorLocation(camera.position.x,camera.position.z) : interior.location(camera.position,room)
  }
  let mode: 'walk' | 'view' = 'view'
  let duskOverview = false
  let transportLanding = false
  const transportStart = reviewPose('transportLink')!
  let active = false, ready = false
  let frames = 0
  let stillTime: number | undefined
  const review = verify ? reviewPose(params.get('review')) : undefined
  const lightingPass = verify ? params.get('lighting') : null
  const lightMode = lightingPass==='poles' || lightingPass==='lit' ? lightingPass : 'full'
  function lightStreet(room:string,wet:boolean) {
    const seesStreet=room==='outside' || room==='tunnel' || room==='lecture' || room==='studio' || room==='seminar'
    if (site.streetLights?.update(camera.position.x,camera.position.z,wet && lightMode!=='poles',seesStreet)) {
      renderer.shadowMap.needsUpdate=true
    }
    site.lampReflections?.setEnabled(wet && lightMode==='full')
  }
  const requested = debugViews ? params.get('view') : null
  let view: ViewId = isView(requested) ? requested : 'front'
  const held = new Set<string>()
  const controls = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ControlLeft','ControlRight', 'ShiftLeft', 'ShiftRight', 'ArrowLeft', 'ArrowRight'])
  let pendingLock: symbol | null = null
  let legacyLockEvents = false
  let lockHelp = ''
  const locked = () => document.pointerLockElement === canvas
  function resize() {
    const width = viewport.clientWidth
    const height = viewport.clientHeight
    if (!width || !height) return
    camera.aspect = width / height
    // At campus-map altitude a centimetre-scale near plane loses the depth precision
    // needed to separate adjacent road surfaces. Keep close inspection at walking height.
    camera.near = Math.max(.09,(camera.position.y-20)*.025)
    const preset = views[view]
    // Preserve horizontal framing on a narrow device while keeping reference FOV at its own aspect.
    const ratio = Math.max(1, (duskOverview ? 16/9 : preset.aspect) / camera.aspect)
    const viewFov=transportLanding ? transportStart.fov : duskOverview ? (scope==='core'?61:45) : preset.fov
    camera.fov = mode === 'walk' ? review?.fov ?? 68 : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(viewFov / 2)) * ratio))
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
    cinema.setSize()
  }
  function clearInput() {
    pendingLock = null
    audio.setPlaying(false)
    held.clear()
    sprint=crouch=trigger=ads=false
    lookX=lookY=handX=handY=0
    lastStride=0
    legacyLockEvents = false
    lockHelp = ''
    active = false
    document.body.classList.remove('walking')
    if (locked()) document.exitPointerLock()
  }
  function updatePanel() {
    for (const button of buttons) button.setAttribute('aria-pressed', String(!duskOverview && mode === 'view' && button.dataset.view === view))
    sound.setAttribute('aria-pressed',String(!audio.muted))
    sound.textContent=audio.muted?'声音 · 关':'声音 · 开'
    reference.hidden = !debugViews || duskOverview || mode === 'walk' || !views[view].source
    if (reference.hidden) reference.removeAttribute('href')
    else reference.href = views[view].source
    walk.textContent=started?'继续探索':'开始探索'
    brief.hidden=active
    cockpit.hidden=!active||photo
    qualitySelect.disabled=!ready||started
    setText(place,currentArea)
    if(started) setText(hudNode('mission-description'),'已暂停。继续探索会保留当前地点、装备和状态。')
    readout.textContent = transportLanding ? '交通楼东街 · 黄昏小雨' : duskOverview ? '南广场 · 黄昏小雨' : mode === 'view' ? views[view].name + ' · ' + views[view].ref : active || !started ? currentArea : '已暂停 · '+currentArea
    if (pendingLock) readout.textContent = '正在锁定鼠标'
    if (lockHelp) readout.textContent = lockHelp
    openCampusLink.hidden = !lockHelp || window.self === window.top
    interactionHint.hidden = !hint || !active
    interactionHint.textContent = hint ?? ''
  }
  function showView(id: ViewId, overview=false, fromTransport=false) {
    clearInput()
    duskOverview = overview
    transportLanding = fromTransport
    view = id
    mode = 'view'
    hint = null
    weather.enable(overview)
    horizon.visible=overview
    site.setRainSurface?.(overview)
    sun.shadow.needsUpdate = true
    renderer.shadowMap.needsUpdate = true
    const preset = views[id]
    if (transportLanding) {
      camera.position.fromArray(transportStart.position)
      target.fromArray(transportStart.target)
    } else if (overview) {
      const entry=reviewPose(scope==='core'?'forecourtOblique':'front')!
      camera.position.fromArray(entry.position)
      target.fromArray(entry.target)
    } else {
      camera.position.fromArray(preset.position)
      target.fromArray(preset.target)
    }
    camera.lookAt(target)
    walker.reset()
    updateDistrict(camera.position.x,camera.position.z)
    lightStreet('outside',overview)
    interior.update(0,camera.position,overview)
    if (overview) weather.update(0,camera.position)
    resize()
    updatePanel()
  }
  function pause() {
    if (!active && !pendingLock) return
    clearInput()
    updatePanel()
  }
  function prepareWalk() {
    walker.reset()
    horizon.visible=true
    lookX=lookY=0
    updateDistrict(camera.position.x,camera.position.z)
    duskOverview = transportLanding = false
    if (mode === 'view') {
      mode = 'walk'
      weather.enable(true)
      site.setRainSurface?.(true)
    }
    weather.update(0,camera.position)
    interior.update(0,camera.position,true)
    const room = interior.roomAtPosition(camera.position)
    currentArea = locationLabel(room)
    lightStreet(room,true)
    site.updateReflections?.(room)
    placeOutdoorShadow(camera.position)
    sun.shadow.needsUpdate = renderer.shadowMap.needsUpdate = true
    hint = null
    resize()
  }
  function startLockedWalk() {

    if (mode === 'view') {
      if (transportLanding || (scope==='core' && duskOverview)) {
        feet = groundHeight(camera.position.x,camera.position.z)
        camera.position.y=feet+EYE_HEIGHT
      } else {
        const startZ = view === 'rear' ? -49 : 23
        feet = building.groundHeight(0,startZ)
        camera.position.set(0, EYE_HEIGHT + feet, startZ)
        camera.rotation.set(0.055, view === 'rear' ? Math.PI : 0, 0, 'YXZ')
      }
      prepareWalk()
    }
    active = started = true
    document.body.classList.add('walking')
    canvas.focus({ preventScroll: true })
    updatePanel()
  }
  function rejectLock(ticket:symbol) {
    if (pendingLock !== ticket) return
    clearInput()
    lockHelp = window.self !== window.top
      ? '当前预览未能锁定鼠标，请在独立标签页继续'
      : `鼠标未锁定。请点击「${walk.textContent}」重试，并允许浏览器锁定鼠标`
    updatePanel()
    walk.focus({preventScroll:true})
  }
  function enterWalk() {
    if (active) { pause(); return }
    if (pendingLock) return
    const ticket = Symbol()
    pendingLock = ticket
    lockHelp = ''
    // Request directly from the button/key event, before audio or scene work.
    // A denied or delayed grant must never leave the camera in an unlocked walk.
    try {
      const result = canvas.requestPointerLock()
      legacyLockEvents = !result
      result?.catch(() => rejectLock(ticket))
    } catch { rejectLock(ticket); return }
    audio.setPlaying(true)

    updatePanel()
  }
  walk.addEventListener('click',enterWalk)

  function toggleSound() {
    audio.setMuted(!audio.muted)

    updatePanel()
  }
  sound.addEventListener('click',toggleSound)
  buttons.forEach(button => button.addEventListener('click', () => {
    const id = button.dataset.view
    if (id && isView(id) && !started) showView(id)
  }))
  document.addEventListener('pointerlockchange', () => {
    if (locked()) {
      if (pendingLock) {
        pendingLock = null
        legacyLockEvents = false
        startLockedWalk()
      } else if (!active) document.exitPointerLock()
    } else if (active) pause()
  })
  document.addEventListener('pointerlockerror', () => {
    if (legacyLockEvents && pendingLock && !locked()) rejectLock(pendingLock)
  })
  window.addEventListener('blur',pause)
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })

  window.addEventListener('keydown', e => {
    if(e.metaKey || e.altKey || imaging.dialog.open)return
    if(e.code==='Escape'){pause();return}
    if(!active || !locked())return
    if(controls.has(e.code)){held.add(e.code);e.preventDefault();return}
    if(e.repeat)return
    switch(e.code){
      case 'Space': walker.jump();if(walker.altitude===0)audio.playAction('jump',!indoor);break
      case 'KeyM': toggleSound();break
      case 'KeyR': battle.reload();trigger=false;break
      case 'KeyE':
        camera.getWorldDirection(lookDirection)
        if(!site.stadiumGate?.interact(camera.position,lookDirection))interior.interact(camera.position,lookDirection)
        break

      default:return
    }
    e.preventDefault()
  })
  window.addEventListener('keyup',e=>held.delete(e.code))

  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('mousedown',e=>{
    if(!active||!locked())return
    if(e.button===0)trigger=true
    if(e.button===2)ads=true
  })
  window.addEventListener('mouseup',e=>{
    if(e.button===0)trigger=false
    if(e.button===2)ads=false
  })
  document.addEventListener('mousemove', e=>{
    if(!active || !locked())return
    const radians=.0023*lookScale*(ads?.68:1)
    lookX+=e.movementX*radians
    lookY+=e.movementY*radians
    handX+=e.movementX;handY+=e.movementY
  })

  new ResizeObserver(resize).observe(viewport)
  const overview=!requested && !review
  if (requested) showView(view)
  else {
    const transport=verify && params.get('start')==='transport'
    const x=transport?transportStart.position[0]:0,z=transport?transportStart.position[2]:23
    feet=groundAt(x,z,0)
    camera.position.set(x,feet+EYE_HEIGHT,z)
    if(transport)camera.lookAt(...transportStart.target)
    else camera.rotation.set(.055,0,0,'YXZ')
    prepareWalk()
  }
  if (review) {
    horizon.visible=true
    updateDistrict(review.position[0],review.position[2])
    mode = 'walk'
    camera.position.fromArray(review.position)
    feet = camera.position.y - EYE_HEIGHT
    camera.lookAt(target.fromArray(review.target))
    weather.enable(true)
    site.setRainSurface?.(true)
    weather.update(0,camera.position)
    interior.update(0,camera.position,true)
    lightStreet(interior.roomAtPosition(camera.position),true)
    sun.shadow.needsUpdate = true
    renderer.shadowMap.needsUpdate = true
    resize()
    updatePanel()
  }
  qualitySelect.addEventListener('change',()=>{
    if(started)return
    const next=new URL(location.href)
    next.searchParams.set('quality',qualitySelect.value)
    try {localStorage.setItem('imu-campus.quality',qualitySelect.value)} catch { /* The URL carries the selected tier. */ }
    location.replace(next.href)
  })
  if (verify) {

    const gl = renderer.getContext()
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
    const pos = (v: THREE.Vector3) => ({ x: v.x, y: v.y, z: v.z })
    Object.defineProperty(window, '__campus', { value: Object.freeze({
      freezeRainForPhoto: () => {stillTime=6},


      setImaging:imaging.apply, imagingPreset:imaging.preset,
      setSectionHook:(hook:SectionHook|undefined)=>{sectionHook=hook},
      setReviewPose:(eye:number[],aim:number[],fov:number)=>{
        if(!review || active)return
        camera.position.fromArray(eye)
        target.fromArray(aim);camera.lookAt(target);camera.fov=fov;camera.updateProjectionMatrix()
        feet=camera.position.y-EYE_HEIGHT
        updateDistrict(camera.position.x,camera.position.z)
      },
      checkStandShadow: async () => (await import('./review-lamp-shadow.ts')).checkStandShadow(renderer,scene),
      snapshot: () => {
      camera.updateMatrixWorld()
      const points = Object.entries({ ...building.landmarks, ...site.landmarks }).map(([key, world]) => {
        const v = world.clone().project(camera)
        return [key, { x: (v.x + 1) * canvas.width / 2, y: (1 - v.y) * canvas.height / 2,
          visible: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && Math.abs(v.z) <= 1 }]
      })
      return { mode, view, clipPlanes:[camera.near,camera.far], position: pos(camera.position), target: pos(mode === 'view' ? target : camera.getWorldDirection(new THREE.Vector3()).add(camera.position)),
        yaw: camera.rotation.y, pitch: camera.rotation.x, fov: camera.fov, paused: !active, locked: locked(), frames,
        firstPerson:{height:walker.eye,crouch,jump:walker.altitude,sprint},

        sceneId:scene.uuid,cameraId:camera.uuid,environmentId:building.group.uuid,
        fps:{...battle.snapshot(),civilians:civilians.snapshot(),equipped:mode==='walk'&&!photo,ads,viewmodel:weapon.status()},
        neutralFlyer:{...flyer.snapshot(),barVisible:!bossHud.hidden,barWidth:bossHealth.style.width},
        serviceClock:civilians.clockNow(),
        imaging:{...cinema.settings},hdrTarget:cinema.mainTarget.texture.type,hdrSamples:cinema.mainTarget.samples,
        speed,quality,scope,southDetail:site.hasSouthDetail(),
        shadowResolution:sun.shadow.mapSize.x,reflectionResolution:site.reflectionTarget.width,
        groundHeight: mode==='walk' ? feet : outdoorGroundHeight(camera.position.x,camera.position.z,camera.position.y-EYE_HEIGHT),
        drawCalls: renderer.info.render.calls,
        corridorReflection: {...interior.reflectionStats},
        location: locationLabel(), interior: interior.state(camera.position), interaction: hint,
        environment: mode === 'walk' || duskOverview ? 'dusk-rain' : 'neutral', sound:audio.reading(),
        precipitation: weather.precipitation(camera.position),
        lighting: {mode:lightMode,...site.streetLights?.snapshot()},
        exposure:renderer.toneMappingExposure, sunShadowCentre:pos(sun.target.position),
        triangles: renderer.info.render.triangles, webgl2: gl instanceof WebGL2RenderingContext,
        renderer: gpu, width: canvas.width, height: canvas.height, landmarks: Object.fromEntries(points) }
    } }) })
  }
  let previous = 0, visualKick=0
  const pressed = (code: string) => Number(held.has(code))
  function draw(time: number) {
    const elapsed=previous?Math.max(0,(time-previous)*.001):0
    const dt=Math.min(.10,elapsed)
    previous=time
    lastStride=0
    if(active) {
      updateDistrict(camera.position.x,camera.position.z)
      const ease=1-Math.exp(-65*dt)
      camera.rotation.y+= (pressed('ArrowLeft')-pressed('ArrowRight'))*1.6*dt-lookX*ease
      const pitch=THREE.MathUtils.clamp(camera.rotation.x-visualKick-lookY*ease,-1.42,1.42)
      kick*=Math.exp(-dt*11);visualKick=kick;camera.rotation.x=pitch+visualKick
      lookX*=1-ease;lookY*=1-ease
      crouch=held.has('ControlLeft')||held.has('ControlRight')
      sprint=!crouch&&!ads&&!trigger && (held.has('ShiftLeft')||held.has('ShiftRight')) && pressed('KeyW')>0
      const {x,z}=camera.position
      const oldAltitude=walker.altitude
      const precision=ads?.53:1
      walker.advance(dt,pressed('KeyW')-pressed('KeyS'),pressed('KeyD')-pressed('KeyA'),sprint,crouch,campusCeiling(x,z,feet)-feet)
      speed=walker.speed*precision
      surface.solids=levelSolids[storeyAt(feet)-1]
      const next=moveWalker(camera.position,walker.forward,walker.right,camera.rotation.y,speed*dt,surface,(a,b)=>{
        const floor=groundHeight(a,b)
        return floor+walker.eye+walker.altitude+.075<=campusCeiling(a,b,feet) &&
          !battle.blocks(a,b,floor) && !civilians.blocks(a,b,floor)
      })
      lastStride=Math.hypot(next.x-x,next.z-z)
      feet=groundHeight(next.x,next.z)
      camera.position.set(next.x,feet+walker.altitude+walker.eye+walker.bob,next.z)
      if(oldAltitude>0 && walker.altitude===0)audio.playAction('land',!indoor)
      const targetFov=ads?49:sprint?72:68
      camera.fov+=(targetFov-camera.fov)*(1-Math.exp(-12*dt))
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()

    if (mode === 'walk') {
      const gateMoving=site.stadiumGate?.update(active ? dt : 0,camera.position)
      if (site.stadiumGate?.shadowNeedsUpdate && site.streetLights?.invalidateNear(site.stadiumGate.shadowBounds)) {
        renderer.shadowMap.needsUpdate=true
      }
      const doorMoving=interior.update(active ? dt : 0,camera.position,true)
      weather.update(dt,camera.position,stillTime)
      const room=interior.roomAtPosition(camera.position)
      indoor=room!=='outside'
      lightStreet(room,true)
      site.updateReflections?.(room,gateMoving || doorMoving || lastStride>.1)
      if (active) {
        const sheltered=weather.precipitation(camera.position)==='sheltered'
        audio.update(camera.position.x,camera.position.z,room,sheltered)
        civilians.update(dt,camera.position,feet)
        battle.update(dt,camera,{trigger,ads,room,floor:feet})
        flyer.update(dt)
        walked+=lastStride
        if(walked>(sprint?1.55:1.42)&&walker.altitude===0){audio.play('step',room);walked=0}
        for(const event of battle.drainEvents()){
          audio.play(event,room)
          if(event==='shot')kick=Math.min(.039,kick+.009*(ads?.54:1))
          if(event==='hit')hitTime=.165
          if(event==='hurt')damageTime=.48
          if(event==='break'||event==='win'){
            notice=event==='win'?'本室机械单位已停机':'机械单位已损毁';feedbackTime=1.4
          }
        }
        const state=battle.status()
        const boss=flyer.snapshot()
        if(!bossEngaged&&boss.hp>0){
          camera.getWorldDirection(lookDirection)
          bossAim.set(boss.x,boss.y,boss.z).sub(camera.position)
          const range=bossAim.length()
          if(range>.1){
            bossAim.multiplyScalar(1/range)
            bossEngaged=lookDirection.dot(bossAim)>Math.cos(.17)&&
              shotGeometry.cast(camera.position,bossAim,range)>=range-.8
          }
        }
        if(boss.hp<boss.maxHp)bossEngaged=true
        bossHud.hidden=!bossEngaged||boss.hp<=0
        if(!bossHud.hidden){
          bossHealth.style.width=(100*boss.hp/boss.maxHp).toFixed(2)+'%'
          setText(bossHpLabel,`${Math.ceil(boss.hp)} / ${boss.maxHp}`)
        }
        weaponTime+=dt
        weapon.update(dt,{ads,sprint,speed,reload:state.reload,shots:state.shots,
          time:weaponTime,lookX:handX,lookY:handY},camera,battle.clearance(camera),sheltered?(room==='tunnel'?.73:.51):1)
        handX=handY=0
        damageTime=Math.max(0,damageTime-1.8*dt);hitTime=Math.max(0,hitTime-dt);feedbackTime-=dt
        setText(hpText,String(Math.ceil(state.hp)));hpTrack.style.width=state.hp+'%'
        setText(mag,String(state.mag).padStart(2,'0'));setText(stock,' / '+(state.reserve==='unlimited'?'∞':state.reserve))
        setText(weaponName,'R–24 紧凑长枪')
        charge.style.width=100*(state.reload||state.mag/state.capacity)+'%'
        reticle.classList.toggle('aiming',ads);damage.style.opacity=String(damageTime);hitMark.style.opacity=hitTime>0?'1':'0'
        setText(feedback,state.hp===0?'动力保护：退到安全处恢复':state.reload?'换弹中':feedbackTime>0?notice:state.mag===0?'R 换弹':'')
      }
      const area = locationLabel(room)
      camera.getWorldDirection(lookDirection)
      const action = active ? (site.stadiumGate?.interaction(camera.position,lookDirection)
        ?? interior.interaction(camera.position,lookDirection)) : null
      if (area !== currentArea || action !== hint) {
        currentArea = area
        hint = action
        updatePanel()
      }
    }
    if(duskOverview) {
      weather.update(dt,camera.position,stillTime)
      site.updateReflections?.('outside')
    }
    if (mode==='walk' || duskOverview) placeOutdoorShadow(camera.position)

    renderer.info.reset()
    if(mode==='walk') {
      // 东附一楼走廊地坪的局部平面反射。室外场景、远景与雨幕在反射绘制期间隐藏，
      // 室外水面与卫生间镜面因此不会在此次绘制中嵌套触发。
      interior.updateReflection(renderer,scene,camera,[site.group,horizon,weather.rainMesh])
    }
    if(mode==='walk'||duskOverview)cinema.render(scene,camera,stillTime??time*.001,sectionHook)
    else renderer.render(scene,camera)
    if(mode==='walk'&&!photo)weapon.draw()

    frames++

  }

  // Prepare furniture materials before the first door exposes them. The wet
  // plaza uses a second, linear render pass even when viewed from a classroom.
  // Rendering either pass while the other is still compiling can force the
  // driver to finish shaders synchronously during the first draw.
  readout.textContent = '正在准备校园光照'
  const screenPrograms = renderer.compileAsync(scene,camera)
  if (overview) audio.prepare()
  await screenPrograms
  if (site.reflectionTarget) {
    readout.textContent = '正在准备湿地反射'
    renderer.setRenderTarget(site.reflectionTarget)
    let ready
    try { ready = renderer.compileAsync(scene,camera) }
    finally { renderer.setRenderTarget(null) }
    await ready
  }
  if (interior.reflectionTargets.length) {
    // 反射范围裁剪在预热阶段一次建好：走廊盒外的静态对象在反射绘制时隐藏，
    // 横跨全校的实例批次换成只含走廊盒内实例的代理。
    // 静态容器：建筑外壳与室内样板的直接子对象才进反射烘焙。
    interior.prepareReflection(scene,[site.group,horizon,weather.rainMesh],[building.group,interior.group])
    readout.textContent = '正在准备走廊地坪反射'
    for (const target of interior.reflectionTargets) {
      renderer.setRenderTarget(target)
      let ready
      try { ready = renderer.compileAsync(scene,camera) }
      finally { renderer.setRenderTarget(null) }
      await ready
    }
  }
  // compileAsync links the shaders, but Three inspects their uniform/attribute
  // tables lazily on the first draw. Resolve them before a new street or room
  // can put a synchronous driver query in a player's frame.
  for (const program of renderer.info.programs ?? []) program.getUniforms()
  // Initialize buffers seen from the reverse facade before the first campus-wide turn.
  // Draw into one canvas pixel so the driver sees the same output pipeline as a walk.
  if (overview && !transportLanding) {
    const rear = destinations.find(point=>point.id==='rear')!
    const reverse = camera.clone()
    reverse.position.set(rear.x,rear.floor+EYE_HEIGHT,rear.z)
    reverse.lookAt(...rear.lookAt)
    reverse.fov = 68
    reverse.updateProjectionMatrix()
    const previousViewport = renderer.getViewport(new THREE.Vector4())
    const previousScissor = renderer.getScissor(new THREE.Vector4())
    const previousScissorTest = renderer.getScissorTest()
    try {
      renderer.setViewport(0,0,1,1)
      renderer.setScissor(0,0,1,1)
      renderer.setScissorTest(true)
      renderer.render(scene,reverse)
    } finally {
      renderer.setViewport(previousViewport)
      renderer.setScissor(previousScissor)
      renderer.setScissorTest(previousScissorTest)
    }
  }
  // Show one complete frame before enabling input, also on direct view links.
  const opening=interior.roomAtPosition(camera.position)==='outside'?1:.51
  weapon.update(.25,{ads:false,sprint:false,speed:0,reload:0,shots:0,time:0,lookX:0,lookY:0},camera,1.05,opening)
  await weapon.warmup()
  draw(0)
  renderer.setAnimationLoop(draw)
  ready = true
  walk.disabled = false
  updatePanel()
  if (review && params.get('profile') === '1') {
    const run = async () => {
      const { measureRenderCosts } = await import('./review-costs.ts')
      for(let i=0;i<140;i++) await new Promise(requestAnimationFrame)
      return measureRenderCosts(renderer,scene,camera)
    }
    Object.defineProperty(window,'__campusRenderCosts',{value:run()})
  }
}

openCampus().catch(error => {
  const alert = document.querySelector<HTMLDivElement>('#error')!
  alert.textContent = '三维场景加载失败。' + (error instanceof Error ? error.message : String(error))
  alert.hidden = false
  readout.textContent = '加载失败'
  console.error(error)
})
