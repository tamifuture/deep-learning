import * as THREE from 'three'
import { annexTexture } from './classroom-surfaces.ts'
import { passageDaylight, passageDusk, portalLight } from './passage-light.ts'

export function finishHallSurfaces(plasters:THREE.MeshStandardMaterial[], terrazzo:THREE.MeshStandardMaterial) {
  for(const mat of [...plasters,terrazzo]){
    const stone=mat===terrazzo
    mat.map=annexTexture(stone?'terrazzo':'plaster')
    mat.normalMap=annexTexture(stone?'terrazzoNormal':'plasterNormal')
    mat.normalScale.setScalar(stone?.82:.26)
    mat.customProgramCacheKey=()=>stone?'annex-stair-scan':'annex-wall-scan'
    mat.onBeforeCompile=shader=>{
      if(!stone){
        shader.uniforms.passageDusk=passageDusk
        shader.uniforms.passageDaylightMap={value:passageDaylight()}
      }
      shader.vertexShader='varying vec3 finishPt;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        vec4 fp=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          fp=instanceMatrix*fp;
        #endif
        finishPt=(modelMatrix*fp).xyz;
        vec3 grainFace=abs(inverseTransformDirection(normalize(transformedNormal),viewMatrix));
        vec2 grainPt=grainFace.y>.65?finishPt.xz:grainFace.z>.65?finishPt.xy:finishPt.zy;
        vMapUv=grainPt*${stone?'.50':'1.0'};
        vNormalMapUv=vMapUv;
        #include <project_vertex>`)
      shader.fragmentShader='varying vec3 finishPt;\n'+shader.fragmentShader
        .replace('#include <color_fragment>',`#include <color_fragment>
          float level=finishPt.y-(finishPt.y<4.60?.90:finishPt.y<8.76?4.60:8.76);
          float baseShadow=1.0-.14*exp(-10.*max(level,0.));
          diffuseColor.rgb*=baseShadow;`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=${stone?'.40+.34*sampledDiffuseColor.a':'clamp(roughnessFactor+.19*(sampledDiffuseColor.a-.68),.29,.98)'};`)
      if(!stone) shader.fragmentShader='uniform float passageDusk;uniform sampler2D passageDaylightMap;\n'+portalLight+shader.fragmentShader.replace(
        '#include <aomap_fragment>',`#include <aomap_fragment>
        if (abs(abs(finishPt.x)-20.)<.08 && finishPt.z>=-26. && finishPt.z<=0. &&
            finishPt.y<8.53 && passageDusk>.5) {
          vec3 face=normalize(cross(dFdx(finishPt),dFdy(finishPt)));
          if (face.x*sign(finishPt.x)<-.9) {
            vec3 incoming=verticalPortalLight(finishPt,face)+vec3(1.,.76,.52)*fixtureLight(finishPt,face);
            reflectedLight.indirectDiffuse=diffuseColor.rgb*incoming;
            totalEmissiveRadiance*=.32;
          }
        }`)
    }
  }
}
