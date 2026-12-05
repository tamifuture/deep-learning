import * as THREE from 'three'

const daylightURL = new URL('./surfaces/passage-daylight.png', import.meta.url).href
let daylight: THREE.Texture | undefined
export const passageDusk = {value:0}

export function passageDaylight() {
  if (!daylight) {
    daylight = typeof document === 'undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(daylightURL)
    // The first PNG row is the floor chart at the northern limit.
    daylight.flipY = false
    daylight.colorSpace = THREE.NoColorSpace
    daylight.generateMipmaps = false
    daylight.minFilter = daylight.magFilter = THREE.LinearFilter
  }
  return daylight
}

// Doorways have different clear head heights and different orientations in the
// sunset panorama. Both openings contribute continuously, including at midspan.
export const portalLight = /* glsl */`
  const vec3 northSky = vec3(.62,.73,.88);
  const vec3 southSky = vec3(.96,.78,.59);
  float passageFootprint(vec3 p) {
    float lateral=1.-smoothstep(19.9,20.3,abs(p.x));
    return lateral*smoothstep(-30.1,-28.9,p.z)*(1.-smoothstep(5.4,6.5,p.z))
      * (1.-smoothstep(8.52,8.74,p.y));
  }
  vec3 wallChart(vec2 texel,float direction,float height) {
    vec2 chart=vec2(mod(direction,2.)*104.,352.+floor(direction*.5)*88.+height*176.);
    vec3 v=texture2D(passageDaylightMap,(texel+chart)/vec2(208.,1056.)).rgb;
    return 2.*v*v;
  }
  vec3 verticalPortalLight(vec3 p,vec3 n) {
    vec2 texel=.5+clamp((p.xz+vec2(20.,29.2))/vec2(40.,35.),0.,1.)*vec2(103.,87.);
    float layer=clamp((p.y-1.06)/2.42,0.,3.);
    float a=floor(layer),b=min(3.,a+1.);
    float xd=n.x>0.?0.:1.,zd=n.z>0.?2.:3.;
    vec3 westEast=mix(wallChart(texel,xd,a),wallChart(texel,xd,b),fract(layer));
    vec3 northSouth=mix(wallChart(texel,zd,a),wallChart(texel,zd,b),fract(layer));
    return mix(westEast,northSouth,abs(n.z)/max(.001,abs(n.z)+abs(n.x)));
  }
  float fixtureLight(vec3 p,vec3 n) {
    float z=clamp(-4.+9.*floor((p.z+4.)/9.+.5),-22.,-4.);
    vec3 toLens=vec3((p.x>=0.?10.:-10.)-p.x,8.40-p.y,z-p.z);
    float d2=dot(toLens,toLens);
    return max(0.,dot(n,toLens*inversesqrt(max(.01,d2))))*
      max(0.,toLens.y)*inversesqrt(max(.01,d2))*8.5/(d2+2.);
  }`

export const shelterLighting = /* glsl */`
  vec3 passageN=normalize(finishNormal);
  float covered=passageFootprint(finishWorld)*duskFinish;
  if(covered>.0001) {
    vec3 lightField;
    if(abs(passageN.y)>.75) {
      vec2 uv=clamp(vec2((finishWorld.x+20.)/40.,(finishWorld.z+29.2)/35.),0.,1.);
      uv=(vec2(.5)+uv*vec2(207.,175.))/vec2(208.,1056.);
      if(passageN.y<0.) uv.y+=1./6.;
      vec3 aperture=texture2D(passageDaylightMap,uv).rgb;
      aperture*=aperture;
      lightField=vec3(.072,.077,.084)+northSky*aperture.r+southSky*aperture.g;
      if(passageN.y<0.) {
        // The ceiling sees the exterior pavement plus a first diffuse bounce
        // from the actual distribution of daylight on the interior floor.
        lightField=vec3(.043,.042,.041)+aperture.r*vec3(.47,.39,.32)+
          aperture.g*vec3(.32,.36,.40)+aperture.b*vec3(.37,.34,.31);
        float beam=min(abs(finishWorld.z-columnLinesZ.x),abs(finishWorld.z-columnLinesZ.y));
        lightField*=.78+.22*smoothstep(.56,1.42,beam);
        vec2 lamp=vec2(abs(finishWorld.x)-10.,finishWorld.z-
                      clamp(-4.+9.*floor((finishWorld.z+4.)/9.+.5),-22.,-4.));
        lightField+=vec3(.078,.051,.026)*exp(-dot(lamp,lamp)*.115);
      }
    } else {
      lightField=verticalPortalLight(finishWorld,passageN);
      float atSlab=smoothstep(7.67,8.52,finishWorld.y);
      lightField*=1.-.24*atSlab;
    }
    // Diffuse direct from the six specified fixtures. A small wide component
    // under their housings represents light reflected off the surrounding finish.
    float pool=fixtureLight(finishWorld,passageN);
    lightField+=vec3(1.,.76,.52)*pool;
    reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,
        diffuseColor.rgb*lightField,covered);
  }`

/** Low-altitude light scattered on each short stretch of open court beyond
 * the two porches. Use actual fragment depth so nearer trees and structures
 * interrupt the path, with no transparent cards at either doorway. */
export function addCourtAir(site:THREE.Group) {
  const weight={value:0}
  const materials=new Set<THREE.Material>()
  site.traverse(obj=>{
    if(obj instanceof THREE.Mesh) {
      for(const m of Array.isArray(obj.material)?obj.material:[obj.material]) {
        if(m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial) materials.add(m)
      }
    }
  })
  for(const material of materials) {
    const original=material.onBeforeCompile
    const key=material.customProgramCacheKey()
    const standard=material instanceof THREE.MeshStandardMaterial
    material.onBeforeCompile=function(shader,renderer) {
      original.call(this,shader,renderer)
      shader.uniforms.courtAirWeight=weight
      if (!standard) shader.vertexShader=shader.vertexShader
        .replace('#include <fog_pars_vertex>', '#include <fog_pars_vertex>\nvarying vec3 airViewPosition;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nairViewPosition=-mvPosition.xyz;')
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <fog_pars_fragment>',`#include <fog_pars_fragment>
          uniform float courtAirWeight;
          ${standard?'':'varying vec3 airViewPosition;'}
          float outsideAir(vec3 a,vec3 b,vec3 courtRay,vec3 invRay) {
            vec3 t0=(a-cameraPosition)*invRay, t1=(b-cameraPosition)*invRay;
            vec3 tNear=min(t0,t1), tFar=max(t0,t1);
            float tIn=max(max(max(tNear.x,tNear.y),tNear.z),0.);
            float tOut=min(min(min(tFar.x,tFar.y),tFar.z),1.);
            vec3 mid=cameraPosition+courtRay*((tIn+tOut)*.5);
            return max(tOut-tIn,0.)*(1.-smoothstep(8.,13.,mid.y))*(1.-smoothstep(17.,24.,abs(mid.x)));
          }`)
        .replace('#include <fog_fragment>',`#include <fog_fragment>
          #ifdef USE_FOG
          if(courtAirWeight>.001) {
            vec3 courtRay=(vec4(-${standard?'vViewPosition':'airViewPosition'},0.)*viewMatrix).xyz;
            // Intersect a finite camera-to-fragment segment with the two
            // rain-filled exterior courts. Both boxes stop beyond the roof line.
            vec3 invRay=mix(vec3(-1.),vec3(1.),step(0.,courtRay))/max(abs(courtRay),vec3(.00001));
            float farZ=cameraPosition.z+courtRay.z;
            float north=min(cameraPosition.z,farZ)<-29.5 ?
              outsideAir(vec3(-24.,.15,-78.),vec3(24.,13.,-29.5),courtRay,invRay):0.;
            float south=max(cameraPosition.z,farZ)>6.1 ?
              outsideAir(vec3(-24.,.15,6.1),vec3(24.,13.,39.),courtRay,invRay):0.;
            float opticalDepth=length(courtRay)*(.0039*north+.0028*south);
            vec3 fogLight=fogColor*mix(vec3(1.),vec3(1.07,1.02,.94),north/max(.001,north+south));
            gl_FragColor.rgb=mix(gl_FragColor.rgb,fogLight,courtAirWeight*(1.-exp(-opticalDepth)));
          }
          #endif`)
    }
    material.customProgramCacheKey=()=>key+'|court-air'
  }
  return (position:THREE.Vector3,walking:boolean)=>{
    const s=THREE.MathUtils.smoothstep
    weight.value=walking ? (1-s(Math.abs(position.x),19.8,28))*(1-s(position.y,8.5,13))*
      s(position.z,-82,-43)*(1-s(position.z,25,50)) : 0
  }
}
