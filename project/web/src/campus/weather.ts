import * as THREE from 'three'
import skyCoefficients from './surfaces/rain-break-irradiance.json' with {type:'json'}
import { applyExteriorFinishes, passageLuminaires } from './exterior-finishes.ts'
import { addCourtAir } from './passage-light.ts'
import { outdoorSpecular } from './dusk-reflections.ts'
import { duskSunColor,duskSunIntensity,sunsetDirection } from './dusk-lighting.ts'
import type { Footprint } from '../movement.ts'

type Roof = Footprint & { top: number }
type Passage = { halfWidth: number; frontZ: number; rearZ: number; soffit: number }
function hdrSky() {
  const url=new URL('./surfaces/rain-break-radiance.webp',import.meta.url)
  const texture=typeof document==='undefined'?new THREE.Texture():new THREE.TextureLoader().load(url.href)
  texture.name='云隙天空 · 对数 HDR'
  texture.colorSpace=THREE.NoColorSpace
  texture.wrapS=THREE.RepeatWrapping
  return texture
}
const DUSK_FOG_DENSITY = .00175

export function shelteredBy(roofs: readonly Roof[], x: number, y: number, z: number) {
  return roofs.some(r => y <= r.top && x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ)
}

// A single world-space shower covers the plaza and the road. Wrapping the
// field around the walker keeps the same rain visible from both sides of a window.
function rainField(roofs: readonly Roof[],quality:'high'|'ultra') {
  const drops:number[]=[], motion:number[]=[]
  let seed = 27
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i=0,count=quality==='ultra'?8300:5800;i<count;i++) {
    const x = random()*72, y = random()*19, z = random()*72
    const length = 0.065 + 0.078*random()
    drops.push(x,y,z)
    const speed = 4.6 + length*11 + random()*.8
    motion.push(speed,length,(random()-.5)*.52)
  }
  const geo=new THREE.InstancedBufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3))
  geo.setIndex([0,1,2,2,1,3])
  geo.setAttribute('drop',new THREE.InstancedBufferAttribute(new Float32Array(drops),3))
  geo.setAttribute('motion',new THREE.InstancedBufferAttribute(new Float32Array(motion),3))
  const uniforms = {
    time: { value: 0 }, centre: { value: new THREE.Vector2() },
    sunDirection: {value:sunsetDirection},
    rainLamps:{value:Array.from({length:3},()=>new THREE.Vector4())},
    roofBounds: { value: roofs.map(r => new THREE.Vector4(r.minX,r.minZ,r.maxX,r.maxZ)) },
    roofTops: { value: roofs.map(r => r.top) },
  }
  const material = new THREE.ShaderMaterial({
    uniforms, defines: { ROOF_COUNT: roofs.length }, transparent: true, depthWrite: false,side:THREE.DoubleSide,
    vertexShader: `
      attribute vec3 drop, motion;
      uniform float time;
      uniform vec2 centre;
      uniform vec3 sunDirection;
      uniform vec4 rainLamps[3];
      #if ROOF_COUNT > 0
      uniform vec4 roofBounds[ROOF_COUNT];
      uniform float roofTops[ROOF_COUNT];
      #endif
      varying float strength;
      varying float sunlit;
      varying float lamplit;
      varying vec2 stroke;
      void main() {
        vec3 p = drop;
        float speed=motion.x;
        p.y = mod(p.y-time*speed,19.0);
        vec2 wind=vec2(.69+motion.z,.13+motion.z*.35);
        p.xz = centre + mod(p.xz + wind*time - centre + 36.,72.) - 36.;
        // Clip whole drops whose lower tip would cross a roof, retaining rain over open courtyards.
        bool roof = false;
        #if ROOF_COUNT > 0
        vec2 reach=abs(wind)*motion.y/speed;
        for (int i = 0; i < ROOF_COUNT; i++) {
          vec4 b = roofBounds[i];
          if (p.y - motion.y <= roofTops[i] && all(greaterThanEqual(p.xz,b.xy-reach)) &&
              all(lessThanEqual(p.xz,b.zw+reach))) { roof = true; break; }
        }
        #endif
        float d = length(p.xz-centre);
        // Fast drops have a short exposure streak and a brighter leading tip.
        // Ease out drops crossing the lens to avoid screen-filling white lines.
        float nearLens=smoothstep(.46,1.85,distance(cameraPosition,p));
        sunlit=pow(max(0.,dot(normalize(p-cameraPosition),sunDirection)),10.);
        lamplit=0.;
        for(int i=0;i<3;i++){
          vec3 l=rainLamps[i].xyz-p;
          float d2=dot(l,l);
          lamplit+=rainLamps[i].w*max(0.,l.y)*inversesqrt(max(.09,d2))/(1.8+d2);
        }
        lamplit=min(1.,lamplit);
        float visibility=.55+.45*smoothstep(5.4,6.7,speed);
        // At the contrast boundary of the porch, a few backlit drops remain
        // legible beyond the normal 18 m fade. Respect the same roof footprint.
        float atMouth=smoothstep(-46.,-31.,p.z)*(1.-smoothstep(-30.,-29.5,p.z))+
                      smoothstep(6.,7.,p.z)*(1.-smoothstep(12.,19.,p.z));
        float aperture=atMouth*(1.-smoothstep(18.,24.,abs(p.x)))*
          (1.-smoothstep(19.,23.,abs(centre.x)))*smoothstep(-39.,-26.,centre.y)*(1.-smoothstep(4.,13.,centre.y));
        float rainVisibility=mix(1.-smoothstep(18.,37.,d),1.-smoothstep(31.,37.,d),aperture);
        strength = roof ? 0. : rainVisibility*smoothstep(.10,.43,p.y)
                 *nearLens*visibility;
        vec3 velocity=vec3(wind.x,-speed,wind.y)/speed;
        vec3 eye=(viewMatrix*vec4(p,1.)).xyz;
        vec3 tangent=mat3(viewMatrix)*velocity;
        vec2 ortho=normalize(vec2(-tangent.y,tangent.x)+vec2(.00001,0.));
        // Subpixel far drops retain optical coverage. Near drops are slender
        // feathered prisms in the scene, never screen-locked lines.
        eye+=tangent*(position.y*motion.y);
        eye.xy+=ortho*position.x*(.0012+clamp(-eye.z,.0,45.)*.00067);
        stroke=position.xy;
        gl_Position=projectionMatrix*vec4(eye,1.);
      }`,
    fragmentShader: `
      varying float strength;
      varying float sunlit;
      varying float lamplit;
      varying vec2 stroke;
      void main() { if(strength<0.02) discard;
        float shape=(1.-smoothstep(.05,1.,abs(stroke.x)))*smoothstep(0.,.19,stroke.y)*
                    (1.-smoothstep(.81,1.,stroke.y));
        float warm=max(sunlit,lamplit);
        gl_FragColor=vec4(mix(vec3(.51,.59,.73),vec3(1.,.69,.36),warm),
                          (.20+.24*sunlit+.38*lamplit)*shape*strength);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geo,material)
  material.forceSinglePass=true
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  mesh.name = '室外细雨'
  return {mesh, uniforms}
}

export function buildWeather(scene: THREE.Scene, sun: THREE.DirectionalLight, ambient: THREE.HemisphereLight,
  building: THREE.Group, site: THREE.Group, roofs: readonly Roof[], passage?: Passage,quality:'high'|'ultra'='high') {
  const rain = rainField(roofs,quality)
  const lamps=scene.getObjectsByProperty('type','SpotLight').filter(l=>l.name==='校园道路 · 局部灯') as THREE.SpotLight[]
  const sky = new THREE.Mesh(new THREE.SphereGeometry(545,40,22),new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms:{panorama:{value:hdrSky()}},
    vertexShader: `
      varying vec3 ray;
      void main(){ray=position;vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=clip.xyww;}
    `,
    fragmentShader: `
      varying vec3 ray;
      uniform sampler2D panorama;
      void main(){
        vec3 d=normalize(ray);
        vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5);
        gl_FragColor=vec4(exp2(texture2D(panorama,uv).rgb*7.)-1.,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  sky.name='雨暮天光'
  sky.renderOrder=-3
  // Real hemispherical incident light at each surface orientation. The visible
  // panorama, glass, wet road and this single diffuse probe share one north.
  const sh=new THREE.SphericalHarmonics3()
  skyCoefficients.forEach((value,i)=>sh.coefficients[i].fromArray(value))
  const overcast=new THREE.LightProbe(sh)
  overcast.name='雨暮天空 · 二阶球谐漫射'
  scene.add(sky,rain.mesh,overcast)
  sky.visible=rain.mesh.visible=overcast.visible=false
  const daySun=sun.color.clone(), daySky=ambient.color.clone(), dayGround=ambient.groundColor.clone()
  const daylightPosition=sun.position.clone()
  const originalSunTarget=sun.target.position.clone()
  const neutralBackground=scene.background, neutralFog=scene.fog
  const duskPalette: Record<string,number> = {wall:0xab756b,pier:0x975f57,sill:0x977064,
    trim:0xcab9a6,shaftStone:0xcab9a6,step:0xc3bdb3,lining:0xd2c9b9,glazing:0x637785,recess:0x353532,crown:0x635a59,seal:0xb19262}
  const finishes=new Map<THREE.MeshStandardMaterial,THREE.Color>()
  building.traverse(obj=>{
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial && obj.material.name in duskPalette)
      finishes.set(obj.material,obj.material.color.clone())
  })
  const dims=passage ? new THREE.Vector4(passage.halfWidth,passage.rearZ,passage.frontZ,passage.soffit) : new THREE.Vector4()
  const setFinishes=applyExteriorFinishes(building,dims,site)
  const setSpecular=outdoorSpecular(building,site)
  const updateAir=passage ? addCourtAir(site) : undefined
  const fixtures=passage ? passageLuminaires(passage.soffit) : new THREE.Group()
  fixtures.visible=false
  scene.add(fixtures)
  const paving=new Map<THREE.MeshStandardMaterial,number>()
  site.traverse(obj=>{
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial &&
        ['广场花岗岩','沥青'].includes(obj.material.name)) paving.set(obj.material,obj.material.roughness)
  })
  const waterClock=site.userData.waterClock as {value:number}|undefined
  function enable(walking:boolean) {
    sky.visible=rain.mesh.visible=fixtures.visible=walking
    overcast.visible=walking
    setFinishes(walking)
    setSpecular.enable(walking)
    updateAir?.(sky.position,walking)
    sun.target.position.copy(originalSunTarget)
    sun.color.copy(walking ? new THREE.Color(duskSunColor) : daySun)
    if (walking) sun.position.copy(sunsetDirection).multiplyScalar(182).add(sun.target.position)
    else sun.position.copy(daylightPosition)
    sun.intensity=walking ? duskSunIntensity : 2.25
    ambient.color.copy(walking ? new THREE.Color(0xd3e0f4) : daySky)
    ambient.groundColor.copy(walking ? new THREE.Color(0xb9ac9b) : dayGround)
    ambient.intensity=walking ? 0 : 2.05
    scene.background=walking ? new THREE.Color(0x9a969e) : neutralBackground
    scene.fog=walking ? new THREE.FogExp2(0x9a9fa8,DUSK_FOG_DENSITY) : neutralFog
    for(const [m,original] of finishes) walking ? m.color.setHex(duskPalette[m.name]) : m.color.copy(original)
    for(const [m,value] of paving) m.roughness=walking ? 0.40 : value
  }
  function update(dt:number,position:THREE.Vector3,stillTime?:number) {
    sky.position.copy(position)
    updateAir?.(position,sky.visible)
    rain.uniforms.time.value=stillTime ?? rain.uniforms.time.value+dt
    if (waterClock) waterClock.value=rain.uniforms.time.value
    rain.uniforms.centre.value.set(position.x,position.z)
    for(let i=0;i<Math.min(lamps.length,rain.uniforms.rainLamps.value.length);i++){
      const light=lamps[i]
      rain.uniforms.rainLamps.value[i].set(light.position.x,light.position.y,light.position.z,light.intensity*.096)
    }
    // Keep the near-ground rain mist legible while viewing the larger layout from above.
    if (sky.visible && scene.fog instanceof THREE.FogExp2)
      scene.fog.density = DUSK_FOG_DENSITY / (1 + Math.max(0,position.y-16)*.026)
  }
  function precipitation(position: THREE.Vector3) {
    if (!rain.mesh.visible) return 'off'
    return shelteredBy(roofs,position.x,position.y,position.z) ? 'sheltered' : 'exposed'
  }
  return {enable,update,precipitation,refreshDistrictLighting:()=>setSpecular.include(site),rainMesh:rain.mesh}
}
