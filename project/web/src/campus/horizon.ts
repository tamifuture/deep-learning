import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// A16 shows grouped pale apartment blocks behind the campus and a low ridge.
// This scenic horizon is outside the walking area. Buildings and distant relief
// are estimated silhouettes. All positions remain in world space during a walk.
export function campusHorizon() {
  const group=new THREE.Group()
  group.name='A16 远景 · 推定城市天际线'
  let state=98173
  function rnd(){state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296}
  const blocks:THREE.Matrix4[]=[],tints:THREE.Color[]=[]
  const pose=new THREE.Object3D()
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:THREE.Color,yaw:number) {
    pose.position.set(x,y,z);pose.rotation.set(0,yaw,0);pose.scale.set(w,h,d);pose.updateMatrix()
    blocks.push(pose.matrix.clone());tints.push(color.clone())
  }
  // Leave gaps between neighbourhoods. Further banks have broader silhouettes.
  for(const [cx,cz,yaw] of [[-460,-430,-.16],[-210,-570,.03],[105,-565,.03],[390,-495,.14],
    [640,-270,.27],[680,145,.12],[670,520,-.1],[-585,82,-.22],[-563,458,-.09],[-230,975,.05],[280,1040,.2]]) {
    const count=3+Math.floor(rnd()*5),baseHeight=24+rnd()*30
    for(let i=0;i<count;i++) {
      const d=(i-count/2)*(28+rnd()*15),x=cx+Math.cos(yaw)*d,z=cz+Math.sin(yaw)*d+rnd()*32
      const h=baseHeight+Math.round((rnd()-.36)*5)*3.2,w=16+rnd()*14, depth=12+rnd()*8
      const tint=new THREE.Color().lerpColors(new THREE.Color(0x9b8d84),new THREE.Color(0xc6b6a1),rnd())
      box(x,h/2,z,w,h,depth,tint,yaw)
      box(x+.05*w,h+1,z,w*.77,2.2,depth*.80,tint.clone().multiplyScalar(.86),yaw)
      if(rnd()>.3)box(x+w*.12,h+2.74,z,3.6,1.45,3.1,tint,yaw)
    }
  }
  const mat=new THREE.MeshStandardMaterial({roughness:.94})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 skylinePosition; varying vec3 skylineNormal;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n skylinePosition=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;skylineNormal=inverseTransformDirection(transformedNormal,viewMatrix);')
    shader.fragmentShader='varying vec3 skylinePosition; varying vec3 skylineNormal;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float u=abs(skylineNormal.x)>.6 ? skylinePosition.z : skylinePosition.x;
      vec2 bay=vec2(u*.30,skylinePosition.y*.31);
      vec2 edge=min(fract(bay),1.-fract(bay));vec2 aa=min(vec2(.22),fwidth(bay));
      float pane=smoothstep(.17-aa.x,.17+aa.x,edge.x)*smoothstep(.19-aa.y,.19+aa.y,edge.y);
      float floorSeed=fract(sin(dot(floor(bay),vec2(2.171,5.319)))*2169.33);
      diffuseColor.rgb*=1.-(1.-abs(skylineNormal.y))*pane*(.27+floorSeed*.36);
    `)
  }
  const city=new THREE.InstancedMesh(new THREE.BoxGeometry(),mat,blocks.length)
  blocks.forEach((m,i)=>{city.setMatrixAt(i,m);city.setColorAt(i,tints[i])})
  group.add(city)
  const layers:THREE.BufferGeometry[]=[]
  for(let band=0;band<2;band++) {
    const positions:number[]=[],colors:number[]=[],ix:number[]=[]
    const radius=1190+band*355,segments=236
    for(let i=0;i<=segments;i++) {
      const a=-1.65+i/segments*3.48
      const crest=(72+31*Math.sin(3.8*a+.7+band)+14*Math.sin(a*11.2+.55*band)+6.3*Math.sin(23*a+1.8)+3*Math.sin(49*a))*Math.min(1,i/27,(segments-i)/26)
      for(let j=0;j<3;j++) {
        const r=radius-(2-j)*44, h=j===0?-10:crest*(j===1?.56:1)+band*21
        positions.push(Math.sin(a)*r,h,-Math.cos(a)*r)
        const c=new THREE.Color(j===2?(band?0x9997a3:0x858495):0x91919b)
        c.multiplyScalar(1+.022*Math.sin(4*a+band+j));colors.push(c.r,c.g,c.b)
      }
      if(i>0)for(let j=0;j<2;j++){const v=i*3+j;ix.push(v-3,v,v+1,v-3,v+1,v-2)}
    }
    const geometry=new THREE.BufferGeometry();geometry.setIndex(ix)
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));layers.push(geometry)
  }
  const ridge=new THREE.Mesh(mergeGeometries(layers),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,fog:false}))
  group.add(ridge);return group
}
