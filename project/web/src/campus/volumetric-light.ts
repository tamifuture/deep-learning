import * as THREE from 'three'
import { occupiedWingSections } from './interior-layout.ts'

// The low-resolution target stores sunlight, optical depth and log2(1 + view
// depth). Reconstruct before grading the linear HDR scene. Depth-aware weights
// keep foreground leaves, window mullions and passage piers out of air behind them.
export const volumetricCompositeGLSL = `
  vec3 applyVolumetricLight(vec3 sceneLight, sampler2D volumeMap, vec2 uv, float eyeDepth, vec3 sunlight) {
    ivec2 size = textureSize(volumeMap,0);
    vec2 coord = uv*vec2(size)-.5;
    ivec2 corner=ivec2(floor(coord));
    vec2 f=fract(coord);
    float z=log2(1.+max(eyeDepth,0.));
    vec2 optical=vec2(0.);
    float total=0.;
    for(int y=0;y<2;y++) for(int x=0;x<2;x++) {
      vec3 tap=texelFetch(volumeMap,clamp(corner+ivec2(x,y),ivec2(0),size-1),0).rgb;
      vec2 bilinear=mix(1.-f,f,vec2(float(x),float(y)));
      float difference=abs(tap.b-z);
      float weight=bilinear.x*bilinear.y/(.001+difference*difference*15.);
      // A subpixel edge can miss all four low-resolution depth samples. Bound
      // the optical path there using the actual full-resolution foreground.
      float fraction=clamp(eyeDepth/max(.05,exp2(tap.b)-1.),0.,1.);
      optical+=weight*tap.rg*fraction;
      total+=weight;
    }
    optical/=max(total,.00001);
    return sceneLight*exp(-optical.y)+sunlight*optical.x;
  }
`

const fragmentShader = `
  uniform sampler2D receiverDepth;
  uniform highp sampler2DShadow sunDepth;
  uniform sampler2D cloudWindow;
  uniform mat4 clipToView,eyeToWorld,shadowTransform;
  uniform vec3 eye,sunVector;
  uniform float seconds;
  in vec2 screenUV;
  out vec4 result;

  float airDensity(vec3 p) {
    // Trace each sample toward the surveyed south facade before sampling the shared sun shadow.
    if(p.x>-59.72 && p.x<-41.45 && p.z>20.12 && p.z<31.55 && p.y>.92 && p.y<8.52) {
      float distanceZ=31.60-p.z;
      float floorY=p.y<4.6?.90:4.60;
      float height=p.y-floorY;
      vec3 aperture=p+sunVector*(distanceZ/max(.05,sunVector.z));
      float bay=abs(mod(aperture.x+83.,3.55)-1.775);
      float windowHead=p.y<4.6?3.28:3.76;
      float apertureY=aperture.y-floorY;
      float slot=smoothstep(.039,.075,bay)*(1.-smoothstep(1.10,1.15,bay));
      slot*=smoothstep(.76,.87,apertureY)*(1.-smoothstep(windowHead-.10,windowHead,apertureY));
      slot*=smoothstep(.034,.075,abs(apertureY-mix(.74,windowHead,.72)));
      slot*=smoothstep(-59.73,-59.40,aperture.x)*(1.-smoothstep(-41.85,-41.4,aperture.x));
      float fade=exp(-.21*distanceZ)*(1.-smoothstep(8.1,11.2,distanceZ));
      return .058*slot*fade*smoothstep(.025,.35,height)*(1.-smoothstep(windowHead,windowHead+.14,height));
    }
    float a=abs(p.x);
    if(p.y<16.0 && (${occupiedWingSections.map(([l,r,b,t])=>
      `(a>=${l.toFixed(2)} && a<=${r.toFixed(2)} && p.z>=${b.toFixed(2)} && p.z<=${t.toFixed(2)})`).join(' || ')}))return 0.;
    float court=(1.-smoothstep(45.,85.,abs(p.x)))*
      smoothstep(-82.,-40.,p.z)*(1.-smoothstep(150.,185.,p.z));
    float underRoof= (1.-smoothstep(18.,24.,abs(p.x)))*
      smoothstep(-31.,-25.,p.z)*(1.-smoothstep(0.,6.,p.z));
    float indoor=(1.-smoothstep(0.,5.,p.z))*(1.-smoothstep(5.,24.,-p.z))*
      smoothstep(19.,23.,abs(p.x));
    float beds=exp(-.18*abs(abs(p.x)-24.))*
      (exp(-.13*abs(p.z-38.))+exp(-.13*abs(p.z-18.))+
       exp(-.13*abs(p.z-80.))+exp(-.13*abs(p.z-108.)));
    float portals=(1.-smoothstep(13.,26.,abs(p.x)))*
      (exp(-.082*abs(p.z-4.))+exp(-.09*abs(p.z+30.)));
    // Rain caught in the small planted beds evaporates along the lee side
    // of the crowns. The shadow map alone cuts this continuous air into rays.
    vec2 wake=p.xz+sunVector.xz*2.3;
    float nearCrown=exp(-.26*abs(abs(wake.x)-24.))*
      (exp(-.24*abs(wake.y-38.))+exp(-.24*abs(wake.y-18.)))*
      exp(-.65*abs(p.y-2.65));
    float apron=exp(-.048*abs(p.x+9.)-.071*abs(p.z-14.)-.23*abs(p.y-4.1));
    float damp=sin(dot(p.xz,vec2(.113,.078))+.19*p.y+seconds*.029)*
               cos(dot(p.xz,vec2(-.076,.102))-.24*p.y-seconds*.017);
    float groundLayer=exp(-max(p.y-.25,0.)*.21);
    float drift=exp(-.28*abs(p.y-(2.1+.72*damp)));
    float depth=(.00032+.0009*groundLayer+.014*beds*drift+.055*nearCrown+
      .026*portals*drift+.0034*apron)*court;
    return depth*(.84+.16*damp)*(1.-.68*underRoof)*(1.-.98*indoor);
  }

  float cloudTransmission(vec3 p) {
    vec3 across=normalize(vec3(sunVector.z,0.,-sunVector.x));
    vec3 up=cross(sunVector,across);
    vec3 offset=p-vec3(0.,1.,33.);
    vec2 projected=vec2(dot(offset,across),dot(offset,up));
    vec2 uv=vec2(.52,.29)+projected/vec2(154.,23.)+vec2(seconds*.000027,0.);
    float opening=textureLod(cloudWindow,clamp(uv,.002,.998),0.).r;
    return .055+.945*opening*opening;
  }

  float sunVisibility(vec3 shadow) {
    vec2 edge=min(shadow.xy,1.-shadow.xy);
    float margin=min(min(edge.x,edge.y),min(shadow.z,1.-shadow.z));
    if(margin<=0.)return 0.;
    return texture(sunDepth,vec3(shadow.xy,shadow.z-.000075))*smoothstep(0.,.013,margin);
  }

  void main(){
    float depth=texture(receiverDepth,screenUV).r;
    vec4 at=clipToView*vec4(screenUV*2.-1.,depth*2.-1.,1.);
    vec3 endpoint=at.xyz/at.w;
    float viewDepth=max(-endpoint.z,.001);
    float distanceToSurface=length(endpoint);
    vec3 ray=mat3(eyeToWorld)*(endpoint/distanceToSurface);
    float lengthInAir=min(distanceToSurface,112.);
    // Intersect the low local layer before marching it, including upstairs
    // and aerial views. No under-ground samples or shafts in high sky.
    float bottom=(-.2-eye.y)/(abs(ray.y)<.00001?.00001:ray.y);
    float top=(24.-eye.y)/(abs(ray.y)<.00001?.00001:ray.y);
    float start=max(0.,min(bottom,top));
    float finish=min(lengthInAir,max(bottom,top));
    result=vec4(0.,0.,log2(1.+viewDepth),1.);
    if(finish<=start)return;

    vec3 shadowOrigin=(shadowTransform*vec4(eye,1.)).xyz;
    vec3 shadowRay=mat3(shadowTransform)*ray;
    // An anisotropic warm forward lobe plus a broad overcast-sky lobe. The
    // angle comes from the actual world light, independent of its screen UV.
    float cosine=dot(ray,sunVector);
    float lobe=1.45-1.05*cosine;
    float phase=.16+.16/(lobe*lobe);
    float optical=0.,inscatter=0.,transmittance=1.;
    // Deterministic stratified quadrature. Reuse the same offsets each frame
    // without reprojection/history, including after turning and teleporting.
    float seed=fract(dot(floor(gl_FragCoord.xy),vec2(.754877666,.569840296)));
    for(int i=0;i<MARCH_STEPS;i++){
      float a=float(i)/float(MARCH_STEPS),b=float(i+1)/float(MARCH_STEPS);
      a=a*(.38+.62*a); b=b*(.38+.62*b);
      float stepLength=(finish-start)*(b-a);
      float midpoint=start+(finish-start)*mix(a,b,.28+.44*seed);
      vec3 p=eye+midpoint*ray;
      float density=airDensity(p);
      float extinction=.52*density*stepLength;
      float lit=sunVisibility(shadowOrigin+midpoint*shadowRay)*cloudTransmission(p);
      optical+=extinction;
      float nextTransmittance=exp(-optical);
      inscatter+=(transmittance-nextTransmittance)*lit;
      transmittance=nextTransmittance;
    }
    result.r=inscatter*phase*1.9;
    result.g=optical;
  }
`

export function createVolumetricLight(quality:'high'|'ultra') {
  const cloudUrl=new URL('./surfaces/rain-break-cloud-window.png',import.meta.url)
  const cloud=typeof document==='undefined'?new THREE.Texture():new THREE.TextureLoader().load(cloudUrl.href)
  cloud.colorSpace=THREE.NoColorSpace
  const target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false,
    minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,generateMipmaps:false})
  target.texture.name='湿空气 · 方向阴影散射'
  const uniforms={
    receiverDepth:{value:null as THREE.Texture|null},sunDepth:{value:null as THREE.Texture|null},
    cloudWindow:{value:cloud},clipToView:{value:new THREE.Matrix4()},eyeToWorld:{value:new THREE.Matrix4()},
    shadowTransform:{value:new THREE.Matrix4()},sunVector:{value:new THREE.Vector3()},
    eye:{value:new THREE.Vector3()},seconds:{value:0},
  }
  const material=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,uniforms,
    defines:{MARCH_STEPS:quality==='ultra'?52:32},depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`precision highp float;
      in vec3 position; out vec2 screenUV;
      void main(){screenUV=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:'precision highp float;\nprecision highp int;\n'+fragmentShader})
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  const triangle=new THREE.Mesh(geometry,material)
  triangle.frustumCulled=false
  const scene=new THREE.Scene(),passCamera=new THREE.Camera()
  scene.name='湿空气 · 太阳阴影步进'
  scene.add(triangle)
  const lightTarget=new THREE.Vector3()
  return {
    setSize(width:number,height:number) {
      const divisor=quality==='ultra'?3:4
      target.setSize(Math.max(1,Math.ceil(width/divisor)),Math.max(1,Math.ceil(height/divisor)))
    },
    render(renderer:THREE.WebGLRenderer,depthTexture:THREE.Texture,camera:THREE.PerspectiveCamera,sun:THREE.DirectionalLight,seconds:number) {
      const shadow=sun.shadow.map?.depthTexture
      if(!sun.visible || !shadow || shadow.compareFunction!==THREE.LessEqualCompare)return null
      uniforms.receiverDepth.value=depthTexture;uniforms.sunDepth.value=shadow
      uniforms.clipToView.value.copy(camera.projectionMatrixInverse)
      uniforms.eyeToWorld.value.copy(camera.matrixWorld)
      uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld)
      uniforms.shadowTransform.value.copy(sun.shadow.matrix)
      uniforms.sunVector.value.setFromMatrixPosition(sun.matrixWorld)
        .sub(lightTarget.setFromMatrixPosition(sun.target.matrixWorld)).normalize()
      uniforms.seconds.value=seconds
      const previous=renderer.getRenderTarget()
      try { renderer.setRenderTarget(target);renderer.render(scene,passCamera) }
      finally { renderer.setRenderTarget(previous) }
      return target.texture
    },
    dispose(){target.dispose();geometry.dispose();material.dispose();cloud.dispose()},
  }
}
