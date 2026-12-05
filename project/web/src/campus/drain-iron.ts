import * as THREE from 'three'

export function castGullyIron() {
  const url=new URL('./surfaces/drain-iron.webp',import.meta.url).href
  const profile=typeof document==='undefined'?new THREE.Texture():new THREE.TextureLoader().load(url)
  profile.wrapS=profile.wrapT=THREE.RepeatWrapping;profile.anisotropy=4
  const mat=new THREE.MeshStandardMaterial({color:0xa6a6a0,metalness:.76,roughness:.47})
  mat.name='湿铸铁 · 高棱磨耗及槽底氧化'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.ironSurvey={value:profile}
    shader.vertexShader='varying vec3 ironWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
      'ironWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>')
    shader.fragmentShader='varying vec3 ironWorld;uniform sampler2D ironSurvey;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 castUV=ironWorld.xz+ironWorld.y*vec2(.67,-1.06);
        vec4 ironRecord=texture2D(ironSurvey,castUV*1.55);
        float worn=smoothstep(.054,.064,ironWorld.y);
        float oxide=clamp(ironRecord.r*(1.-worn*.80),0.,1.);
        diffuseColor.rgb*=mix(vec3(.34,.37,.39),vec3(.31,.14,.056),oxide)*(.76+.46*worn);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(.20+.38*ironRecord.a+.14*oxide-.14*worn,.16,.78);
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor*=1.-.77*oxide;
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        normal=normalize(normal+mat3(viewMatrix)*vec3(ironRecord.g-.5,0.,ironRecord.b-.5)*(.39-.18*worn));
      `)
  }
  mat.customProgramCacheKey=()=> 'cast-iron-polished-crowns-v1'
  return mat
}
