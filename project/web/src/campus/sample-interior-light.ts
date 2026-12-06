import * as THREE from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import { sunsetDirection } from './dusk-lighting.ts'
export { createSampleInteriorFinishes } from './sample-interior-surfaces.ts'

type LightingLayout = {
  windowZ: readonly number[]
  ceilingHeight: number
  fixtures: readonly (readonly number[])[]
  floorY?: number
}

// The physical wall, its mullions, the blinds and the furniture render into
// this one directional shadow map. The same shadow test clips airborne light.
const windowWallX = -8
const sunward = new THREE.Vector3(-1,.25,-.36).normalize()

function weatherSky() {
  const url = new URL('./surfaces/rain-break-radiance.webp', import.meta.url)
  const panorama = typeof document === 'undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(url.href)
  panorama.colorSpace = THREE.NoColorSpace
  panorama.wrapS = THREE.RepeatWrapping
  const sourceAzimuth = Math.atan2(sunsetDirection.z,sunsetDirection.x)
  const sampleAzimuth = Math.atan2(sunward.z,sunward.x)
  const material = new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false, fog:false,
    uniforms:{ panorama:{value:panorama}, yaw:{value:sourceAzimuth-sampleAzimuth},
      photoElevation:{value:Math.asin(sunsetDirection.y)}, roomElevation:{value:Math.asin(sunward.y)} },
    vertexShader:`
      varying vec3 skyRay;
      void main() {
        skyRay = position;
        vec4 clip = projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader:`
      varying vec3 skyRay;
      uniform sampler2D panorama;
      uniform float yaw,photoElevation,roomElevation;
      void main() {
        vec3 ray=normalize(skyRay);
        float a=asin(clamp(ray.y,-1.,1.));
        if(a>0.) a=a<roomElevation ? a*photoElevation/roomElevation
          : mix(photoElevation,1.570796, (a-roomElevation)/(1.570796-roomElevation));
        vec2 uv=vec2((atan(ray.z,ray.x)+yaw)*.15915494+.5, a*.31830989+.5);
        vec3 hdr=exp2(texture2D(panorama,uv).rgb*7.)-1.;
        gl_FragColor=vec4(hdr*.82,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(36,32,20),material)
  mesh.frustumCulled=false
  mesh.renderOrder=-4
  mesh.name='样板间 · 雨隙天空'
  return mesh
}

// A low-frequency local reflection probe represents painted walls, the real
// window bays and fluorescent strips. Diffuse luminaires and direct shadows
// are evaluated separately at each actual surface in the room.
function roomProbe(layout: LightingLayout) {
  const w=384, h=192, pixels=new Uint16Array(w*h*4)
  const eyeX=-1.8, eyeY=1.55, eyeZ=0
  const color=new THREE.Color()
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const theta=((y+.5)/h-.5)*Math.PI, phi=((x+.5)/w-.5)*2*Math.PI
    const dx=Math.cos(theta)*Math.cos(phi), dy=Math.sin(theta), dz=Math.cos(theta)*Math.sin(phi)
    const tx=((dx<0?windowWallX:4.45)-eyeX)/dx
    const ty=((dy<0?0:layout.ceilingHeight)-eyeY)/dy
    const tz=((dz<0?-9:9)-eyeZ)/dz
    const t=Math.min(tx,ty,tz), px=eyeX+dx*t, py=eyeY+dy*t, pz=eyeZ+dz*t
    if(t===ty && dy<0) color.setRGB(.19,.18,.16)
    else if(t===ty) {
      color.setRGB(.32,.30,.25)
      if(layout.fixtures.some(([fx,fz])=>Math.abs(px-fx)<.9 && Math.abs(pz-fz)<.10))
        color.setRGB(6.5,6.0,4.8)
    } else if(t===tx && dx<0 && py>.90 && py<3.30 && layout.windowZ.some(z=>Math.abs(pz-z)<1.7)) {
      const height=THREE.MathUtils.smoothstep(py,.90,3.30)
      color.setRGB(.80+.59*height,.93+.62*height,1.06+.72*height)
    } else if(py<1.05) color.setRGB(.17,.215,.18)
    else color.setRGB(.32,.304,.267)
    const i=(x+y*w)*4
    pixels[i]=THREE.DataUtils.toHalfFloat(color.r)
    pixels[i+1]=THREE.DataUtils.toHalfFloat(color.g)
    pixels[i+2]=THREE.DataUtils.toHalfFloat(color.b)
    pixels[i+3]=THREE.DataUtils.toHalfFloat(1)
  }
  const texture=new THREE.DataTexture(pixels,w,h,THREE.RGBAFormat,THREE.HalfFloatType)
  texture.mapping=THREE.EquirectangularReflectionMapping
  texture.colorSpace=THREE.LinearSRGBColorSpace
  texture.minFilter=texture.magFilter=THREE.LinearFilter
  texture.needsUpdate=true
  return texture
}

function windowAir(sun:THREE.DirectionalLight, layout:LightingLayout) {
  const count=32, y=layout.floorY??0
  const bounds=new THREE.Box3(new THREE.Vector3(-7.98,y+.025,-8.97),new THREE.Vector3(4.28,y+3.33,8.97))
  const size=bounds.getSize(new THREE.Vector3())
  // Integrate sparse dust in view-facing sections. Every section uses the
  // opaque scene depth and the directional-light shadow map. Choose the
  // dominant axis to keep the quadrature stable as the viewer turns.
  const uniforms={sunDepth:{value:null as THREE.DepthTexture|null},shadowTransform:{value:sun.shadow.matrix},
    towardSun:{value:sunward}, apertureZ:{value:layout.windowZ}, floorY:{value:y},
    axis:{value:new THREE.Vector3(1,0,0)}, thickness:{value:size.x/count}}
  const material=new THREE.ShaderMaterial({
    uniforms,defines:{BAYS:layout.windowZ.length},side:THREE.DoubleSide,transparent:true,
    blending:THREE.AdditiveBlending,depthWrite:false,depthTest:true,
    vertexShader:`
      varying vec3 worldSample;
      void main(){worldSample=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(worldSample,1.);}
    `,
    fragmentShader:`
      varying vec3 worldSample;
      uniform vec3 towardSun,axis;
      uniform mat4 shadowTransform;
      uniform float apertureZ[BAYS],floorY,thickness;
      #ifdef SHADOWED_AIR
        uniform highp sampler2DShadow sunDepth;
      #endif
      float litDust(vec3 p){
        float path=(p.x+8.)/-towardSun.x;
        vec3 aperture=p+towardSun*path;
        float zDistance=1000.;
        for(int i=0;i<BAYS;i++) zDistance=min(zDistance,abs(aperture.z-apertureZ[i]));
        float softness=.045+path*.027;
        float opening=(1.-smoothstep(1.67-softness,1.67+softness,zDistance))
          *smoothstep(.90-softness,.90+softness,aperture.y-floorY)
          *(1.-smoothstep(3.28-softness,3.28+softness,aperture.y-floorY));
        if(opening<.003)return 0.;
        float visible=1.;
        #ifdef SHADOWED_AIR
          vec3 uvz=(shadowTransform*vec4(p,1.)).xyz;
          visible=texture(sunDepth,vec3(uvz.xy,uvz.z-.000055));
        #endif
        return .069*exp(-path*.11)*opening*visible;
      }
      void main(){
        vec3 sight=normalize(worldSample-cameraPosition);
        float ds=min(1.35,thickness/max(.12,abs(dot(axis,sight))));
        float phase=.43+.62*pow(max(0.,dot(sight,towardSun)),3.);
        float density=.5*(litDust(worldSample-sight*(.24*ds))+litDust(worldSample+sight*(.24*ds)));
        float alpha=(1.-exp(-density*ds))*phase;
        gl_FragColor=vec4(1.,.78,.52,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  material.forceSinglePass=true
  const planes=[0,1,2].map(axis=>{
    const vertices:number[]=[], indices:number[]=[]
    for(let i=0;i<count;i++) {
      const point=bounds.min.getComponent(axis)+(i+.5)*size.getComponent(axis)/count
      for(const [a,b] of [[0,0],[1,0],[1,1],[0,1]]) {
        const v=bounds.min.clone()
        v.setComponent(axis,point)
        v.setComponent((axis+1)%3,bounds.min.getComponent((axis+1)%3)+a*size.getComponent((axis+1)%3))
        v.setComponent((axis+2)%3,bounds.min.getComponent((axis+2)%3)+b*size.getComponent((axis+2)%3))
        vertices.push(v.x,v.y,v.z)
      }
      const j=i*4
      indices.push(j,j+1,j+2,j,j+2,j+3)
    }
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
    geometry.setIndex(indices)
    const mesh=new THREE.Mesh(geometry,material)
    mesh.visible=axis===0
    mesh.renderOrder=2
    mesh.onBeforeRender=()=>{
      const depth=sun.shadow.map?.depthTexture
      const pcf=depth?.compareFunction===THREE.LessEqualCompare
      if(pcf!==Boolean(material.defines.SHADOWED_AIR)) {
        if(pcf) material.defines.SHADOWED_AIR=1
        else delete material.defines.SHADOWED_AIR
        material.needsUpdate=true
      }
      uniforms.sunDepth.value=pcf ? depth! : null
    }
    mesh.name='窗内斜光 · '+axis
    return mesh
  })
  const sight=new THREE.Vector3()
  function update(camera:THREE.Camera) {
    camera.getWorldDirection(sight)
    const a=Math.abs(sight.x), b=Math.abs(sight.y), c=Math.abs(sight.z)
    const axis=a>b && a>c ? 0 : b>c ? 1 : 2
    uniforms.axis.value.set(0,0,0).setComponent(axis,1)
    uniforms.thickness.value=size.getComponent(axis)/count
    planes.forEach((plane,i)=>plane.visible=i===axis)
  }
  return {planes,update}
}

export function addSampleInteriorLighting(scene:THREE.Scene, layout:LightingLayout) {
  const group=new THREE.Group()
  group.name='虚构教学样板 · 窗光与灯具'
  const fy=layout.floorY??0
  const sun=new THREE.DirectionalLight(0xffce97,3.32)
  sun.name='云隙斜阳'
  sun.target.position.set(-.3,fy+1.2,.3)
  sun.position.copy(sun.target.position).addScaledVector(sunward,30)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-13,right:13,top:10,bottom:-10,near:1.5,far:60})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.normalBias=.013
  sun.shadow.bias=-.00012
  sun.shadow.radius=2
  group.add(sun,sun.target,new THREE.HemisphereLight(0xc1cfdc,0xb1a396,.26))
  RectAreaLightUniformsLib.init()
  for(const z of layout.windowZ) {
    const sky=new THREE.RectAreaLight(0xcbddf3,2.35,3.30,2.34)
    sky.position.set(-7.95,fy+2.10,z)
    sky.lookAt(0,fy+2.10,z)
    sky.name='半球漫射窗光'
    group.add(sky)
  }
  for(const [x,z] of layout.fixtures) {
    const hall=x>4.45
    const lamp=new THREE.SpotLight(hall?0xffe6bd:0xffefda,hall?13:15,hall?7.2:8.6,1.35,.87,2)
    lamp.position.set(x,fy+layout.ceilingHeight-.19,z)
    lamp.name='顶灯场照'
    lamp.target.position.set(x,fy,z)
    group.add(lamp,lamp.target)
  }
  const north=new THREE.SpotLight(0xc1d9ea,18,9,1.06,.91,2)
  north.position.set(6.36,fy+2.70,-8.88)
  north.target.position.set(6.36,fy+1.,-3.)
  group.add(north,north.target)
  scene.background=new THREE.Color(0x909da4)
  scene.environment=roomProbe(layout)
  scene.environmentIntensity=.44
  const air=windowAir(sun,layout)
  group.add(weatherSky(),...air.planes)
  scene.add(group)
  return {update:air.update}
}
