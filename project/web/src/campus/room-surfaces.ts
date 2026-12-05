import {isPlayerTarget} from './primary-target.ts'
import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

// All graphics are drawn locally. No campus logo, photograph or third-party artwork is used.
type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void
function drawn(width: number, height: number, fallback: number, paint: Paint, basic = false) {
  if (typeof document === 'undefined') return new THREE.MeshBasicMaterial({color: fallback})
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  paint(ctx, width, height)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return basic ? new THREE.MeshBasicMaterial({map}) : new THREE.MeshStandardMaterial({map, roughness: .82})
}
const fonts = '"Microsoft YaHei","Noto Sans CJK SC",sans-serif'
function text(ctx:CanvasRenderingContext2D, message:string, x:number, y:number, size:number, color:string, family=fonts) {
  ctx.fillStyle = color
  const italic=family.startsWith('italic ')
  ctx.font = (italic?'italic ':'')+size+'px '+(italic?family.slice(7):family)
  ctx.fillText(message, x, y)
}
function stroke(ctx:CanvasRenderingContext2D, pts:number[][], color:string, width=2) {
  ctx.beginPath()
  pts.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y))
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}
function chalkboard(upper:boolean) {
  return drawn(1536,320,0x36564d,(c,w,h) => {
    const image = c.createImageData(w,h)
    let seed = 8271
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      seed = (Math.imul(1664525,seed)+1013904223)>>>0
      const n = (seed/0xffffffff-.5)*11 + 3*Math.sin(x/246+y/55)
      const p = 4*(x+y*w)
      image.data.set([53+n,79+n,70+n,255],p)
    }
    c.putImageData(image,0,0)
    for(let i=0;i<65;i++) {
      const x=i*223%w, y=i*97%h
      c.beginPath()
      c.moveTo(x,y)
      c.bezierCurveTo(x+65,y-32,x+45,y+24,x+165,y+3)
      c.strokeStyle='rgba(222,225,200,.035)'
      c.lineWidth=5+i%14
      c.stroke()
    }
    const chalk='#e7e9d9', yellow='#e0cf8a', blue='#a7d5d3'
    text(c, upper?'函数与导数':'向量的数量积',55,73,38,chalk)
    stroke(c,[[56,89],[322,87]],yellow,3)
    text(c, upper?'y = sin x':'a · b = |a| |b| cos θ',70,160,39,yellow,'italic Georgia,serif')
    text(c, upper?'dy / dx = cos x':'若 a ⊥ b ，则 a · b = 0',75,233,31,chalk)
    text(c, upper?'切线方向':'几何解释',588,70,29,blue)
    stroke(c,[[600,245],[857,245],[845,239]],chalk)
    stroke(c,[[600,245],[800,108],[787,110]],yellow,3)
    if (upper) stroke(c,Array.from({length:90},(_,i)=>[600+i*3.8,194-72*Math.sin(i/20)]),blue,3)
    else {
      c.setLineDash([6,6])
      stroke(c,[[800,109],[800,245]],blue)
      c.setLineDash([])
      c.beginPath(); c.arc(602,245,52,-.60,0); c.strokeStyle=blue;c.stroke()
      text(c,'θ',659,232,26,blue,'italic Georgia,serif')
    }
    text(c,'例  01',1050,69,30,yellow)
    text(c,upper?'x = π / 4':'a = ( 2, 1 )',1054,139,37,chalk,'italic Georgia,serif')
    text(c,upper?'cos (π / 4) = √2 / 2':'b = ( 1, 3 )',1054,202,37,chalk,'italic Georgia,serif')
    text(c,upper?'斜率 m = √2 / 2':'a · b = 5',1054,266,30,blue)
    for (const x of [505,989]) stroke(c,[[x,10],[x,310]],'#33463e',3)
  })
}
let artwork: ReturnType<typeof makeGraphics> | undefined
function makeGraphics() {
  const clock=drawn(256,256,0xeeece3,(c,w,h)=>{
    c.fillStyle='#f1f0e5'; c.fillRect(0,0,w,h)
    c.translate(128,128)
    for(let i=0;i<60;i++){
      c.save();c.rotate(i*Math.PI/30)
      stroke(c,[[0,-115],[0,i%5===0?-98:-108]],'#313c39',i%5===0?5:2)
      c.restore()
    }
    c.textAlign='center';c.textBaseline='middle'
    for(let i=1;i<=12;i++) text(c,String(i),76*Math.sin(i*Math.PI/6),-76*Math.cos(i*Math.PI/6),23,'#263a35','Arial,sans-serif')
    const hand=(angle:number,length:number,color:string,width:number)=>{
      c.save();c.rotate(angle); stroke(c,[[0,8],[0,-length]],color,width);c.restore()
    }
    hand(6.2*Math.PI/6,55,'#31393a',8);hand(12*Math.PI/30,88,'#31393a',5)
    c.fillStyle='#873c32';c.beginPath(); c.arc(0,0,6,0,2*Math.PI);c.fill()
  })
  const notice=drawn(768,448,0x49625c,(c,w,h)=>{
    c.fillStyle='#455e58'; c.fillRect(0,0,w,h)
    text(c,'教学公告',25,55,31,'#eeebda'); text(c,'TEACHING NOTICES',238,52,21,'#d7dfcb','Arial,sans-serif')
    for(let i=0;i<3;i++){
      const x=29+i*245
      c.fillStyle=['#e9e5d2','#efede2','#d7e3df'][i];c.fillRect(x,86,216,329)
      c.fillStyle='#9d6650'; c.beginPath();c.arc(x+108,94,4,0,2*Math.PI);c.fill()
      text(c,['课程安排','值日安排','课堂守则'][i],x+20,140,23,'#314746')
      for(let line=0;line<9;line++){
        const y=164+line*24
        stroke(c,[[x+20,y],[x+194-(line*37+i*17)%59,y]],'#8d9590',2)
      }
    }
  })
  const display=drawn(384,216,0x283f47,(c,w,h)=>{
    const g=c.createLinearGradient(0,h,w,0);g.addColorStop(0,'#243b48');g.addColorStop(1,'#456974');c.fillStyle=g;c.fillRect(0,0,w,h)
    text(c,'教学终端',24,91,24,'#cfdfdc');text(c,'18:12',24,156,56,'#d3e1df','Arial,sans-serif')
  },true)
  const timetable=drawn(448,288,0xdbded8,(c,w,h)=>{
    c.fillStyle='#eeeeE4';c.fillRect(0,0,w,h);c.fillStyle='#236159';c.fillRect(0,0,w,75)
    text(c,'七步洗手法',20,52,36,'#f3f0df')
    for(let i=0;i<7;i++){
      const x=15+(i%4)*105, y=100+Math.floor(i/4)*83
      c.strokeStyle='#4b7e74'; c.lineWidth=2; c.beginPath();c.arc(x+23,y+16,14,0,Math.PI*2);c.stroke()
      text(c,String(i+1),x+18,y+22,16,'#38635b','Arial')
      text(c,['内','外','夹','弓','大','立','腕'][i],x+47,y+24,21,'#405853')
    }
  })
  return {clock,notice,display,timetable,boards:[chalkboard(false),chalkboard(true)]}
}
export const roomGraphics = () => artwork ??= makeGraphics()

export function roomPicture(group:THREE.Group, material:THREE.Material, position:number[], size:number[], yaw=0, disc=false) {
  const geometry = disc ? new THREE.CircleGeometry(size[0]/2,40) : new THREE.PlaneGeometry(size[0],size[1])
  const panel = new THREE.Mesh(geometry,material)
  panel.position.set(position[0],position[1],position[2])
  panel.rotation.y=yaw
  group.add(panel)
}

export function washroomMirror(group:THREE.Group,x:number,y:number,z:number) {
  // One reflected view spans all three contiguous panels. The slim physical
  // dividers in front of it keep the reflections aligned across the joints.
  const mirror = new Reflector(new THREE.PlaneGeometry(3.18,.81), {
    color:0xb8bdb9, clipBias:.003, textureWidth:1024,textureHeight:576,multisample:2,
  })
  mirror.name='卫生间 · 银镜'
  mirror.position.set(x,y,z)
  const renderReflection=mirror.onBeforeRender.bind(mirror)
  let last=-Infinity
  const previousPosition=new THREE.Vector3(Infinity,Infinity,Infinity)
  const previousRotation=new THREE.Quaternion()
  mirror.onBeforeRender=(...args)=>{
    const [renderer,,camera]=args
    if(!isPlayerTarget(renderer.getRenderTarget())) return
    const now=performance.now()
    const moved=camera.position.distanceToSquared(previousPosition)>.0001 ||
      camera.quaternion.angleTo(previousRotation)>.002
    if(now-last<(moved ? 40 : 350)) return
    renderReflection(...args)
    last=now
    previousPosition.copy(camera.position)
    previousRotation.copy(camera.quaternion)
  }
  group.add(mirror)
}
