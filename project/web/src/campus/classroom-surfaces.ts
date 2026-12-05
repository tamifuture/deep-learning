import * as THREE from 'three'
import { sunsetDirection } from './dusk-lighting.ts'

const files={
  oak:new URL('./surfaces/classroom-oak.webp',import.meta.url).href,
  oakNormal:new URL('./surfaces/study-oak-normal.webp',import.meta.url).href,
  terrazzo:new URL('./surfaces/classroom-terrazzo.webp',import.meta.url).href,
  terrazzoNormal:new URL('./surfaces/study-terrazzo-normal.webp',import.meta.url).href,
  plaster:new URL('./surfaces/study-plaster.webp',import.meta.url).href,
  plasterNormal:new URL('./surfaces/study-plaster-normal.webp',import.meta.url).href,
  visibility:new URL('./surfaces/classroom-visibility.png',import.meta.url).href,
}
const maps=new Map<keyof typeof files,THREE.Texture>()
export function annexTexture(name:keyof typeof files) {
  const saved=maps.get(name)
  if(saved) return saved
  const map=typeof document==='undefined'?new THREE.Texture():new THREE.TextureLoader().load(files[name])
  map.name=name
  map.colorSpace=name==='oak'||name==='terrazzo'||name==='plaster'?THREE.SRGBColorSpace:THREE.NoColorSpace
  if(name!=='visibility') map.wrapS=map.wrapT=THREE.RepeatWrapping
  map.anisotropy=8
  maps.set(name,map)
  return map
}

export function veneeredWood(tint:number,vertical=false) {
  const mat=new THREE.MeshStandardMaterial({color:tint,roughness:.48,map:annexTexture('oak'),
    normalMap:annexTexture('oakNormal'),normalScale:new THREE.Vector2(.63,.63)})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      mat4 boardModel=modelMatrix;
      #ifdef USE_INSTANCING
        boardModel=boardModel*instanceMatrix;
      #endif
      vec3 board=position*vec3(length(boardModel[0].xyz),length(boardModel[1].xyz),length(boardModel[2].xyz));
      vec3 face=abs(objectNormal);
      vec2 grain=(face.y>.68?board.xz:face.z>.68?board.xy:board.zy);
      ${vertical?'if(face.y<.68)grain=grain.yx;':''}
      grain+=fract(boardModel[3].xz*vec2(.317,.123));
      vMapUv=grain;
      vNormalMapUv=grain;
      #include <project_vertex>`)
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=.31+.36*sampledDiffuseColor.a;`)
  }
  mat.customProgramCacheKey=()=>vertical?'annex-upright-oak':'annex-oak'
  return mat
}

export function brushedMetal(tint:number,roughness:number,metalness:number) {
  const mat=new THREE.MeshStandardMaterial({color:tint,roughness,metalness})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 metalPt;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      mat4 metalModel=modelMatrix;
      #ifdef USE_INSTANCING
        metalModel=metalModel*instanceMatrix;
      #endif
      metalPt=position*vec3(length(metalModel[0].xyz),length(metalModel[1].xyz),length(metalModel[2].xyz));
      #include <project_vertex>`)
    shader.fragmentShader='varying vec3 metalPt;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float stroke=dot(metalPt,vec3(83.,1713.,252.));
      float brush=(sin(stroke)+.7*sin(stroke*.67))*(1.-smoothstep(.4,3.,fwidth(stroke)));
      roughnessFactor=clamp(roughnessFactor+.043*brush,.24,.92);`)
  }
  mat.customProgramCacheKey=()=>'annex-brushed'
  return mat
}

export function terrazzoFloor() {
  const mat=new THREE.MeshStandardMaterial({map:annexTexture('terrazzo'),normalMap:annexTexture('terrazzoNormal'),
    normalScale:new THREE.Vector2(.93,.93),roughness:.47})
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 slabGrid=vMapUv*vec2(2./.90,2./.90);
        vec2 seamWidth=max(fwidth(slabGrid),vec2(.0008));
        vec2 seamDist=min(fract(slabGrid),1.-fract(slabGrid));
        vec2 joint=(1.-smoothstep(vec2(.001),vec2(.001)+seamWidth,seamDist))*min(vec2(1.),.003/seamWidth);
        float grout=max(joint.x,joint.y);
        float pour=fract(sin(dot(floor(slabGrid),vec2(31.7,21.1)))*823.31);
        diffuseColor.rgb*=(.965+.06*pour)*(1.-.24*grout);`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=mix(.32+.39*sampledDiffuseColor.a,.8,grout);`)
  }
  mat.customProgramCacheKey=()=>'annex-terrazzo'
  return mat
}

const chamberGeometry=`
  vec4 chamberPos=vec4(transformed,1.);
  #ifdef USE_INSTANCING
    chamberPos=instanceMatrix*chamberPos;
  #endif
  chamberP=(modelMatrix*chamberPos).xyz;
`
const inside=`
  if(chamberP.x< -59.74 && chamberP.x>-82.7 && chamberP.z>=28.59 && chamberP.z<=31.53 &&
     chamberP.y>=.88 && chamberP.y<4.44) {
    // This unlit service bay is separated from the room luminaires by a full
    // partition. Test the sun ray against the real south wall and each opening.
    float d=max(0.,31.60-chamberP.z);
    vec3 hit=chamberP+annexSun*(d/annexSun.z);
    float dx=abs(mod(hit.x+83.,3.55)-1.775);
    float light=(1.-smoothstep(1.06,1.18,dx))*smoothstep(1.62,1.73,hit.y)*(1.-smoothstep(4.11,4.21,hit.y));
    float windowSky=.24+.47/(1.+.23*d*d);
    reflectedLight.indirectDiffuse*=windowSky;
    reflectedLight.indirectSpecular*=windowSky;
    reflectedLight.directDiffuse*=.36+.64*light;
    reflectedLight.directSpecular*=.30+.70*light;
    totalEmissiveRadiance*=.34;
  }
  if(chamberP.x>=-59.73 && chamberP.x<=-41.31 && chamberP.z>=19.91 && chamberP.z<=31.60 &&
     chamberP.y>.87 && chamberP.y<8.60) {
    bool upper=chamberP.y>4.57;
    float y=chamberP.y-(upper?4.60:.90);
    float ceiling=(upper?3.94:3.50)-y;
    float d=max(.02,31.6-chamberP.z);
    float bay=abs(mod(chamberP.x+83.,3.55)-1.775);
    float opening=1.-smoothstep(1.04,1.45,bay);
    // At distance the four window openings merge into one broader area. The
    // same daylight field illuminates the plaster, furniture and floor.
    float daylight=(.19+.81/(1.+.16*d*d))*mix(1.,.28+.72*opening,exp(-1.12*d));
    float wall=min(min(chamberP.x+59.75,-41.30-chamberP.x),min(chamberP.z-19.9,d));
    float corner=1.-.32*exp(-4.*max(0.,wall));
    vec3 face=inverseTransformDirection(normal,viewMatrix);
    float faceLight=.38+.62*max(0.,dot(face,normalize(vec3(.06,.36,.93))));
    reflectedLight.indirectDiffuse*=corner*(.38+.37*daylight);
    reflectedLight.indirectSpecular*=.38+.47*daylight;
    vec3 skylight=mix(vec3(.073,.094,.120),vec3(.100,.133,.17),exp(-.41*d));
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*(skylight*daylight*faceLight
       +vec3(.055,.042,.028)*corner);
    if(ceiling<.25 && face.y<-.64) {
      vec2 offset=abs(chamberP.xz-vec2(clamp(-56.4+4.95*floor((chamberP.x+56.4)/4.95+.5),-56.4,-46.5),
          chamberP.z>25.27?27.79:22.75));
      offset.x=max(0.,offset.x-.73);
      float fixture=exp(-2.7*length(offset))+.14*exp(-.31*length(offset));
      reflectedLight.indirectDiffuse+=vec3(.26,.21,.15)*fixture*diffuseColor.rgb;
      totalEmissiveRadiance*=.31*corner;
    }
`

export function roomDaylight(mat:THREE.MeshStandardMaterial,floor=false) {
  const existing=mat.onBeforeCompile
  const key=mat.customProgramCacheKey()
  mat.onBeforeCompile=(shader,renderer)=>{
    existing.call(mat,shader,renderer)
    shader.uniforms.annexSun={value:sunsetDirection}
    if(floor) shader.uniforms.classroomVisibility={value:annexTexture('visibility')}
    shader.vertexShader='varying vec3 chamberP;\n'+shader.vertexShader
      .replace('#include <project_vertex>',chamberGeometry+'\n#include <project_vertex>')
    shader.fragmentShader='uniform vec3 annexSun; varying vec3 chamberP;\n'+(floor?'uniform sampler2D classroomVisibility;\n':'')+shader.fragmentShader
      .replace('#include <aomap_fragment>','#include <aomap_fragment>\n'+inside+(floor?`
        vec2 uv=(chamberP.xz-vec2(-60.,19.5))/vec2(20.,12.5);
        vec3 visibility=texture2D(classroomVisibility,vec2(uv.x,(uv.y+float(upper))*.50)).rgb;
        reflectedLight.directDiffuse*=.19+.81*visibility.r;
        reflectedLight.directSpecular*=.24+.76*visibility.r;
        reflectedLight.indirectDiffuse*=.40+.30*visibility.r+.30*visibility.g;
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.18,.22,.27)*visibility.b*visibility.g;
        // The satin binder reflects the broad, clipped window opening. Trace
        // the reflected eye ray to the wall so the lobe moves with the viewer.
        vec3 ray=reflect(normalize(chamberP-cameraPosition),face);
        if(ray.z>.09) {
          float distanceZ=d/ray.z;
          vec3 hit=chamberP+ray*distanceZ;
          float spread=.31+.08*distanceZ;
          float height=upper?4.60:.90;
          float dx=abs(mod(hit.x+83.,3.55)-1.775);
          float aperture=(1.-smoothstep(1.08,1.08+spread,dx))*
            smoothstep(height+.74-spread,height+.74,hit.y)*
            (1.-smoothstep(height+(upper?3.76:3.27),height+(upper?3.76:3.27)+spread,hit.y))*
            smoothstep(-59.8-spread,-59.8,hit.x)*(1.-smoothstep(-41.4,-41.4+spread,hit.x));
          float fresnel=.04+.34*pow(1.-abs(dot(face,normalize(cameraPosition-chamberP))),4.);
          reflectedLight.indirectSpecular+=vec3(.56,.65,.78)*fresnel*aperture*visibility.g*.59;
        }
      `:'')+'}')
  }
  mat.customProgramCacheKey=()=>key+'-west-'+(floor?'floor':'room')
}
