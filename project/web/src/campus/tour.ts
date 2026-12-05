import * as THREE from 'three'
import {FirstPersonWalk} from '../first-person-walk.ts'
import {EYE_HEIGHT, MAX_STEP_HEIGHT, moveWalker, type WalkSurface} from '../movement.ts'
import {buildBuilding} from './building.ts'
import {createCinema} from './cinema.ts'
import {campusCeiling} from './head-clearance.ts'
import {campusHorizon} from './horizon.ts'
import {buildInterior} from './interior.ts'
import {FLOOR_ONE,FLOOR_TWO,FLOOR_THREE,storeyAt} from './interior-layout.ts'
import {loadParkedSedan} from './parked-sedan.ts'
import {ServiceRobots} from './service-robots.ts'
import {buildSite,SITE_BOUNDS} from './site.ts'
import {buildWeather} from './weather.ts'
import './tour.css'

const canvas=document.querySelector<HTMLCanvasElement>('#scene')!
const menu=document.querySelector<HTMLElement>('#menu')!
const start=document.querySelector<HTMLButtonElement>('#start-tour')!
const stopSelect=document.querySelector<HTMLSelectElement>('#tour-stop')!
const pauseButton=document.querySelector<HTMLButtonElement>('#pause-tour')!
const locationLabel=document.querySelector<HTMLElement>('#location')!
const prompt=document.querySelector<HTMLElement>('#interaction')!
const feedback=document.querySelector<HTMLElement>('#feedback')!
const errorPanel=document.querySelector<HTMLElement>('#load-error')!
const stops={
  plaza:{x:-2.0,z:20.1,yaw:.16,pitch:.08},
  lecture:{x:-55,z:18.35,yaw:Math.PI,pitch:0},
}
type StopName=keyof typeof stops

function setLabel(element:HTMLElement,text:string){
  if(element.textContent!==text)element.textContent=text
  element.hidden=!text
}

async function launch() {
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.25))
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  const scene=new THREE.Scene()
  scene.background=new THREE.Color(0xe2e9e9)
  scene.fog=new THREE.FogExp2(0xe2e9e9,.00115)
  const sky=new THREE.HemisphereLight(0xfffdf2,0xc3ced0,2.05)
  const sun=new THREE.DirectionalLight(0xfff5e4,2.25)
  sun.position.set(-115,148,106)
  sun.target.position.set(0,0,27)
  sun.castShadow=true
  sun.shadow.autoUpdate=false
  sun.shadow.needsUpdate=true
  Object.assign(sun.shadow.camera,{left:-105,right:105,top:104,bottom:-104,near:1,far:490})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.normalBias=.055
  sun.shadow.bias=-.00018
  scene.add(sky,sun,sun.target,campusHorizon())
  const camera=new THREE.PerspectiveCamera(68,1,.09,1550)
  camera.rotation.order='YXZ'
  const cinema=createCinema(renderer,'high',sun)
  const building=buildBuilding()
  const site=buildSite(scene,'high','core')
  const interior=buildInterior()
  scene.add(building.group,site.group,interior.group)
  const [car]=await Promise.all([loadParkedSedan(),site.forecourtReady])
  site.group.add(car)
  const weather=buildWeather(scene,sun,sky,building.group,site.group,
    [...building.roofRects,...site.roofRects],building.windPassage,'high')
  site.setRainSurface(true)
  weather.enable(true)

  let feet=0
  const levels=[FLOOR_ONE,FLOOR_TWO,FLOOR_THREE].map(floor=>[
    ...building.solidsAt(floor),...site.solids,...interior.solidsAt(floor),
  ])
  function ground(x:number,z:number,lastFloor:number){
    return interior.groundHeight(x,z,lastFloor) ?? (site.southernLabGroundHeight(x,z,lastFloor) ||
      site.scienceKerbHeight(x,z) || site.rearCourtHeight(x,z) || building.groundHeight(x,z))
  }
  const surface:WalkSurface={bounds:SITE_BOUNDS,solids:levels[0],maxDrop:MAX_STEP_HEIGHT,
    isWaterBlocked:site.isWaterBlocked,isBuildingBlocked:site.isBuildingBlocked,groundHeight:(x,z)=>ground(x,z,feet)}
  const fleet=new ServiceRobots(scene,{...surface,groundHeight:(x,z)=>ground(x,z,0)})
  const walker=new FirstPersonWalk()
  const keys=new Set<string>()
  const direction=new THREE.Vector3()
  let active=false,hasStarted=false,ready=false,wasLocked=false,dragging=false
  let currentStop:StopName='plaza',message='',messageUntil=0
  function placeVisitor(name:StopName){
    const stop=stops[name]
    feet=ground(stop.x,stop.z,0)
    walker.reset()
    camera.position.set(stop.x,feet+EYE_HEIGHT,stop.z)
    camera.rotation.set(stop.pitch,stop.yaw,0,'YXZ')
    camera.updateMatrixWorld()
    currentStop=name
  }
  function resize(){
    renderer.setSize(window.innerWidth,window.innerHeight,false)
    camera.aspect=window.innerWidth/window.innerHeight
    camera.updateProjectionMatrix()
    cinema.setSize()
  }
  window.addEventListener('resize',resize)
  resize()
  placeVisitor('plaza')

  function announce(text:string){
    message=text
    messageUntil=performance.now()+3500
    setLabel(feedback,text)
  }
  function room(){return interior.roomAtPosition(camera.position)}
  function doorHint(){
    camera.getWorldDirection(direction)
    return interior.interaction(camera.position,direction) || site.stadiumGate?.interaction(camera.position,direction)
  }
  function currentPrompt(){
    const door=doorHint()
    if(door)return door
    const cart=fleet.nearestForInspection(camera.position)
    if(!cart)return ''
    const number=cart.id.split('-').at(-1)
    return `E　${cart.paused?'恢复巡逻':'停车查看'} · 巡检车 ${number}`
  }
  function interact(){
    const door=doorHint()
    if(door){
      if(!site.stadiumGate?.interact(camera.position,direction))interior.interact(camera.position,direction)
      announce(door.replace(/^E\s*/,'').replace('开门','已打开').replace('关门','已关闭'))
      return
    }
    const result=fleet.toggleInspection(camera.position)
    if(result)announce(`巡检车 ${result.id.split('-').at(-1)} · ${result.paused?'已停车，扫描头正在检查':'已恢复自主巡逻'}`)
  }
  function pause(){
    if(!active)return
    active=false
    dragging=false
    keys.clear()
    walker.reset()
    if(document.pointerLockElement===canvas)document.exitPointerLock()
    menu.hidden=false
    pauseButton.hidden=true
    setLabel(prompt,'')
    setLabel(feedback,'')
    start.textContent='继续参观'
    start.focus({preventScroll:true})
  }
  start.addEventListener('click',()=>{
    if(!ready || active)return
    const selected=stopSelect.value as StopName
    if(!hasStarted || currentStop!==selected)placeVisitor(selected)
    hasStarted=true
    active=true
    menu.hidden=true
    pauseButton.hidden=false
    canvas.focus({preventScroll:true})
    try{canvas.requestPointerLock()?.catch(()=>{})}catch{/* Drag and arrow keys also rotate the view. */}
    setLabel(prompt,currentPrompt())
  })
  pauseButton.addEventListener('click',pause)
  document.addEventListener('pointerlockchange',()=>{
    const locked=document.pointerLockElement===canvas
    if(wasLocked && !locked)pause()
    wasLocked=locked
  })
  window.addEventListener('blur',pause)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
  window.addEventListener('keydown',event=>{
    if(!active)return
    if(event.code==='Escape'){event.preventDefault();pause();return}
    if(event.code==='KeyE'){event.preventDefault();if(!event.repeat)interact();return}
    if(event.code==='Space' || event.code.startsWith('Arrow'))event.preventDefault()
    keys.add(event.code)
    if(event.code==='Space' && !event.repeat)walker.jump()
  })
  window.addEventListener('keyup',event=>keys.delete(event.code))
  canvas.addEventListener('pointerdown',event=>{if(active && document.pointerLockElement!==canvas){dragging=true;canvas.setPointerCapture(event.pointerId)}})
  canvas.addEventListener('lostpointercapture',()=>{dragging=false})
  canvas.addEventListener('pointerup',()=>{dragging=false})
  document.addEventListener('mousemove',event=>{
    if(!active || (!dragging && document.pointerLockElement!==canvas))return
    camera.rotation.y-=event.movementX*.0023
    camera.rotation.x=THREE.MathUtils.clamp(camera.rotation.x-event.movementY*.0023,-1.38,1.38)
  })

  function move(dt:number){
    const {x,z}=camera.position
    const oldLength=site.solids.length
    const south=site.ensureSouthDetail(z),north=site.ensureNorthDetail(x,z)
    if(south || north){
      const extra=site.solids.slice(oldLength)
      for(const level of levels)level.push(...extra)
      weather.refreshDistrictLighting()
      sun.shadow.needsUpdate=renderer.shadowMap.needsUpdate=true
    }
    const centre=sun.target.position
    if(Math.abs(x-centre.x)>72 || Math.abs(z-centre.z)>72){
      const nextX=80*Math.round(x/80),nextZ=80*Math.round(z/80)
      sun.position.x+=nextX-centre.x
      sun.position.z+=nextZ-centre.z
      centre.set(nextX,0,nextZ)
      sun.shadow.needsUpdate=renderer.shadowMap.needsUpdate=true
    }
    const down=(key:string)=>Number(keys.has(key))
    camera.rotation.y+=(down('ArrowLeft')-down('ArrowRight'))*1.6*dt
    walker.advance(dt,down('KeyW')-down('KeyS'),down('KeyD')-down('KeyA'),
      keys.has('ShiftLeft')||keys.has('ShiftRight'),keys.has('ControlLeft')||keys.has('ControlRight'),campusCeiling(x,z,feet)-feet)
    surface.solids=levels[storeyAt(feet)-1]
    const next=moveWalker(camera.position,walker.forward,walker.right,camera.rotation.y,walker.speed*dt,surface,(a,b)=>{
      const floor=ground(a,b,feet)
      return floor+walker.eye+walker.altitude+.075<=campusCeiling(a,b,feet) && !fleet.blocks(a,b,floor)
    })
    feet=ground(next.x,next.z,feet)
    camera.position.set(next.x,feet+walker.eye+walker.altitude+walker.bob,next.z)
  }
  const snapshot=()=>({ready,paused:!active,position:{x:camera.position.x,y:camera.position.y,z:camera.position.z},
    yaw:camera.rotation.y,room:room(),nearestRobot:fleet.nearestForInspection(camera.position)??null,
    doors:Object.entries(interior.state(camera.position).doors).map(([id,open])=>({id,open})),robots:fleet.snapshot(),
    interaction:active?currentPrompt():'',message:performance.now()<messageUntil?message:'',error:errorPanel.textContent||null})
  if(new URLSearchParams(location.search).get('verify')==='1')Object.defineProperty(window,'__campusTour',{value:Object.freeze({snapshot})})
  let previous=0
  function frame(now:number){
    const dt=previous?Math.min(.10,(now-previous)/1000):0
    previous=now
    if(active)move(dt)
    camera.updateMatrixWorld()
    const moved=interior.update(active?dt:0,camera.position,true)
    const gateMoved=site.stadiumGate?.update(active?dt:0,camera.position)
    if(active)fleet.update(dt,camera.position,feet)
    const where=room()
    if(site.streetLights.update(camera.position.x,camera.position.z,true,where==='outside'||where==='tunnel'||where==='lecture'))renderer.shadowMap.needsUpdate=true
    site.lampReflections.setEnabled(true)
    site.updateReflections(where,moved||Boolean(gateMoved))
    weather.update(active?dt:0,camera.position)
    setLabel(locationLabel,where==='outside'?site.outdoorLocation(camera.position.x,camera.position.z):interior.location(camera.position,where))
    if(active)setLabel(prompt,currentPrompt())
    if(!active || now>=messageUntil)setLabel(feedback,'')
    cinema.render(scene,camera,now/1000)
    if(!ready){ready=true;start.disabled=false;start.textContent='开始参观'}
    requestAnimationFrame(frame)
  }
  frame(performance.now())
}
launch().catch(error=>{
  console.error(error)
  start.textContent='校园载入失败'
  setLabel(errorPanel,'请使用支持 WebGL 2 的浏览器打开本页，并确认已启用硬件加速。')
})
