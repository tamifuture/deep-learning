import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as THREE from 'three'
import {buildSite,SITE_BOUNDS} from '../src/campus/site.ts'
import {scienceGutterShapes,scienceRoads} from '../src/campus/science-grounds.ts'
import {mappedRoads} from '../src/campus/mapped-context.ts'
import {streetLightLayout} from '../src/campus/street-light-layout.ts'
import {streetReflectionPoint} from '../src/campus/street-reflections.ts'
import {touchesWater,type SitePoint} from '../src/campus/site-plan.ts'
import {moveWalker} from '../src/movement.ts'

const site=buildSite(),world={...site,bounds:SITE_BOUNDS}
site.group.updateMatrixWorld(true)
function object(name:string) {
  const mesh=site.group.getObjectByName(name)
  assert.ok(mesh,name)
  return mesh
}
function hasSurface(mesh:THREE.Object3D,x:number,z:number) {
  return new THREE.Raycaster(new THREE.Vector3(x,5,z),new THREE.Vector3(0,-1,0)).intersectObject(mesh).length>0
}
function follow(points:SitePoint[]) {
  let [x,z]=points[0]
  for(const [nextX,nextZ] of points.slice(1)) {
    const dx=nextX-x,dz=nextZ-z
    const p=moveWalker({x,z},-dz,dx,0,Math.hypot(dx,dz),world)
    assert.ok(Math.hypot(p.x-nextX,p.z-nextZ)<1e-6,`blocked approaching (${nextX},${nextZ}) at (${p.x},${p.z})`)
    x=p.x;z=p.z
  }
}

test('the south ring connects the transport route, both divided arms, laboratory approaches and southeast return',()=>{
  const ring=mappedRoads.find(r=>r.id===1263691256)!
  const east=scienceRoads.find(r=>r.id===1265068063)!
  assert.ok(ring.points.some(([x,z])=>x===east.points[0][0]&&z===east.points[0][1]))
  const pavement=object('C144–153 实验楼外砖步道与南横街人行缘')
  const road=object('南端校园影像 · 道路与路口转角补面')
  for(const p of [[-16.8,515],[17.1,556],[51.2,572],[128,601.8],[350,602],[251,550],[474,620]] as SitePoint[])
    assert.ok(hasSurface(road,...p),`carriageway ${p}`)
  assert.equal(hasSurface(road,196.8,583),false,'the grass below the east parking aisle has no road')
  for(const p of [[22.5,545],[66.4,418],[68.6,435.3],[90.5,460.3],[90.5,550.5],[72.5,576.3],[292,608.0]] as SitePoint[])
    assert.ok(hasSurface(pavement,...p),`paving ${p}`)
  follow([[-47.2,341],[-47.4,411.6],[51.2,411.7],[48.5,424.7],[43,437.4],[34.5,448.7],
    [23.2,457],[18.3,461.3],[17.1,469],[17.1,601.8],[251,601.9],[292,601.9],[251,601.9],[250.6,405],[250.6,326.9]])
  follow([[-47.4,411.6],[-46.3,424.3],[-42,437],[-34.5,448],[-23.5,457.5],[-17.9,461.4],[-16.8,468],[-16.8,601.8]])
  follow([[66.4,411.7],[66.4,435.3],[68.7,435.3]])
})

test('the doorway curb is flush and the two accessible street lamp bases stop side-on movement',()=>{
  const kerb=object('南横街及实验楼 · 分节缘石与平缘通口')
  assert.equal(hasSurface(kerb,66.4,416.34),false)
  assert.equal(hasSurface(kerb,75,416.32),true)
  const near=streetLightLayout.find(l=>l.id==='science-south-water')!
  const [x,z]=near.pole
  const stopped=moveWalker({x,z:z-2.3},-1,0,0,4,world)
  assert.ok(Math.abs(stopped.z-(z-.16-.30))<1e-6)
  follow([[x,605.25],[308.6,606.1],[308.6,609.0],[x,609.0]])
  const east=streetLightLayout.find(l=>l.id==='science-east-1')!
  const side=moveWalker({x:east.pole[0]+3,z:east.pole[1]},0,-1,0,5,world)
  assert.ok(Math.abs(side.x-(east.pole[0]+.16+.30))<1e-6)
})

test('the C147 turn has one tangent kerb between the asphalt crescent and the brick footway',()=>{
  const stone=object('南横街及实验楼 · 分节缘石与平缘通口')
  const road=object('南端校园影像 · 道路与路口转角补面')
  const brick=object('C144–153 实验楼外砖步道与南横街人行缘')
  const radius=5.8,cx=21.45+radius,cz=596.9-radius
  function arc(r:number,theta:number):SitePoint {return [cx-r*Math.cos(theta),cz+r*Math.sin(theta)]}
  for(const j of [1.5,4.5,8.5]) {
    const a=j*Math.PI/20,edge=arc(radius,a),walking=arc(radius-1.1,a)
    assert.ok(hasSurface(stone,...edge) && Math.abs(site.scienceKerbHeight(...edge)-.135)<1e-6)
    assert.ok(hasSurface(brick,...walking) && !hasSurface(road,...walking))
    assert.ok(hasSurface(road,...arc(radius+.4,a)))
  }
  for(const point of [[21.45,595.4],[24.0,596.9]] as SitePoint[]) {
    assert.equal(hasSurface(stone,...point),false)
    assert.equal(site.scienceKerbHeight(...point),0)
  }
  follow(Array.from({length:11},(_,i)=>arc(radius-1.15,i*Math.PI/20)))
})

test('walking over a raised kerb reaches the stone top and returns to grade while the doorway stays flush',()=>{
  const kerb=object('南横街及实验楼 · 分节缘石与平缘通口')
  const surface={...world,groundHeight:site.scienceKerbHeight,maxDrop:.24}
  function cross(x:number) {
    let p={x,z:415.50}
    const heights:number[]=[]
    for(let i=0;i<32;i++) {
      p=moveWalker(p,-1,0,0,.055,surface)
      const hits=new THREE.Raycaster(new THREE.Vector3(p.x,1,p.z),new THREE.Vector3(0,-1,0)).intersectObject(kerb)
      const height=surface.groundHeight(p.x,p.z)
      assert.ok(Math.abs(height-(hits[0]?.point.y??0))<1e-6)
      heights.push(height)
    }
    assert.ok(Math.abs(p.z-417.26)<1e-7)
    return heights
  }
  const raised=cross(75)
  assert.equal(raised[0],0);assert.equal(raised.at(-1),0)
  assert.ok(Math.abs(Math.max(...raised)-.135)<1e-6)
  assert.ok(cross(66.4).every(h=>h===0))
  assert.equal(site.scienceKerbHeight(0,0),0)
})

test('the visible C153 lamp mirrors inside a local gutter mask and the remote planar pass requires nearby visible rainwater',()=>{
  const source=streetLightLayout.find(l=>l.id==='science-south-water')!
  const eye=new THREE.Vector3(287.6,1.65,606.3)
  const mark=streetReflectionPoint(eye,new THREE.Vector3(...source.emitter),.036)!
  const ring:SitePoint[]=scienceGutterShapes().at(-1)!.getPoints().map(p=>[p.x,-p.y])
  assert.ok(touchesWater(ring,mark.x,mark.z,0))
  assert.equal(touchesWater(ring,mark.x,602,0),false)
  const mirror=object('南广场中轴水景 R002 · 暂定尺寸') as THREE.Mesh
  const captureY:number[]=[]
  const renderer={getRenderTarget:()=>null,setRenderTarget:()=>{},xr:{enabled:false},
    shadowMap:{autoUpdate:true},state:{buffers:{depth:{setMask(){}}}},
    render(_scene:THREE.Scene,camera:THREE.Camera){captureY.push(camera.position.y)}} as unknown as THREE.WebGLRenderer
  function update(cameraX:number,lookX:number,wet:boolean) {
    site.setRainSurface(wet)
    const camera=new THREE.PerspectiveCamera(62,1.7,.09,160)
    camera.position.set(cameraX,1.65,606.3);camera.lookAt(lookX,0.04,606.32);camera.updateMatrixWorld()
    mirror.onBeforeRender(renderer,new THREE.Scene(),camera,mirror.geometry,mirror.material as THREE.Material,new THREE.Group())
  }
  update(287.6,295,false)
  update(237,295,true)
  update(281,270,true)
  assert.deepEqual(captureY,[])
  update(287.6,295,true)
  assert.equal(captureY.length,1)
  assert.ok(Math.abs(captureY[0]-(2*.036-1.65))<1e-9)
  assert.equal(mirror.matrixWorld.elements[13],.095)
})
