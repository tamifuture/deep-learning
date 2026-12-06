import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

export type UnitKind='skimmer'|'warden'|'core'
type Finish='alloy'|'paint'|'dark'|'brass'|'signal'|'glass'
const forward=(Math.PI/2)
function finish(color:number,roughness:number,metalness:number){
  return new T.MeshStandardMaterial({color,roughness,metalness})
}

let wear:T.Texture|undefined
function machineFinish(material:T.MeshStandardMaterial,painted:boolean){
  if(typeof document==='undefined')return
  if(!wear){
    wear=new T.TextureLoader().load(new URL('./materials/foundry-metal.webp',import.meta.url).href)
    wear.wrapS=wear.wrapT=T.RepeatWrapping;wear.anisotropy=6
  }
  material.onBeforeCompile=shader=>{
    shader.uniforms.casingWear={value:wear}
    shader.vertexShader='varying vec3 casingP; varying vec3 casingN;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncasingP=position; casingN=normal;')
    shader.fragmentShader='varying vec3 casingP; varying vec3 casingN; uniform sampler2D casingWear;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 n=abs(normalize(casingN));
        vec2 uv=n.y>n.x && n.y>n.z?casingP.xz:n.x>n.z?casingP.zy:casingP.xy;
        vec3 tooling=texture2D(casingWear,uv*1.8).rgb;
        float rim=1.-max(n.x,max(n.y,n.z));
        diffuseColor.rgb*=.87+.24*tooling.r;
        ${painted?'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.35,.32,.26),smoothstep(.30,.52,rim)*smoothstep(.45,.70,tooling.g)*.26);':''}`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+(tooling.g-.5)*.28,.22,.83);')
  }
  material.customProgramCacheKey=()=>painted?'studio-painted-shell':'studio-alloy-shell'
}
/** The shell stays rigid while the undercarriage and sensor aperture animate independently. */
export function makeDrone(kind:UnitKind){
  const heavy=kind!=='skimmer',boss=kind==='core'
  const materials:Record<Finish,T.MeshStandardMaterial>={
    alloy:finish(0xc1c7c4,.36,.60),paint:finish(heavy?0xb88135:0xd8d6c5,.46,.28),
    dark:finish(0x242e39,.48,.53),brass:finish(0x9e6136,.31,.68),
    signal:finish(heavy?0xff9837:0xff6342,.23,.20),glass:finish(0x233d4e,.18,.66),
  }
  for(const key of ['paint','alloy','dark','brass'] as const)machineFinish(materials[key],key==='paint')
  materials.signal.emissive.setHex(heavy?0xff5914:0xf02d17)
  materials.signal.emissiveIntensity=2
  const root=new T.Group(),shell=new T.Group(),rotor=new T.Group()
  root.name='Forge '+kind;root.add(shell,rotor)
  const allGeometries:T.BufferGeometry[]=[]
  // Each finish is a single draw per moving assembly.
  function assembly(parent:T.Group,build:(add:(geometry:T.BufferGeometry,material:Finish,
    x?:number,y?:number,z?:number,rx?:number,ry?:number,rz?:number)=>void)=>void){
    const buffers=new Map<Finish,T.BufferGeometry[]>()
    const p=new T.Vector3(),rot=new T.Euler(),q=new T.Quaternion(),matrix=new T.Matrix4(),one=new T.Vector3(1,1,1)
    build((geometry,material,x=0,y=0,z=0,rx=0,ry=0,rz=0)=>{
      const g=geometry.index?geometry.toNonIndexed():geometry
      if(g!==geometry)geometry.dispose()
      g.applyMatrix4(matrix.compose(p.set(x,y,z),q.setFromEuler(rot.set(rx,ry,rz)),one))
      let batch=buffers.get(material)
      if(!batch){batch=[];buffers.set(material,batch)}
      batch.push(g)
    })
    for(const [material,batch] of buffers){
      const merged=mergeGeometries(batch)!
      for(const geo of batch)geo.dispose()
      const mesh=new T.Mesh(merged,materials[material]);mesh.castShadow=true;mesh.receiveShadow=true
      parent.add(mesh);allGeometries.push(merged)
    }
  }
  const plate=(w:number,h:number,d:number,r=.045)=>new RoundedBoxGeometry(w,h,d,2,r)
  const cyl=(top:number,bottom:number,height:number,segments=16)=>new T.CylinderGeometry(top,bottom,height,segments)
  const ring=(radius:number,gauge:number)=>new T.TorusGeometry(radius,gauge,6,32)
  const hullWidth=heavy?.91:.74
  assembly(shell,add=>{
    add(plate(hullWidth,.49,.67,.13),'dark')
    add(plate(hullWidth*.93,.23,.68,.085),'paint',0,.213,-.03)
    add(plate(hullWidth*.77,.12,.51),'alloy',0,-.245,-.026)
    add(cyl(.25,.29,.075,24),'brass',0,.014,.34,forward)
    add(cyl(.215,.21,.092,24),'glass',0,.014,.38,forward)
    add(ring(.166,.025),'alloy',0,.014,.431)
    add(cyl(.108,.132,.051,24),'signal',0,.014,.45,forward)
    // A recessed iris, interleaved shutter petals and an off-axis status optic.
    add(ring(.116,.012),'dark',0,.014,.472)
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4
      add(plate(.064,.030,.010,.009),'brass',.135*Math.cos(angle),.014+.135*Math.sin(angle),.458,0,0,angle+.74)
    }
    add(plate(.059,.014,.012,.005),'alloy',-.030,.057,.482)
    add(cyl(.034,.041,.025,12),'glass',-.244,.124,.342,forward)
    add(ring(.044,.006),'alloy',-.244,.124,.355)
    for(const side of [-1,1]){
      const a=side*.33
      add(plate(.205,.11,.47),'paint',a,.16,.08,0,side*.10,-side*.24)
      for(let i=0;i<4;i++)add(plate(.058,.02,.13,.007),'dark',side*(.12+i*.096),.333,-.06)
      add(plate(.04,.13,.034,.008),'signal',a,-.043,.36,0,0,-side*.15)
      for(const h of [-1,1])add(cyl(.027,.027,.025,6),'alloy',a,h*.12,.36,forward)
      const lead=new T.CatmullRomCurve3([
        new T.Vector3(side*.26,-.19,.28),new T.Vector3(side*.37,-.23,.13),
        new T.Vector3(side*.42,-.15,-.04),new T.Vector3(side*.38,-.115,-.22),
      ])
      add(new T.TubeGeometry(lead,9,.015,6,false),'dark')
      for(let j=0;j<3;j++){
        add(plate(.077,.036,.017,.006),'alloy',side*(.19+j*.056),.218,.285,0,0,-side*.38)
      }
      if(heavy){
        add(cyl(.25,.27,.60,12),'dark',side*.64,-.01,0,forward)
        add(cyl(.276,.276,.23,12),'paint',side*.64,-.01,-.075,forward)
        add(cyl(.22,.24,.06,12),'alloy',side*.64,-.01,.28,forward)
        add(ring(.145,.025),'brass',side*.64,-.01,.318)
        add(cyl(.094,.12,.035,16),'signal',side*.64,-.01,.312,forward)
        for(let i=0;i<3;i++)add(plate(.12,.035,.095,.012),'glass',side*.64,.276,-.17+i*.12)
        add(plate(.12,.43,.28,.04),'alloy',side*.52,-.29,-.07,-.28,0,-side*.19)
      }else{
        add(plate(.54,.096,.31,.036),'dark',side*.58,-.016,-.105,0,-side*.37,side*.12)
        add(plate(.56,.073,.28,.027),'paint',side*.62,.037,-.12,0,-side*.37,side*.12)
        add(cyl(.17,.215,.16,16),'alloy',side*.71,-.061,-.13)
        add(cyl(.134,.14,.027,20),'signal',side*.71,-.149,-.13)
        add(plate(.06,.27,.20,.018),'brass',side*.84,.116,-.17,.24,0,-side*.15)
      }
    }
    if(boss){
      add(plate(.46,.33,.4,.08),'paint',0,.42,-.09)
      for(const side of [-1,1]){
        add(plate(.15,.70,.25,.045),'alloy',side*.47,.395,-.22,-.29,0,-side*.31)
        add(plate(.075,.23,.028,.014),'signal',side*.52,.51,-.081,0,0,-side*.31)
      }
    }
  })
  assembly(rotor,add=>{
    add(cyl(.205,.14,.135,20),'dark',0,-.31,0)
    add(ring(.177,.016),'signal',0,-.365,0,forward)
    for(let j=0;j<4;j++){
      const angle=j*forward
      add(plate(.084,.045,.18,.018),'brass',.17*Math.sin(angle),-.325,.17*Math.cos(angle),0,angle)
    }
  })
  root.scale.setScalar(boss?2.08:heavy?1.50:1.32)
  return {root,shell,rotor,signal:materials.signal,dispose(){
    root.removeFromParent()
    for(const g of allGeometries)g.dispose()
    for(const material of Object.values(materials))material.dispose()
  }}
}
