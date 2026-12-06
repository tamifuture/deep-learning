import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { FLOOR_ONE } from './interior-layout.ts'

export function buildForgeTerminal(){
  const group=new T.Group()
  group.position.set(-25,FLOOR_ONE,-6.70)
  const shell=new T.MeshStandardMaterial({color:0x343c40,metalness:.59,roughness:.47})
  const brass=new T.MeshStandardMaterial({color:0xd38b49,metalness:.48,roughness:.33})
  function box(w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material){
    const mesh=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,.028),m)
    mesh.position.set(x,y,z);group.add(mesh)
  }
  box(.96,.78,.15,0,1.49,0,shell);box(.042,.73,.165,-.434,1.49,.008,brass)
  const c=document.createElement('canvas');c.width=640;c.height=384
  const g=c.getContext('2d')!
  g.fillStyle='#10262c';g.fillRect(0,0,c.width,c.height)
  g.fillStyle='#f0aa63';g.fillRect(31,35,13,82);g.font='bold 38px Consolas';g.fillText('ARC FOUNDRY',65,84)
  g.fillStyle='#e1e8da';g.font='bold 60px Microsoft YaHei';g.fillText('机械试验场',33,205)
  g.strokeStyle='#519ca1';g.lineWidth=3;g.beginPath();g.moveTo(34,246);g.lineTo(600,246);g.stroke()
  g.font='31px Microsoft YaHei';g.fillStyle='#b9dfd4';g.fillText('E   接入模拟舱',38,322)
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace
  const screen=new T.Mesh(new T.PlaneGeometry(.78,.50),new T.MeshBasicMaterial({map:texture,toneMapped:false}))
  screen.position.set(.02,1.49,.088);group.add(screen)
  const point=new T.Vector3(-25,FLOOR_ONE+1.49,-6.6),dir=new T.Vector3(),forward=new T.Vector3()
  return {group,point,spawn:new T.Vector3(-25,FLOOR_ONE+1.65,-4.35),near(camera:T.Camera){
    dir.subVectors(point,camera.position)
    return dir.lengthSq()<8 && camera.getWorldDirection(forward).dot(dir.normalize())>.55
  }}
}
