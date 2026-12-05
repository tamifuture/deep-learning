import * as THREE from 'three'
import {registerPlayerTarget} from './primary-target.ts'
import {createVolumetricLight, volumetricCompositeGLSL} from './volumetric-light.ts'

export type Imaging = {
  exposure: number
  tone: boolean
  grade: number
  bloom: number
  volume: number
  detail: number
  vignette: number
  grain: number
  aa: boolean
}
export const filmDefaults: Imaging = {
  exposure: 0.17, tone: true, grade: 0.80, bloom: 0.17, volume: 1,
  detail: 0.19, vignette: 0.13, grain: 0.13, aa: true,
}

const vertex = `
varying vec2 uv0;
void main() {
  uv0=position.xy*.5+.5;
  gl_Position=vec4(position.xy,0.,1.);
}`
const screenTriangle = new THREE.BufferGeometry()
screenTriangle.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
const lensCamera = new THREE.Camera()
const brightPass = `
varying vec2 uv0;
uniform sampler2D source;
uniform vec2 texel;
uniform float firstPass;
const vec3 luma=vec3(.2126,.7152,.0722);
vec3 fetchHighlight(vec2 offset){
  vec3 c=texture2D(source,uv0+texel*offset).rgb;
  if(any(isnan(c)) || any(isinf(c)))return vec3(0.);
  if(firstPass>0.5){
    float y=dot(c,luma);
    float weight=smoothstep(.74,1.75,y);
    c*=weight*max(y-.64,0.)/max(y,.001);
  }
  return c;
}
void main(){
  vec3 c=fetchHighlight(vec2(-1.5,-1.5))+fetchHighlight(vec2(1.5,-1.5))
        +fetchHighlight(vec2(-1.5,1.5))+fetchHighlight(vec2(1.5,1.5));
  c+=2.*fetchHighlight(vec2(0.));
  gl_FragColor=vec4(c/6.,1.);
}`

const finishPass = `
varying vec2 uv0;
uniform sampler2D hdrImage,sceneDepth,bloomA,bloomB,bloomC,volumeMap;
uniform vec2 pixel,clipRange;
uniform vec3 incidentSun;
uniform float useVolume, exposureEV, applyTone, gradeAmount, bloomAmount, detailAmount, vignetteAmount, grainAmount;
const vec3 lum=vec3(.2126,.7152,.0722);
${volumetricCompositeGLSL}
vec3 encodeSRGB(vec3 c) {
  return mix(12.92*c,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),c));
}
// A luminance toe with a smooth shoulder leaves neutral paving neutral.
// Compress the brightest channel toward grey only as it leaves display gamut.
vec3 filmResponse(vec3 color) {
  float y=max(dot(color,lum),.000001);
  float x=pow(y,1.22);
  float mapped=x*(1.4*x+.06)/(x*(1.4*x+.5)+.095);
  vec3 outColor=color*(mapped/y);
  float peak=max(outColor.r,max(outColor.g,outColor.b));
  float chroma=min(1.,(1.-mapped)/max(peak-mapped,.000001));
  return mix(vec3(mapped),outColor,chroma);
}
void main(){
  vec3 c=texture2D(hdrImage,uv0).rgb;
  if(any(isnan(c)) || any(isinf(c)))c=vec3(0.);
  if(detailAmount>0.) {
    vec2 t=pixel*1.35;
    vec3 neighbours=texture2D(hdrImage,uv0+vec2(t.x,0.)).rgb+texture2D(hdrImage,uv0-vec2(t.x,0.)).rgb+
                    texture2D(hdrImage,uv0+vec2(0.,t.y)).rgb+texture2D(hdrImage,uv0-vec2(0.,t.y)).rgb;
    if(any(isnan(neighbours)) || any(isinf(neighbours)))neighbours=4.*c;
    float l=dot(c,lum), avg=dot(neighbours,lum)*.25;
    float residual=clamp((l-avg)/(.045+l+avg),-.20,.20);
    c*=1.+detailAmount*residual;
  }
  if(useVolume>0.){
    float z=texture2D(sceneDepth,uv0).r;
    float viewDepth=(clipRange.x*clipRange.y)/(clipRange.y-z*(clipRange.y-clipRange.x));
    vec3 lit=applyVolumetricLight(c,volumeMap,uv0,viewDepth,incidentSun);
    c=mix(c,lit,useVolume);
  }
  if(bloomAmount>0.) {
    vec3 glow=.23*texture2D(bloomA,uv0).rgb+.45*texture2D(bloomB,uv0).rgb+.32*texture2D(bloomC,uv0).rgb;
    c+=bloomAmount*glow;
  }
  c=max(c,vec3(0.))*exp2(exposureEV);
  if(gradeAmount>0.) {
    float y=dot(c,lum);
    float shade=1.-smoothstep(.035,.32,y);
    float light=smoothstep(.32,1.6,y);
    vec3 split=c*(1.+gradeAmount*(shade*vec3(-.065,.012,.12)+light*vec3(.12,.025,-.095)));
    split*=y/max(dot(split,lum),.00001);
    c=mix(vec3(y),split,1.+gradeAmount*.095);
  }
  if(applyTone>.5) c=filmResponse(max(vec3(0.),c));
  if(gradeAmount>0.) {
    float y=max(dot(c,lum),.00001);
    float pivot=.18;
    float contrast=clamp(pow(y/pivot,.045*gradeAmount),.90,1.045);
    c*=contrast;
  }
  c*=1.-vignetteAmount*smoothstep(.20,.79,length((uv0-.5)*vec2(1.08,1.)));
  c=encodeSRGB(max(c,vec3(0.)));
  float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  c+=noise*grainAmount*.016*(1.-smoothstep(.6,1.,dot(c,lum)));
  gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`

export type RenderSection = 'scene'|'volume'|'post'
export type SectionHook = (section:RenderSection,begin:boolean)=>void

export function createCinema(renderer:THREE.WebGLRenderer,quality:'high'|'ultra',sun:THREE.DirectionalLight) {
  const depth = new THREE.DepthTexture(1,1,THREE.UnsignedIntType)
  const mainTarget = new THREE.WebGLRenderTarget(1,1,{
    type:THREE.HalfFloatType, colorSpace:THREE.LinearSRGBColorSpace, depthTexture:depth,
    samples:Math.min(quality==='ultra'?4:2,renderer.capabilities.maxSamples), stencilBuffer:false,
  })
  mainTarget.texture.name='Player linear HDR'
  registerPlayerTarget(mainTarget)
  const volumes=createVolumetricLight(quality)
  const brightTargets=[4,8,16].map(scale=>{
    const t=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false})
    t.texture.name='Highlight diffusion 1/'+scale
    return t
  })
  const bright=new THREE.ShaderMaterial({
    toneMapped:false,depthTest:false,depthWrite:false,vertexShader:vertex,fragmentShader:brightPass,
    uniforms:{source:{value:mainTarget.texture},texel:{value:new THREE.Vector2()},firstPass:{value:1}},
  })
  const f={
    hdrImage:{value:mainTarget.texture},sceneDepth:{value:depth},volumeMap:{value:null as THREE.Texture|null},
    bloomA:{value:brightTargets[0].texture},bloomB:{value:brightTargets[1].texture},bloomC:{value:brightTargets[2].texture},
    pixel:{value:new THREE.Vector2()},clipRange:{value:new THREE.Vector2()},incidentSun:{value:new THREE.Color()},
    useVolume:{value:1},exposureEV:{value:0},applyTone:{value:1},gradeAmount:{value:1},
    bloomAmount:{value:1},detailAmount:{value:1},vignetteAmount:{value:1},grainAmount:{value:0},
  }
  const final=new THREE.ShaderMaterial({
    toneMapped:false,depthTest:false,depthWrite:false,vertexShader:vertex,fragmentShader:finishPass,uniforms:f,
  })
  const quad=new THREE.Mesh(screenTriangle,bright)
  quad.frustumCulled=false
  const screen=new THREE.Scene()
  screen.add(quad)
  const settings={...filmDefaults}
  const size=new THREE.Vector2()
  function setSize() {
    renderer.getDrawingBufferSize(size)
    const samples=settings.aa?Math.min(quality==='ultra'?4:2,renderer.capabilities.maxSamples):0
    if(mainTarget.samples!==samples){mainTarget.dispose();mainTarget.samples=samples}
    mainTarget.setSize(size.x,size.y)
    brightTargets.forEach((target,i)=>target.setSize(Math.max(1,Math.ceil(size.x/(4<<i))),Math.max(1,Math.ceil(size.y/(4<<i)))))
    volumes.setSize(size.x,size.y)
    f.pixel.value.set(1/size.x,1/size.y)
  }
  function render(scene:THREE.Scene,camera:THREE.PerspectiveCamera,time:number,hook?:SectionHook) {
    hook?.('scene',true)
    renderer.setRenderTarget(mainTarget)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    hook?.('scene',false)
    hook?.('volume',true)
    const scattering=settings.volume>0 ? volumes.render(renderer,depth,camera,sun,time) : null
    hook?.('volume',false)
    hook?.('post',true)
    if(settings.bloom>0){
      let source=mainTarget
      quad.material=bright
      for(const target of brightTargets){
        bright.uniforms.texel.value.set(1/source.width,1/source.height)
        bright.uniforms.source.value=source.texture
        bright.uniforms.firstPass.value=source===mainTarget?1:0
        renderer.setRenderTarget(target)
        renderer.render(screen,lensCamera)
        source=target
      }
    }
    quad.material=final
    f.exposureEV.value=settings.exposure
    f.applyTone.value=Number(settings.tone)
    f.gradeAmount.value=settings.grade
    f.bloomAmount.value=settings.bloom
    f.useVolume.value=scattering?settings.volume:0
    f.volumeMap.value=scattering
    f.clipRange.value.set(camera.near,camera.far)
    f.incidentSun.value.copy(sun.color).multiplyScalar(sun.intensity)
    f.detailAmount.value=settings.detail
    f.vignetteAmount.value=settings.vignette
    f.grainAmount.value=settings.grain
    renderer.setRenderTarget(null)
    renderer.render(screen,lensCamera)
    hook?.('post',false)
  }
  return {settings,mainTarget,render,setSize}
}
