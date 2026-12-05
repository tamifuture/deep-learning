import * as THREE from 'three'
import { mappedBuildings } from './mapped-context.ts'
import { exteriorTexture } from './exterior-finishes.ts'
import type { SitePoint } from './site-plan.ts'

// M004 way 1264094953, east side facing service road 1263691277. C126–132
// shows overlapping red window blocks, buff returns and sheltered glass doors.
// The stations in metres, sill heights and offsets interpolate those views.
const coreDepth=4.2
const way=mappedBuildings.find(b=>b.id===1264094953)!
type SectionKind='red'|'tower'|'pale'|'entrance'|'link'
type Section={start:number;end:number;kind:SectionKind;ground:number}
const sections:Section[]=[
  {start:0,end:14,kind:'red',ground:.85},
  {start:14,end:21,kind:'pale',ground:3.45},
  {start:21,end:38,kind:'entrance',ground:2.20},
  {start:38,end:44.5,kind:'tower',ground:.12},
  {start:44.5,end:51,kind:'pale',ground:3.45},
  {start:51,end:62,kind:'red',ground:1.05},
  {start:62,end:69,kind:'entrance',ground:2.20},
  {start:69,end:94,kind:'link',ground:3.16},
  {start:94,end:101,kind:'tower',ground:.16},
  {start:101,end:107.5,kind:'pale',ground:3.45},
  {start:107.5,end:115,kind:'red',ground:1.10},
]
function facePoint(ring:readonly SitePoint[],station:number,depth:number):SitePoint {
  const [a,b]=[ring[1],ring[2]]
  return [a[0]+(b[0]-a[0])*station/(b[1]-a[1])-depth,a[1]+station]
}

export function transportCoreOutline(ring:SitePoint[]) {
  return [ring[0],facePoint(ring,0,coreDepth),facePoint(ring,115,coreDepth),...ring.slice(3)]
}

export function transportGroundOutline(ring:SitePoint[]) {
  return [ring[0],...sections.flatMap(s=>[
    facePoint(ring,s.start,s.ground),facePoint(ring,s.end,s.ground),
  ]),...ring.slice(3)]
}

// Each horizontal mask follows the visible lip at the middle of its section.
// The skew contributes under 4.4 cm of lateral error at the longest span's ends.
export const transportEntranceRoofs=sections.flatMap(s=>{
  if(s.kind==='pale' || s.kind==='tower') return []
  const lip=s.kind==='entrance'?-.95:.04
  const [x]=facePoint(way.points,(s.start+s.end)/2,0)
  return [{minX:x-s.ground-.05,maxX:x-lip,minZ:way.points[1][1]+s.start,maxZ:way.points[1][1]+s.end,
    top:s.kind==='entrance'?3.64:19.35}]
})

export function addTransportFront(group:THREE.Group,ring:SitePoint[],height:number) {
  const masonry:{matrix:THREE.Matrix4;color:number}[]=[], glass:typeof masonry=[]
  const stamp=new THREE.Object3D()
  const brick=0xab6655,brighterBrick=0xb87260,cream=0xcfbe9e,plinth=0xb6ad97
  const frame=0x524f49,tan=0x9f886e,metal=0xa6aaa1
  const panes=[0x758b94,0x8b9b9b,0x667a84,0x839093,0x718088]
  const streetAngle=Math.atan2(ring[2][0]-ring[1][0],ring[2][1]-ring[1][1])
  // wl and wr run in the walking direction; near and far are depths into the facade.
  function block(wl:number,wr:number,lo:number,hi:number,near:number,far:number,color:number,glazed=false) {
    const [x,z]=facePoint(ring,(wl+wr)/2,(near+far)/2)
    stamp.position.set(x,(lo+hi)/2,z)
    stamp.rotation.y=streetAngle
    stamp.scale.set(far-near,hi-lo,wr-wl)
    stamp.updateMatrix()
    const parts=glazed?glass:masonry
    parts.push({matrix:stamp.matrix.clone(),color})
  }
  function windows(s:Section,lo:number,hi:number,depth:number,pitch:number,color:number) {
    const bays=Math.max(1,Math.round((s.end-s.start)/pitch)),bay=(s.end-s.start)/bays
    const sill=lo+.73,head=hi-.68
    block(s.start,s.end,lo,sill,depth,coreDepth+.22,color)
    block(s.start,s.end,head,hi,depth,coreDepth+.22,color)
    for(let i=0;i<bays;i++) {
      const a=s.start+i*bay,b=a+bay,width=bay*(s.kind==='pale'?.54:.55)
      const left=(a+b-width)/2,right=left+width,mid=(left+right)/2
      block(a,left,sill,head,depth,coreDepth+.22,color)
      block(right,b,sill,head,depth,coreDepth+.22,color)
      block(left,right,sill,head,depth+.26,depth+.32,frame)
      const bar=head-.52,shade=(i+Math.round(lo/3.7))%panes.length
      block(left+.055,right-.055,bar+.04,head-.05,depth+.235,depth+.26,panes[(shade+2)%5],true)
      block(left+.055,mid-.025,sill+.05,bar-.035,depth+.235,depth+.26,panes[shade],true)
      block(mid+.025,right-.055,sill+.05,bar-.035,depth+.235,depth+.26,panes[(shade+1)%5],true)
      block(left-.02,right+.02,sill-.055,sill+.005,depth-.045,depth+.22,metal)
    }
  }
  function ground(s:Section) {
    const d=s.ground
    if(s.kind==='tower') {
      block(s.start,s.end,0,3.64,d,coreDepth+.22,brick)
      return
    }
    if(s.kind==='pale') {
      windows(s,0,3.64,d,2.55,cream)
      return
    }
    const count=Math.max(3,Math.round((s.end-s.start)/1.45)),bay=(s.end-s.start)/count
    // The glass plane is continuous, with matching contact at door height.
    block(s.start,s.end,0,3.64,d+.10,coreDepth+.22,plinth)
    for(let i=0;i<count;i++) {
      const a=s.start+i*bay,b=a+bay
      const doorway=s.kind==='entrance' && Math.abs(i-(count-1)/2)<1.4
      const sill=doorway?.045:.79
      block(a,b,0,sill,d,d+.12,plinth)
      block(a,b,3.03,3.64,d,d+.12,cream)
      block(a,b,sill,3.03,d+.02,d+.12,frame)
      block(a+.055,b-.055,sill+.05,2.26,d,d+.035,panes[(i+1)%5],true)
      block(a+.055,b-.055,2.32,2.98,d,d+.035,panes[(i+3)%5],true)
      if(doorway) {
        const handle=a+bay*.79
        block(handle-.018,handle+.018,.84,1.27,d-.045,d,metal)
      }
    }
    if(s.kind==='entrance') {
      block(s.start,s.end,3.13,3.64,-.95,coreDepth+.12,tan)
      block(s.start,s.end,3.12,3.18,-.985,-.91,0x5a5145)
      block(s.start,s.end,0,.035,-.95,d+.05,0xb4b0a3)
    }
  }
  for(const s of sections) {
    ground(s)
    if(s.kind==='link') {
      // A pale wall remains in the deep slot. The lower pair of red rows and
      // the single upper connecting row occupy two different street planes.
      windows(s,3.64,7.6,1.08,2.55,brick)
      windows(s,7.6,11.65,1.08,2.55,brighterBrick)
      windows(s,11.65,15.05,3.45,2.55,cream)
      windows(s,15.05,height+.15,.04,2.55,brighterBrick)
      block(s.start,s.end,11.58,11.66,1.02,coreDepth+.22,0x946d60)
      block(s.start,s.end,14.98,15.09,.04,coreDepth+.22,0x725e51)
    } else {
      const depth=s.kind==='pale'?s.ground:s.kind==='tower'?s.ground:.04
      const tint=s.kind==='pale'?cream:s.kind==='tower'?brick:brighterBrick
      const top=height+(s.kind==='tower'?1.35:s.kind==='pale'?-.40:.15)
      const pitch=s.kind==='tower'?3.3:s.kind==='pale'?2.60:2.88
      const windowSpan=s.kind==='tower'?{...s,end:s.end-1.03}:s
      if(s.kind==='tower') {
        // A narrow vertical glazed strip remains legible beside the stepped
        // red tower in C129. Its pale lettering is too small to transcribe.
        block(windowSpan.end,s.end,3.64,top,depth+.17,coreDepth+.22,frame)
        block(s.end-.14,s.end,3.64,top,depth,coreDepth+.22,tint)
        block(windowSpan.end,s.end,top-.17,top,depth,coreDepth+.22,tint)
      }
      for(let floor=0;floor<4;floor++) {
        const lo=3.64+(top-3.64)*floor/4, hi=3.64+(top-3.64)*(floor+1)/4
        windows(windowSpan,lo,hi,depth,pitch,tint)
        block(windowSpan.start,windowSpan.end,lo+.03,lo+.075,depth-.018,depth+.02,0xaf8c78)
        if(s.kind==='tower') {
          const mid=(lo+hi)/2
          block(windowSpan.end+.05,s.end-.17,lo+.04,mid-.04,depth+.13,depth+.17,panes[(floor+1)%5],true)
          block(windowSpan.end+.05,s.end-.17,mid+.04,hi-.17,depth+.13,depth+.17,panes[(floor+3)%5],true)
        }
      }
    }
  }
  const cube=new THREE.BoxGeometry()
  for(const [items,isGlass] of [[masonry,false],[glass,true]] as const) {
    const mat=new THREE.MeshStandardMaterial({roughness:isGlass?.36:.82,metalness:isGlass?.16:.025})
    if(isGlass) {
      mat.onBeforeCompile=shader=>{
        shader.uniforms.windowSky={value:exteriorTexture('sky')}
        shader.fragmentShader='uniform sampler2D windowSky;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 viewDir=normalize(vViewPosition);
          vec3 r=inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
          vec2 skyUV=vec2(atan(r.z,r.x)*.159155+.5,asin(clamp(r.y,-1.,1.))*.31831+.5);
          float grazing=1.-clamp(dot(viewDir,normal),0.,1.);
          outgoingLight+=texture2D(windowSky,skyUV).rgb*(.19+.27*grazing*grazing);
          #include <opaque_fragment>`)
      }
    } else {
      mat.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec3 panelWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`
          panelWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
          #include <project_vertex>`)
        shader.fragmentShader='varying vec3 panelWorld;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          vec2 cell=vec2((panelWorld.x+panelWorld.z)*1.08,panelWorld.y*2.15);
          cell.x+=.5*mod(floor(cell.y),2.);
          vec2 edge=min(fract(cell),1.-fract(cell)),aa=max(fwidth(cell),vec2(.004));
          vec2 seam=(1.-smoothstep(vec2(.005),aa+.008,edge))*(1.-smoothstep(.05,.32,aa));
          float variation=fract(sin(dot(floor(cell),vec2(11.71,29.23)))*4859.13);
          diffuseColor.rgb*=(.97+.045*variation)*(1.-.105*max(seam.x,seam.y));`)
      }
    }
    const mesh=new THREE.InstancedMesh(cube,mat,items.length)
    const tint=new THREE.Color()
    items.forEach((item,i)=>{mesh.setMatrixAt(i,item.matrix);mesh.setColorAt(i,tint.setHex(item.color))})
    mesh.name=isGlass?'C126–132 交通楼 · 退窗与玻璃门厅':'C126–132 交通楼 · 窗间墙、深檐和高处连接'
    mesh.castShadow=!isGlass;mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh)
  }
}
