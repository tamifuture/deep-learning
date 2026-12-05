import * as THREE from 'three'
import { pineFoliage } from './pine-needles.ts'
import { exteriorTexture } from './exterior-finishes.ts'
import type { Footprint } from '../movement.ts'

import type { MappedRoad } from './mapped-context.ts'

// © OpenStreetMap contributors, ODbL. The last point of way 1263691254
// meets this curved service road; only the visible eastern part is included.
export const sportsStreetRoads:MappedRoad[] = [
  {id:1263691261,name:'',kind:'service',points:[[208.5,-336.1],[207.2,-349.7],
    [203.1,-357.3],[197.9,-361.7],[190.3,-362.9],[117.1,-360.4],[23.6,-357.3]]},
  {id:1263691287,name:'',kind:'cycleway',points:[[117.1,-275.5],[208.3,-275.3]]},
  {id:1263691262,name:'',kind:'service',points:[
    [117.2,-197.1],[117.2,-257],[117.1,-275.5],[117.1,-360.4],
  ]},
]

type Stamp = { matrix: THREE.Matrix4; tone: number }

// Ground-level details seen while walking north in V003, C22–46.
// The camera has no surveyed positions. Dimensions and spacing are estimates.
export function addSportsStreet(group: THREE.Group) {
  const solids: Footprint[] = []
  const transform = new THREE.Object3D()
  const boxes: Stamp[] = [], poles: Stamp[] = [], needles: Stamp[] = [], kerbs:Stamp[]=[]

  function place(batch: Stamp[], x:number, y:number, z:number,
    w:number, h:number, d:number, tone:number, yaw=0, pitch=0, roll=0) {
    transform.position.set(x,y,z)
    transform.rotation.set(pitch,yaw,roll,'YXZ')
    transform.scale.set(w,h,d)
    transform.updateMatrix()
    batch.push({matrix:transform.matrix.clone(), tone})
  }
  function solid(x:number,z:number,hw:number,hd:number) {
    solids.push({minX:x-hw,maxX:x+hw,minZ:z-hd,maxZ:z+hd})
  }
  function batch(stamps:Stamp[], geometry:THREE.BufferGeometry, name:string, roughness:number) {
    const mesh = new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({roughness}),stamps.length)
    const tint=new THREE.Color()
    stamps.forEach((item,i)=>{
      mesh.setMatrixAt(i,item.matrix)
      mesh.setColorAt(i,tint.setHex(item.tone))
    })
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    mesh.computeBoundingSphere()
    group.add(mesh)
  }

  // Uneven whorls of short needled branches make the dark pine silhouettes
  // seen against the brighter deciduous row, with pale-painted trunk bases.
  function pine(x:number,z:number,h:number,seed:number) {
    const random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296 }
    const radius=h*.022
    place(poles,x,h*.37,z,radius,h*.74,radius,0x725e4a)
    place(poles,x,.56,z,radius*1.07,1.10,radius*1.07,0xd4d2bf)
    solid(x,z,radius,radius)
    const side=new THREE.Vector3(),axis=new THREE.Vector3(),normal=new THREE.Vector3()
    const basis=new THREE.Matrix4()
    function spray(yaw:number,tilt:number,start:number,baseY:number,length:number,width:number,tone:number,bank:number) {
      side.set(Math.cos(yaw),0,-Math.sin(yaw))
      axis.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt))
      side.applyAxisAngle(axis,bank)
      normal.crossVectors(side,axis)
      transform.quaternion.setFromRotationMatrix(basis.makeBasis(side,axis,normal))
      transform.position.set(x+start*Math.sin(yaw)+axis.x*length/2,
        baseY+axis.y*length/2,z+start*Math.cos(yaw)+axis.z*length/2)
      transform.scale.set(width,length,1)
      transform.updateMatrix()
      needles.push({matrix:transform.matrix.clone(),tone})
    }
    for(let row=0;row<7;row++) {
      const t=row/7, level=h*(.22+t*.83), spread=h*(.37-.29*t)
      const angle=random()*Math.PI*2, count=8-row%3
      for(let i=0;i<count;i++) {
        const yaw=angle+i*2*Math.PI/count+random()*.32
        const reach=spread*(.83+random()*.37), tint=[0xd6dfc2,0xc6d7bf,0xd7ddb8][i%3]
        const tilt=-.19+.40*random()+.31*t, y=level+(.075*random()-.034)*h
        const limb=new THREE.Vector3(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt))
        const branchLength=reach*.79, r=h*(.0058-.0038*t)
        transform.position.set(x+limb.x*branchLength/2,y+limb.y*branchLength/2,z+limb.z*branchLength/2)
        transform.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP,limb)
        transform.scale.set(r,branchLength,r)
        transform.updateMatrix()
        poles.push({matrix:transform.matrix.clone(),tone:0x736b54})
        spray(yaw,tilt,.025,y,reach,reach*.79,tint,(random()-.5)*.68)
        spray(yaw+.17,tilt+.29,reach*.42,y+Math.sin(tilt)*reach*.42,
          reach*.69,reach*.55,0xe0e7d2,.48+random()*.52)
        spray(yaw-.30,tilt+.18,reach*.37,y+Math.sin(tilt)*reach*.37,
          reach*.55,reach*.45,0xc8d6b9,-.65-random()*.4)
      }
    }
    for(let i=0;i<5;i++) spray(i*1.35,1.10,0,h*.84,h*.18,h*.10,0xd9e6c8,i*.24)

  }
  for(const [i,z] of [-185,-173,-162,-151,-139,-127,-114,-103,-90,-81].entries())
    pine(195.7+.65*Math.sin(i*2.3),z,6.8+1.9*Math.sin(1.6+i*1.37),i+4703)
  for(const [i,z] of [-48,-35,-13,3,19,31].entries())
    pine(199.65+.5*Math.sin(i),z,6.6+i%3*.76,i+911)
  // Short split rubber sections seen immediately before the crossing in C31.
  for(let i=-5;i<=5;i++) {
    const x=207.58+i*.78, z=-56.2
    place(boxes,x,.065,z,.75,.067,.28,0x484943)
    for(const sign of [-1,1])
      place(boxes,x,.061,z+sign*.195,.75,.050,.15,i%2===0 ? 0xb39a54 : 0x73766c,0,-sign*.19)
  }

  // A cast kerb outlines the sidewalk. The interruptions coincide with the
  // mapped road mouths and the crossing from the south bend into the garden.
  for(const [from,to] of [[12,-56],[-71,-79.9],[-85.6,-191],[-202,-271]]) {
    for(const side of [-1,1]) {
      const blocks=Math.ceil((from-to)/.96), pitch=(from-to)/blocks
      for(let i=0;i<blocks;i++) {
        const z=from-(i+.5)*pitch, x=207.55-(z+60)*.0033+side*4.60
        const tones=[0xb9b5a8,0xb2b0a5,0xbcb7ad,0xb8b4a9]
        place(kerbs,x,.016,z,1,1,pitch-.009,tones[(i+Math.round(z*z))%4],-.0033)
      }
    }
  }
  for(const z of [5,-16,-41,-76,-94,-126,-156,-189,-219,-249]) {
    const x=207.55-(z+60)*.0033+4.35
    place(boxes,x,.040,z,.33,.013,.75,0x434640)
    for(const s of [-1,1]) {
      place(boxes,x+s*.154,.050,z,.025,.018,.75,0x747467)
      place(boxes,x,.050,z+s*.36,.290,.017,.029,0x737266)
    }
    place(boxes,x,.047,z,.019,.012,.70,0x58594e)
    for(let i=0;i<12;i++) place(boxes,x,.055,z-.323+i*.0585,.286,.016,.020,0x7b7c6d)
  }
  // C31 and C40 show three coloured collection bins grouped at the kerb.
  for(const [x,z] of [[214.45,-59.1],[201.0,-150.4]]) {
    for(const [i,tone] of [0x506f63,0x526f91,0xa55d4d].entries()) {
      const pz=z+i*.50
      place(boxes,x,.44,pz,.43,.80,.44,tone)
      place(boxes,x,.88,pz,.48,.11,.47,0x454d48)
      place(boxes,x-.224,.61,pz,.012,.135,.18,0xbfbdab)
    }
    solid(x,z+.50,.245,.75)
  }
  // C43–45 has a few cars parallel to the curb. Their positions, silhouettes
  // and colours give the street scale; no identifying marks are reproduced.
  const bodyVertices:number[]=[], bodyColors:number[]=[], glassMask:number[]=[], wheels:Stamp[]=[]
  type Vertex=[number,number,number]
  function car(x:number,z:number,paint:number,reverse:boolean) {
    const dir=reverse ? -1 : 1
    function point(side:number,y:number,along:number):Vertex { return [x+dir*side,y,z+dir*along] }
    function quad(a:Vertex,b:Vertex,c:Vertex,d:Vertex,tone:number,isGlass=false) {
      const color=new THREE.Color(tone)
      for(const v of [a,b,d,b,c,d]) {
        bodyVertices.push(...v)
        glassMask.push(isGlass ? 1 : 0)
        bodyColors.push(color.r,color.g,color.b)
      }
    }
    // Body stations run from tail to nose. The changes of width form the
    // bumpers, boot, shoulders and bonnet independently from the greenhouse.
    const sections=[[-2.23,.72,.69],[-1.99,.89,.82],[-1.08,.92,.91],
      [.88,.91,.89],[1.79,.85,.76],[2.20,.72,.66]]
    for(let i=0;i<sections.length-1;i++) {
      const [a,wa,ha]=sections[i], [b,wb,hb]=sections[i+1]
      quad(point(-wa,ha,a),point(wa,ha,a),point(wb,hb,b),point(-wb,hb,b),paint)
      for(const sign of [-1,1]) {
        quad(point(sign*wa,ha,a),point(sign*wb,hb,b),point(sign*(wb-.04),.37,b),point(sign*(wa-.04),.37,a),paint)
      }
    }
    for(const i of [0,sections.length-1]) {
      const [s,w,h]=sections[i]
      quad(point(-w,h,s),point(w,h,s),point(w-.04,.37,s),point(-w+.04,.37,s),paint)
      for(const side of [-1,1]) place(boxes,x+side*.52,.62,z+dir*s,.33,.13,.042,i===0 ? 0x914847:0xc8c6ad)
    }
    const glass=0x273c43
    const belt=(side:number,s:number)=>point(side*.855,.90,s)
    const roof=(side:number,s:number)=>point(side*.65,1.40,s)
    quad(belt(-1,-1.37),belt(1,-1.37),roof(1,-.70),roof(-1,-.70),glass,true)
    quad(roof(-1,-.70),roof(1,-.70),roof(1,.31),roof(-1,.31),paint)
    quad(roof(-1,.31),roof(1,.31),belt(1,1.01),belt(-1,1.01),glass,true)
    for(const sign of [-1,1]) {
      quad(belt(sign,-1.37),roof(sign,-.70),roof(sign,.31),belt(sign,1.01),glass,true)
      quad(belt(sign,-.22),roof(sign,-.20),roof(sign,-.11),belt(sign,-.12),0x3f4646)
      // Pale window trim, aperture pillars and a visible sill separate the
      // glass from the shoulder even on a blue-grey car in overcast light.
      place(boxes,x+dir*sign*.855,.904,z+dir*(-.18),.025,.035,2.41,0x9ba4a5)
      for(const offset of [-.86,.18]) place(boxes,x+dir*sign*.923,.76,z+dir*offset,.035,.038,.13,0x7f8b8d)
      place(boxes,x+dir*sign*.94,.99,z+dir*.71,.22,.13,.24,paint)
      for(const s of [-1.38,1.38]) {
        const wx=x+dir*sign*.87, wz=z+dir*s
        place(wheels,wx,.355,wz,.20,.325,.325,0x383c3a)
        place(wheels,wx+dir*sign*.105,.355,wz,.035,.175,.175,0x7a817f)
        for(let k=0;k<5;k++) {
          const a=2*k*Math.PI/5
          place(wheels,wx+dir*sign*.126,.355+.103*Math.sin(a),wz+.103*Math.cos(a),.012,.034,.040,0x434b4d)
        }
      }
    }
    place(boxes,x,.52,z+dir*2.202,.78,.17,.037,0x3d4749)
    place(boxes,x,.39,z+dir*2.19,1.23,.052,.09,0x8d9695)
    solid(x,z,.96,2.20)
  }
  car(201.6,-219.8,0x91a2a8,false)
  car(201.9,-240.0,0xd5d5c9,true)
  car(201.8,-251.5,0x68777f,false)
  const shells=new THREE.BufferGeometry()
  shells.setAttribute('position',new THREE.Float32BufferAttribute(bodyVertices,3))
  shells.setAttribute('color',new THREE.Float32BufferAttribute(bodyColors,3))
  shells.setAttribute('automotiveGlass',new THREE.Float32BufferAttribute(glassMask,1))
  shells.computeVertexNormals()
  const bodyMaterial=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.49,metalness:.12})
  bodyMaterial.onBeforeCompile=shader=>{
    shader.uniforms.vehicleSky={value:exteriorTexture('sky')}
    shader.vertexShader='attribute float automotiveGlass; varying float vCarGlass;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCarGlass=automotiveGlass;')
    shader.fragmentShader='uniform sampler2D vehicleSky; varying float vCarGlass;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 dir=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        vec2 uv=vec2(atan(dir.z,dir.x)*.159155+.5,asin(clamp(dir.y,-1.,1.))*.31831+.5);
        outgoingLight+=texture2D(vehicleSky,uv).rgb*mix(.038,.41,vCarGlass);
        #include <opaque_fragment>`)
  }
  const cars=new THREE.Mesh(shells,bodyMaterial)
  cars.castShadow=cars.receiveShadow=true
  cars.name='C43–45 路旁停放车辆 · 位置估算'
  group.add(cars)
  batch(wheels,new THREE.CylinderGeometry(1,1,1,14).rotateZ(Math.PI/2),'路边车辆 · 车轮',.83)
  const kerbProfile=new THREE.Shape()
  kerbProfile.moveTo(-.08,0);kerbProfile.lineTo(.08,0);kerbProfile.lineTo(.08,.090)
  kerbProfile.lineTo(.061,.110);kerbProfile.lineTo(-.061,.110);kerbProfile.lineTo(-.08,.090);kerbProfile.closePath()
  const kerbForm=new THREE.ExtrudeGeometry(kerbProfile,{depth:1,bevelEnabled:false}).translate(0,0,-.5)
  batch(kerbs,kerbForm,'C028 馆西街现浇路缘 · 分节倒角推定',.84)
  batch(boxes,new THREE.BoxGeometry(),'馆场街道 · 雨箅、减速带与路灯',.77)
  batch(poles,new THREE.CylinderGeometry(.79,1,1,9),'馆场街道 · 树干、白涂与灯杆',.86)
  const needleMaterial=pineFoliage()
  const branches=new THREE.InstancedMesh(new THREE.PlaneGeometry(),needleMaterial,needles.length)
  const needleTint=new THREE.Color()
  needles.forEach((spray,i)=>{
    branches.setMatrixAt(i,spray.matrix)
    branches.setColorAt(i,needleTint.setHex(spray.tone))
  })
  branches.name='网球园与球场路边 · 松形树的轮生枝叶'
  branches.castShadow=branches.receiveShadow=true
  branches.computeBoundingSphere()
  group.add(branches)

  // In V003 frame 971 all three faces can be read on the northbound approach.
  const signNames=['限速 20','禁止鸣笛','禁止停车']
  const signFaces=signNames.map((_,level)=>{
    if(typeof document==='undefined')
      return new THREE.MeshStandardMaterial({color:level===2 ? 0x416489 : 0xe5dfcb})
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=128
    const ctx=canvas.getContext('2d')!
    const signalRed='#bd4748', ink='#252d29'
    ctx.fillStyle=signalRed
    ctx.fillRect(0,0,128,128)
    ctx.fillStyle=level===2 ? '#355993' : '#edeadf'
    ctx.beginPath();ctx.arc(64,64,54,0,Math.PI*2);ctx.fill()
    if(level===0) {
      ctx.font='bold 65px Arial';ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.fillStyle=ink;ctx.fillText('20',64,68)
    } else {
      if(level===1) {
        // Flared bell, tubing and the rounded bulb of the horn silhouette.
        ctx.fillStyle=ink
        ctx.beginPath();ctx.moveTo(28,43)
        ctx.quadraticCurveTo(41,58,67,58);ctx.lineTo(77,58)
        ctx.lineTo(77,67);ctx.lineTo(62,67)
        ctx.quadraticCurveTo(40,67,28,78);ctx.closePath();ctx.fill()
        ctx.beginPath();ctx.ellipse(85,62,12,9,0,0,Math.PI*2);ctx.fill()
        ctx.strokeStyle=ink;ctx.lineWidth=4
        ctx.beginPath();ctx.moveTo(81,69)
        ctx.bezierCurveTo(80,82,53,81,51,67);ctx.stroke()
      }
      ctx.strokeStyle=signalRed;ctx.lineWidth=9
      ctx.beginPath();ctx.moveTo(25,25);ctx.lineTo(103,103)
      if(level===2) { ctx.moveTo(103,25);ctx.lineTo(25,103) }
      ctx.stroke()
    }
    const map=new THREE.CanvasTexture(canvas)
    map.colorSpace=THREE.SRGBColorSpace
    return new THREE.MeshStandardMaterial({map,roughness:.58})
  })
  const disc=new THREE.CircleGeometry(.235,28)
  const reverse=new THREE.MeshStandardMaterial({color:0x87928d,roughness:.66,side:THREE.BackSide})
  for(const [x,z] of [[213.5,-75.5],[214.05,-193.3]]) {
    const post=new THREE.Mesh(new THREE.CylinderGeometry(.044,.056,3.5,10),
      new THREE.MeshStandardMaterial({color:0x969c94,roughness:.7}))
    post.position.set(x,1.75,z);post.name='沿街圆形标志杆';group.add(post)
    for(let level=0;level<3;level++) {
      const face=new THREE.Mesh(disc,signFaces[level])
      face.rotation.y=-.28
      face.position.set(x,2.28+.47*level,z+.062)
      face.name='V003 '+signNames[level]+'标志'
      face.add(new THREE.Mesh(disc,reverse))
      group.add(face)
    }
    solid(x,z,.065,.065)
  }
  return solids
}
