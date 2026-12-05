import * as THREE from 'three'
import {exteriorTexture} from './exterior-finishes.ts'
import {polygonBlocker,type SitePoint} from './site-plan.ts'
import {WALKER_RADIUS,type Footprint} from '../movement.ts'

// M003 projection, rounded to 0.1 m, © OpenStreetMap contributors (ODbL).
// North and south college POIs share way 1265068062. Way 1328780574 is
// a separate western hall, with open courts between it and the main wings.
export const southernLabFootprint:SitePoint[]=[
  [73.2,447],[73.2,424.3],[175.1,424.7],[175,493.6],[139.1,493.4],[139,518],
  [174.9,518.1],[174.8,588.4],[72.1,588],[72.1,565.2],[161.5,565.5],[161.6,540.1],
  [121.6,539.9],[121.8,471.7],[162.2,471.9],[162.2,447.3],
]
export const southernHallFootprint:SitePoint[]=[[96.8,539.6],[72.5,539.5],[72.8,471.3],[97.1,471.5]]
const upper=13.4
const northDoor={west:73.2,axis:435.3,back:74.80,half:3.35}
const southDoor={west:72.1,axis:576.3,back:73.45,half:3.05}
const entryStep={x:68.8,tread:.50,rise:.15,count:4,half:4.00}
const courtStair={x:92.76,tread:.54,rise:.165,count:16}
const courtFlights=[[457.3,463.3],[547.5,553.5]] as const
const courtDeck={minX:101.40,maxX:110.80,minZ:447.10,maxZ:565.32}
const deckHeight=courtStair.count*courtStair.rise

export const southernLabRoofs=[
  {minX:70.7,maxX:northDoor.back,minZ:northDoor.axis-northDoor.half,maxZ:northDoor.axis+northDoor.half,top:3.72},
  {minX:71.4,maxX:southDoor.back,minZ:southDoor.axis-southDoor.half,maxZ:southDoor.axis+southDoor.half,top:3.48},
  {...courtDeck,top:deckHeight},
]

export function southernLabGroundHeight(x:number,z:number,feet=0) {
  if(Math.abs(z-northDoor.axis)<=entryStep.half && x>=entryStep.x && x<=northDoor.back)
    return Math.min(entryStep.count,1+Math.floor((x-entryStep.x)/entryStep.tread+1e-9))*entryStep.rise
  if(courtFlights.some(([a,b])=>z>=a && z<=b) && x>=courtStair.x && x<courtDeck.minX)
    return Math.min(courtStair.count,1+Math.floor((x-courtStair.x)/courtStair.tread+1e-9))*courtStair.rise
  if(feet>=deckHeight-.24 && x>=courtDeck.minX && x<=courtDeck.maxX && z>=courtDeck.minZ && z<=courtDeck.maxZ) {
    const stairMouth=courtFlights.some(([a,b])=>z>=a+WALKER_RADIUS && z<=b-WALKER_RADIUS)
    const clearEast=courtDeck.maxX-.15-.11-WALKER_RADIUS
    const clearWest=stairMouth?courtDeck.minX:courtDeck.minX+.13+.11+WALKER_RADIUS
    if(x>=clearWest && x<=clearEast) return deckHeight
  }
  return 0
}

type Edge={length:number; yaw:number; point:(s:number,d:number)=>SitePoint}
function edge(a:SitePoint,b:SitePoint):Edge {
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]),tx=(b[0]-a[0])/length,tz=(b[1]-a[1])/length
  return {length,yaw:-Math.atan2(tz,tx),point:(s,d)=>[a[0]+s*tx-d*tz,a[1]+s*tz+d*tx]}
}
type Bay={a:number;b:number;depth:number;kind:'wall'|'door'|'glass'}
function spans(i:number,e:Edge):Bay[] {
  const end=e.length
  if(i===0 || i===8) {
    const door=i===0?northDoor:southDoor,start=southernLabFootprint[i][1]-door.axis
    return [{a:0,b:start-door.half,depth:0,kind:'wall'},
      {a:start-door.half,b:start+door.half,depth:door.back-door.west,kind:'door'},
      {a:start+door.half,b:end,depth:0,kind:'wall'}]
  }
  if([1,7,9,15].includes(i)) {
    const reversed=i===7 || i===15,a=reversed?end-17.50:1.45,b=reversed?end-1.45:17.50
    return [{a:0,b:a,depth:0,kind:'wall'},{a,b,depth:.98,kind:'glass'},{a:b,b:end,depth:0,kind:'wall'}]
  }
  return [{a:0,b:end,depth:0,kind:'wall'}]
}

const exterior=southernLabFootprint.map((p,i)=>edge(p,southernLabFootprint[(i+1)%southernLabFootprint.length]))
const contact=southernLabFootprint.flatMap((_,i)=>spans(i,exterior[i]).flatMap(b=>[
  exterior[i].point(b.a,b.depth),exterior[i].point(b.b,b.depth)]))
export const southernLabBlocked=polygonBlocker([contact,southernHallFootprint])

export function southernFacadeMaterial(glass:boolean,wet:{value:number},roomBackings=false) {
  const material=new THREE.MeshStandardMaterial(glass?{roughness:.23,metalness:.10}:{roughness:.83})
  const coordinates='varying vec3 labP; varying vec3 labN;\n'+
    (roomBackings?'varying vec2 paneUV; varying float baySeed;\n':'')
  material.onBeforeCompile=shader=>{
    shader.uniforms.labWet=wet
    shader.uniforms.labSample={value:exteriorTexture(glass?'sky':'granite')}
    shader.vertexShader=coordinates+(roomBackings?'attribute float roomId;\n':'')+shader.vertexShader.replace('#include <project_vertex>',`
      ${roomBackings?'paneUV=uv; baySeed=fract(sin(roomId*2.783+13.161)*4281.197);':''}
      vec4 surfacePosition=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        surfacePosition=instanceMatrix*surfacePosition;
      #endif
      labP=(modelMatrix*surfacePosition).xyz;
      labN=inverseTransformDirection(transformedNormal,viewMatrix);
      #include <project_vertex>`)
    shader.fragmentShader=coordinates+'uniform float labWet; uniform sampler2D labSample;\n'+shader.fragmentShader
    if(glass) {
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        // Dark backing to closed panes. Local lamps and sun still light the glass.
        diffuseColor.rgb*=mix(vec3(.50,.53,.50),vec3(.26,.28,.24),labWet);`)
      shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        vec3 skyNormal=normalize(labN), toEye=normalize(cameraPosition-labP);
        vec3 direction=reflect(-toEye,skyNormal);
        vec2 spherical=vec2(atan(direction.z,direction.x)*.15915494+.5,
          asin(clamp(direction.y,-1.,1.))*.31830989+.5);
        vec3 overcast=texture2D(labSample,spherical).rgb;
        vec3 neutral=mix(vec3(.048,.058,.054),vec3(.34,.37,.39),smoothstep(-.08,.34,direction.y));
        float grazing=1.-clamp(abs(dot(skyNormal,toEye)),0.,1.);
        float reflectance=.16+.63*pow(grazing,4.);
        reflectedLight.indirectSpecular+=mix(neutral,overcast,labWet)*reflectance;
        ${roomBackings?`
          // Plausible blinds and lining behind opaque proxy panes. V003 gives
          // relative bay contrast, but no observations of the rooms at dusk.
          vec3 tangent=vec3(-skyNormal.z,0.,skyNormal.x);
          vec2 deeper=paneUV-.23*vec2(dot(tangent,toEye),toEye.y)/max(.25,abs(dot(skyNormal,toEye)));
          float backFace=smoothstep(-.04,.12,min(min(deeper.x,1.-deeper.x),min(deeper.y,1.-deeper.y)));
          float blind=step(.53,baySeed)*smoothstep(.39+.30*baySeed,.43+.30*baySeed,deeper.y);
          float warm=smoothstep(.84,.97,baySeed);
          vec3 lining=mix(vec3(.022,.035,.043),vec3(.095,.075,.054),warm);
          vec3 shade=mix(vec3(.061,.067,.064),vec3(.112,.102,.079),baySeed);
          reflectedLight.indirectSpecular+=labWet*(mix(lining*(.28+.72*backFace),shade,blind)
            +overcast*(.12+.32*baySeed))*(.87+.13*backFace);
        `:''}`)
    } else {
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        // Estimated panel modules in metres. Box UVs would stretch the same
        // pattern over both a 100 m street wall and a narrow window return.
        vec3 facing=abs(normalize(labN));
        vec2 plane=vec2(facing.z>facing.x?labP.x:labP.z,labP.y);
        vec2 module=vec2(1.24,.49);
        vec2 cell=plane/module, pixel=max(fwidth(plane),vec2(.0001));
        cell.x+=.50*mod(floor(cell.y),2.);
        vec2 toJoint=min(fract(cell),1.-fract(cell))*module;
        vec2 seam=1.-smoothstep(vec2(.006)-.5*pixel,vec2(.014)+.5*pixel,toJoint);
        seam*=min(vec2(1.),.031/pixel);
        float joint=max(seam.x,seam.y);
        vec2 id=floor(cell);
        float variation=fract(sin(dot(id,vec2(12.37,25.91)))*13758.53)-.5;
        float resolved=1.-smoothstep(.15,.75,max(pixel.x/module.x,pixel.y/module.y));
        float redWall=smoothstep(.055,.13,diffuseColor.r-diffuseColor.b)*(1.-smoothstep(.46,.78,facing.y));
        float grain=texture2D(labSample,plane*.36).r-.32;
        vec3 clay=(vec3(1.)+resolved*variation*vec3(.100,.068,.054))*
          (1.+grain*.105)*mix(1.,.78,joint)*mix(1.,.94,labWet);
        diffuseColor.rgb*=mix(vec3(1.),clay,redWall);`)
    }
  }
  material.customProgramCacheKey=()=>roomBackings?'south-court-recessed-glass':glass?'south-lab-sky-glass':'south-lab-cladding'
  return material
}

// C142–147 show the brick wing ends, recessed dark glazing and the thin
// upright bays. The roof steps and western hall follow the campus design
// rendering and aerial image. Heights, stair counts and door stations are estimates.
export function addSouthernLabs(group:THREE.Group,wet={value:0}) {
  const lab=new THREE.Group()
  lab.name='南校区实验楼 A 座 · 北化工与南生态';lab.userData.osmWay=1265068062
  group.add(lab)
  const hall=new THREE.Group()
  hall.name='西侧独立低楼 · 院落及折面屋顶';hall.userData.osmWay=1328780574
  group.add(hall)
  type Piece={matrix:THREE.Matrix4;color:number}
  const masonry:Piece[]=[],panes:Piece[]=[],frame:Piece[]=[],steps:Piece[]=[]
  const stamp=new THREE.Object3D(),unit=new THREE.BoxGeometry()
  const brick=0x94624c,darkBrick=0x805d48,trim=0xa29385,metal=0x665747
  const glassColors=[0x718185,0x5a6b72,0x67797c,0x879191]
  function box(batch:Piece[],x:number,y:number,z:number,w:number,h:number,d:number,color:number,yaw=0,slope=0) {
    stamp.position.set(x,y,z);stamp.rotation.set(slope,yaw,0,'YXZ');stamp.scale.set(w,h,d)
    stamp.updateMatrix();batch.push({matrix:stamp.matrix.clone(),color})
  }
  function along(batch:Piece[],e:Edge,a:number,b:number,lo:number,hi:number,d0:number,d1:number,color:number) {
    const [x,z]=e.point((a+b)/2,(d0+d1)/2)
    box(batch,x,(lo+hi)/2,z,b-a,hi-lo,d1-d0,color,e.yaw)
  }
  function roof(parent:THREE.Group,ring:SitePoint[],y:number,color:number,name:string) {
    const geometry=new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x,z])=>new THREE.Vector2(x,-z))))
    geometry.rotateX(-Math.PI/2).translate(0,y,0)
    const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.91}))
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh)
  }
  function glassField(e:Edge,a:number,b:number,lo:number,hi:number,d:number,pitch:number,horizontals:number[]) {
    const count=Math.max(1,Math.round((b-a)/pitch)),width=(b-a)/count
    for(let i=0;i<count;i++) {
      const left=a+i*width
      along(panes,e,left,left+width,lo,hi,d,d+.04,glassColors[i%4])
      along(frame,e,left,left+.072,lo,hi,d-.065,d,metal)
      along(frame,e,left+width*.5-.022,left+width*.5+.022,lo,hi,d-.035,d,metal)
    }
    for(const y of horizontals) along(frame,e,a,b,y-.048,y+.048,d-.075,d,metal)
  }
  function windows(e:Edge,a:number,b:number,top:number,regular:boolean) {
    const count=Math.max(1,Math.round((b-a)/(regular?3.20:4.60))),pitch=(b-a)/count
    for(let i=0;i<count;i++) {
      const mid=a+(i+.5)*pitch,half=Math.min(pitch*.29,.96)
      for(let floor=0;floor<3;floor++) {
        const low=.85+4.04*floor,high=Math.min(low+2.68,top-.55)
        along(frame,e,mid-half-.08,mid+half+.08,low-.07,high+.08,-.042,.005,metal)
        along(panes,e,mid-half,mid+half,low,high,-.064,-.042,glassColors[(i+floor)%4])
        along(frame,e,mid-.029,mid+.029,low,high,-.085,-.06,metal)
        along(frame,e,mid-half,mid+half,high-.52,high-.465,-.085,-.06,metal)
      }
    }
  }
  for(const [i,e] of exterior.entries()) {
    const wing=[1,7,9,15].includes(i),gable=i===0 || i===8
    for(const s of spans(i,e)) {
      if(s.kind==='door') {
        const d=s.depth
        along(masonry,e,s.a,s.b,3.24,upper,0,1.74,brick)
        along(masonry,e,s.a-.02,s.a,0,3.27,0,d+.05,darkBrick)
        along(masonry,e,s.b,s.b+.02,0,3.27,0,d+.05,darkBrick)
        glassField(e,s.a,s.b,i===0?.6:.02,3.24,d,1.52,[2.55])
        for(const offset of [-.42,.42]) {
          const c=(s.a+s.b)*.5+offset
          along(frame,e,c-.025,c+.025,1.24,1.64,d-.07,d,0xa5a298)
        }
      } else if(s.kind==='glass') {
        glassField(e,s.a,s.b,.37,10.52,s.depth,2.35,[3.62,6.96,9.50])
        along(masonry,e,s.a,s.b,0,.37,s.depth,s.depth+.2,trim)
        along(masonry,e,s.a,s.b,10.52,upper,0,s.depth+.2,brick)
        const divisions=Math.round((s.b-s.a)/2.08)
        for(let j=0;j<divisions;j++) {
          const pos=s.a+(j+.5)*(s.b-s.a)/divisions
          along(panes,e,pos-.36,pos+.36,11.15,12.95,-.04,0,0x46585b)
        }
        for(const side of [s.a,s.b]) along(masonry,e,side-.04,side+.04,0,10.55,0,s.depth+.2,darkBrick)
      } else {
        along(masonry,e,s.a,s.b,0,upper,0,.24,brick)
        if(!gable && s.b-s.a>4) {
          windows(e,s.a,s.b,upper,wing)
          if(wing) {
            const count=Math.round((s.b-s.a)/3.2)
            for(let j=1;j<count;j++) {
              const c=s.a+j*(s.b-s.a)/count
              along(masonry,e,c-.125,c+.125,3.40,upper-.14,-.16,.03,darkBrick)
            }
          }
        }
      }
    }
    if(gable) {
      for(const c of [e.length*.30,e.length*.73]) {
        const width=c<e.length*.5?.48:1.02
        for(const bottom of [4.05,7.15,10.25])
          glassField(e,c-width*.5,c+width*.5,bottom,bottom+1.6,-.055,1.1,[bottom+.8])
      }
    }
    along(frame,e,0,e.length,upper-.09,upper+.08,-.055,.25,0x867c6e)
  }
  roof(lab,southernLabFootprint,upper,0x8a8a80,'A 座 · 整体曲折平屋面')
  // The upper rows start behind the lower brick-and-glass end boxes.
  function topFloor(ring:SitePoint[],y:number) {
    roof(lab,ring,y,0x92918a,'A 座 · 后退上层平屋面')
    for(const [i,pt] of ring.entries()) {
      const e=edge(pt,ring[(i+1)%ring.length])
      along(masonry,e,0,e.length,upper,y,0,.15,0xaea697)
      const count=Math.round(e.length/3.8)
      for(let j=0;j<count;j++) {
        const c=(j+.5)*e.length/count
        along(panes,e,c-.81,c+.81,upper+.36,y-.39,-.035,.01,0x61777c)
        along(frame,e,c-.032,c+.032,upper+.36,y-.39,-.062,-.032,metal)
      }
      along(frame,e,0,e.length,y-.07,y+.09,-.095,.24,0x8b887d)
    }
  }
  topFloor([[91.7,425.5],[174.1,425.8],[174,446.4],[91.7,446.1]],16.52)
  topFloor([[90.8,566.2],[173.8,566.6],[173.7,587.4],[90.8,587.1]],16.58)
  topFloor([[123.2,473.1],[173.9,473.3],[173.9,492.2],[138.0,492.1],[137.9,519.3],
    [173.8,519.4],[173.7,538.8],[123,538.5]],16.18)

  for(const [i,r] of southernLabRoofs.slice(0,2).entries()) {
    box(masonry,(r.minX+r.maxX)/2,r.top-.12,(r.minZ+r.maxZ)/2,r.maxX-r.minX,.24,r.maxZ-r.minZ,0x93897f)
    const lip=i===0?0xb2a99a:0x9d9588
    box(frame,r.minX-.015,r.top-.09,(r.minZ+r.maxZ)/2,.06,.13,r.maxZ-r.minZ,lip)
  }
  const solids:Footprint[]=[]
  function flight(x:number,z0:number,z1:number,tread:number,rise:number,count:number,extendTo:number) {
    for(let i=0;i<count;i++) {
      const left=x+i*tread,right=i===count-1?extendTo:left+tread,h=rise*(i+1)
      box(steps,(left+right)/2,h/2,(z0+z1)/2,right-left,h,z1-z0,0xa7a297)
      box(steps,left+.035,h+.002,(z0+z1)/2,.07,.006,z1-z0,0xbcb7a8)
    }
  }
  flight(entryStep.x,northDoor.axis-entryStep.half,northDoor.axis+entryStep.half,
    entryStep.tread,entryStep.rise,entryStep.count,northDoor.back)
  for(const [z0,z1] of courtFlights)
    flight(courtStair.x,z0,z1,courtStair.tread,courtStair.rise,courtStair.count,courtDeck.minX)
  box(steps,(courtDeck.minX+courtDeck.maxX)/2,deckHeight-.13,(courtDeck.minZ+courtDeck.maxZ)/2,
    courtDeck.maxX-courtDeck.minX,.26,courtDeck.maxZ-courtDeck.minZ,0xa49c8e)
  // The canopy also carries the elevated walk. Ground-level travellers can
  // pass between the actual piers; walkers on top are held by the height drop.
  for(const x of [courtDeck.minX+.13,courtDeck.maxX-.15]) for(let z=449.6;z<courtDeck.maxZ;z+=10.9) {
    if(x<courtDeck.minX+1 && courtFlights.some(([a,b])=>z>=a-.6 && z<=b+.6)) continue
    box(masonry,x,(deckHeight-.26)/2,z,.42,deckHeight-.26,.46,0x957866)
    box(masonry,x,deckHeight+.47,z,.42,.94,.46,0x9d796a)
    solids.push({minX:x-.21,maxX:x+.21,minZ:z-.23,maxZ:z+.23})
  }
  function parapet(x:number,a:number,b:number) {
    box(masonry,x,deckHeight+.45,(a+b)/2,.22,.90,b-a,0x9d796a)
    box(frame,x,deckHeight+.92,(a+b)/2,.28,.07,b-a,0xb0aba0)
  }
  parapet(courtDeck.maxX-.15,courtDeck.minZ,courtDeck.maxZ)
  parapet(courtDeck.minX+.13,courtDeck.minZ,courtFlights[0][0])
  parapet(courtDeck.minX+.13,courtFlights[0][1],courtFlights[1][0])
  parapet(courtDeck.minX+.13,courtFlights[1][1],courtDeck.maxZ)

  const hallHeight=7.62
  roof(hall,southernHallFootprint,hallHeight-.16,0x98756a,'西侧低楼平屋面')
  for(const [i,a] of southernHallFootprint.entries()) {
    const e=edge(a,southernHallFootprint[(i+1)%4])
    along(masonry,e,0,e.length,0,hallHeight,0,.22,0x98584b)
    const count=Math.max(2,Math.floor(e.length/5))
    for(let j=0;j<count;j++) {
      const c=(j+.5)*e.length/count
      along(panes,e,c-.34,c+.34,1.48,hallHeight-.48,-.065,0,0x657471)
      along(frame,e,c-.35,c+.35,3.85,3.92,-.085,-.06,metal)
    }
  }
  // Broad raised roof bands read from the courts and street, with modest
  // changes of slope interpolated from the 2018 campus design view.
  for(let i=0;i<8;i++) {
    const z=475.7+i*8.42
    box(masonry,84.96,7.83,z,23.55,.24,4.25,0xb36f5a,-.004,-.065)
    box(masonry,84.96,7.83,z+4.18,23.55,.24,4.25,0xa56453,-.004,.065)
  }
  function draw(batch:Piece[],material:THREE.MeshStandardMaterial,name:string) {
    const mesh=new THREE.InstancedMesh(unit,material,batch.length),color=new THREE.Color()
    batch.forEach((p,i)=>{mesh.setMatrixAt(i,p.matrix);mesh.setColorAt(i,color.setHex(p.color))})
    mesh.castShadow=mesh.receiveShadow=true;mesh.name=name;mesh.computeBoundingSphere();lab.add(mesh)
  }
  draw(masonry,southernFacadeMaterial(false,wet),'实验楼 · 红褐墙、砖端与退台')
  draw(panes,southernFacadeMaterial(true,wet),'实验楼 · 窗带和门扇')
  draw(frame,new THREE.MeshStandardMaterial({roughness:.58,metalness:.22}),'实验楼 · 窗框与檐线')
  draw(steps,new THREE.MeshStandardMaterial({roughness:.86}),'实验楼 · 入口踏步、院内宽梯与平台')
  return solids
}
