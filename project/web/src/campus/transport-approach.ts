import * as THREE from 'three'
import type { Footprint } from '../movement.ts'
import type { MappedRoad } from './mapped-context.ts'
import { exteriorTexture } from './exterior-finishes.ts'

// © OpenStreetMap contributors, ODbL 1.0. See library-transport-map.geojson.
export const transportCrossPath:MappedRoad={id:1263803723,name:'',kind:'footway',
  points:[[-47,284.7],[-2.4,284.2],[-1.8,284.2]]}

// C126–132: pavement between the street and the entrances, rounded hedges,
// noticeboards and parked shared bicycles. Street furniture stations are estimates.
export function addTransportApproach(group:THREE.Group,paving:THREE.Material,
  plantTree:(x:number,z:number,height:number,index:number)=>void,
  prepareWetStone?:(stone:THREE.MeshStandardMaterial)=>void) {
  const boundary=new THREE.Shape([[-72,225],[-60,222],[-51.72,222],[-52.08,344],[-72,341]]
    .map(([x,z])=>new THREE.Vector2(x,-z)))
  const apronFinish=paving.clone()
  apronFinish.name='交通楼门前湿粗面石'
  if(apronFinish instanceof THREE.MeshStandardMaterial) {
    apronFinish.roughness=.78
    prepareWetStone?.(apronFinish)
  }
  const apron=new THREE.Mesh(new THREE.ShapeGeometry(boundary),apronFinish)
  apron.rotation.x=-Math.PI/2;apron.position.y=.019;apron.receiveShadow=true
  apron.name='C126–132 交通楼东侧连续铺地';group.add(apron)

  const solids:Footprint[]=[], transform=new THREE.Object3D()
  type Part={matrix:THREE.Matrix4;color:number}
  const boxes:Part[]=[],wheels:Part[]=[],hedges:Part[]=[],pots:Part[]=[]
  function put(parts:Part[],x:number,y:number,z:number,w:number,h:number,d:number,color:number,tilt=0) {
    transform.position.set(x,y,z);transform.rotation.set(0,0,tilt);transform.scale.set(w,h,d)
    transform.updateMatrix();parts.push({matrix:transform.matrix.clone(),color})
  }
  function obstacle(x:number,z:number,hx:number,hz:number) {
    solids.push({minX:x-hx,maxX:x+hx,minZ:z-hz,maxZ:z+hz})
  }
  // C126–127 shows the light kerb-side line and warmer centre markings.
  // Leave the mapped approach from the central plaza open at station 284.7.
  const roadX=(z:number)=>z<284.7?-46.8-(z-207.4)*.2/77.3:-47-(z-284.7)*.4/126.9
  for(const [start,end] of [[213,281.8],[287.5,343]]) {
    for(let z=start;z<end;z+=3) {
      const length=Math.min(3,end-z),mid=z+length/2
      for(const side of [-1,1]) put(boxes,roadX(mid)+side*3.09,.043,mid,.09,.009,length,0xc9c9b8)
    }
    for(let z=start+2;z<end-3;z+=9) put(boxes,roadX(z),.043,z,.105,.009,3,0xc4ad6e)
  }
  // Wheels face along the kerb, with the fronts of the bicycles in one row.
  const tyre=0x394244,chrome=0xa7b1aa,blue=0x5199ae
  for(const [z0,count] of [[246,7],[275.4,7],[316,10]]) {
    for(let i=0;i<count;i++) {
      const x=-56.92+.12*Math.sin(i*1.9),z=z0+i*.68
      for(const dx of [-.55,.55]) {
        put(wheels,x+dx,.36,z,.327,.327,.25,tyre)
        put(wheels,x+dx,.36,z,.294,.294,.16,chrome)
        for(let spoke=0;spoke<3;spoke++) {
          put(boxes,x+dx,.36,z,.57,.009,.015,chrome,spoke*Math.PI/3)
        }
      }
      function rod(ax:number,ay:number,bx:number,by:number,size:number,color:number) {
        put(boxes,x+(ax+bx)/2,(ay+by)/2,z,Math.hypot(bx-ax,by-ay),size,size,color,Math.atan2(by-ay,bx-ax))
      }
      rod(-.55,.36,-.13,.77,.04,blue);rod(-.55,.36,-.08,.36,.043,blue)
      rod(-.08,.36,-.16,.92,.044,blue);rod(-.08,.36,.36,.81,.052,blue)
      rod(.55,.36,.32,1.04,.042,chrome)
      put(boxes,x-.17,.94,z,.24,.06,.14,tyre)
      put(boxes,x+.32,1.05,z,.043,.042,.37,tyre)
      put(boxes,x+.48,.87,z,.23,.17,.25,i%6===1?0xa9a398:0x697c81)
    }
    obstacle(-56.91,z0+(count-1)*.34,.99,(count-1)*.34+.20)
  }
  const shrubTones=[0x647846,0x78874e,0x6e8050]
  for(const [z0,n] of [[229,3],[251,3],[274,5],[297,2],[303.1,2],[322,6]]) {
    const x=-63.6
    for(let i=0;i<n;i++) {
      const z=z0+i*1.66,h=1.19+.15*Math.sin(z)
      put(hedges,x,h*.53,z,1.08,h*.58,1.07,shrubTones[i%3])
      put(hedges,x+.18,h*.71,z+.22,.80,h*.40,.75,shrubTones[(i+1)%3])
    }
    obstacle(x,z0+(n-1)*.83,.91,(n-1)*.83+.92)
  }
  // C130.4 puts a low, irregular stone between two clipped shrubs. The
  // markings cannot be read at this resolution, so its face carries no text.
  const rockGeo=new THREE.IcosahedronGeometry(1,2),points=rockGeo.getAttribute('position'),rockColors:number[]=[]
  for(let i=0;i<points.count;i++) {
    const x=points.getX(i),y=points.getY(i),z=points.getZ(i)
    const n=Math.sin(x*3.1+y*5.4+z*1.7)*.075+Math.cos(z*4.1-x+y)*.055
    points.setXYZ(i,x*(1+n),Math.max(-.53,y*(1+n)+.13*z),z*(1+n))
    const tint=new THREE.Color(0xab9c89).lerp(new THREE.Color(0x877e77),.50+.45*Math.sin(4*x+7*y-1.7*z))
    rockColors.push(tint.r,tint.g,tint.b)
  }
  rockGeo.setAttribute('color',new THREE.Float32BufferAttribute(rockColors,3));rockGeo.computeVertexNormals()
  const rock=new THREE.Mesh(rockGeo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85}))
  rock.position.set(-63.4,.48,300.85);rock.scale.set(.81,.87,1.40)
  rock.castShadow=rock.receiveShadow=true;rock.name='C130.4 交通楼球篱间低景石';group.add(rock)
  obstacle(-63.4,300.85,.80,1.33)
  for(const z of [287.9,294.6,295.8]) {
    put(pots,-65.85,.26,z,.38,.49,.38,0xa18165)
    put(hedges,-65.85,.76,z,.40,.39,.42,shrubTones[1])
    obstacle(-65.85,z,.34,.35)
  }
  for(const z of [232.3,235.6]) {
    const x=-54.55
    for(const dz of [-1.45,1.45]) {
      put(boxes,x,1.07,z+dz,.075,2.14,.075,chrome)
      obstacle(x,z+dz,.045,.045)
    }
    put(boxes,x,1.36,z,.10,1.34,2.92,0xc3c4b9)
    put(boxes,x+.065,1.36,z,.03,1.20,2.78,z<234?0x536f8e:0xacc6c7)
    put(boxes,x+.09,1.86,z,.015,.13,2.61,0x6c939b)
    put(boxes,x+.09,1.25,z,.015,.42,.99,z<234?0x8aa1af:0x7caaad)
    for(let row=0;row<6;row++) {
      const width=.48+.11*(row%3)
      put(boxes,x+.105,1.71-row*.13,z-.78,.012,.016,width,0xb8c7bf)
      put(boxes,x+.105,1.64-row*.11,z+.74,.012,.015,.42+row%2*.19,0x829b9c)
    }
    put(boxes,x,2.12,z,.43,.10,3.08,0x9da69f)
    obstacle(x,z,.055,1.46)
  }
  // Tree row 1264848252 and two OSM woodland strips across the road.
  // C122–125 shows a wooded pavement and an open cross path between the stands.
  for(const [x,z,h,i] of [[-61.5,204,7.7,10],[-61.47,211,8.3,15],[-61.44,218.7,7.8,16],
    [-61.4,226.1,7.5,21],[-57,334.2,8.5,17],[-57.8,341.5,8.3,24]]) {
    plantTree(x,z,h,i)
  }
  for(const [north,south] of [[212,271.4],[295,397]]) {
    for(let z=north+3,i=0;z<south-2;z+=10.8,i++) {
      plantTree(-36.5+.4*Math.sin(i),z,6.5+(i%4)*.55,i+42)
      plantTree(-24.6-.7*Math.cos(i),z+2.4,7.1+(i%3)*.7,i+57)
    }
  }
  const leafGeometry=new THREE.IcosahedronGeometry(1,2)
  const position=leafGeometry.getAttribute('position'),colors:number[]=[]
  for(let i=0;i<position.count;i++) {
    const v=.82+.17*Math.abs(Math.sin(position.getX(i)*16+position.getZ(i)*9))
    colors.push(v*.97,v,v*.91)
  }
  leafGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  function batch(parts:Part[],geometry:THREE.BufferGeometry,roughness:number,name:string) {
    const m=new THREE.MeshStandardMaterial({roughness,vertexColors:geometry.hasAttribute('color')})
    if(geometry===leafGeometry) {
      m.onBeforeCompile=shader=>{
        shader.uniforms.leafSpray={value:exteriorTexture('foliage')}
        shader.vertexShader='varying vec2 shrubUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nshrubUV=uv;')
        shader.fragmentShader='uniform sampler2D leafSpray; varying vec2 shrubUV;\n'+shader.fragmentShader.replace(
          '#include <color_fragment>',`#include <color_fragment>
          vec4 leaves=texture2D(leafSpray,fract(shrubUV*vec2(6.,3.)));
          diffuseColor.rgb*=mix(vec3(.83,.87,.79),.96+leaves.rgb*1.15,leaves.a);`)
      }
    }
    const mesh=new THREE.InstancedMesh(geometry,m,parts.length)
    const color=new THREE.Color()
    parts.forEach((item,i)=>{mesh.setMatrixAt(i,item.matrix);mesh.setColorAt(i,color.setHex(item.color))})
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh)
  }
  batch(boxes,new THREE.BoxGeometry(),.73,'C127–132 交通楼停车区与路侧展板')
  batch(wheels,new THREE.TorusGeometry(1,.065,5,16),.83,'C131 交通楼停放的单车')
  batch(hedges,leafGeometry,.96,'C129–132 交通楼低矮球状树篱')
  batch(pots,new THREE.CylinderGeometry(1,.72,1,12),.86,'C131 门旁种植盆')
  return solids
}
