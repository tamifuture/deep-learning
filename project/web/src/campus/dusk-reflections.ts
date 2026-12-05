import * as THREE from 'three'

const probeURL = new URL('./surfaces/rain-break-specular.png', import.meta.url).href

/** Six GGX convolutions of the HDR sky. The SH probe already supplies diffuse
 * irradiance. Feed only the view-dependent lobe into Three's material BRDF. */
export function outdoorSpecular(building:THREE.Group, site:THREE.Group) {
  const probe = typeof document==='undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(probeURL)
  probe.flipY=false
  probe.wrapS=THREE.RepeatWrapping
  probe.generateMipmaps=false
  probe.minFilter=probe.magFilter=THREE.LinearFilter
  const enabled={value:0}
  const materials=new Set<THREE.MeshStandardMaterial>()
  function include(group:THREE.Group) {
    group.traverse(node=>{
    if(!(node instanceof THREE.Mesh)) return
    for(const m of Array.isArray(node.material)?node.material:[node.material]) {
      // Transmissive and distant room impostor glass already trace the plaza;
      // alpha foliage and fully matte grass are outside this probe's budget.
      if(m instanceof THREE.MeshStandardMaterial && (!m.transparent || m.name==='sedan-glass') && !m.alphaTest &&
          m.name!=='glazing' && (m.roughness<.94 || m.metalness>.08) && !materials.has(m)) {
        materials.add(m);attach(m)
      }
    }
    })
  }
  function attach(m:THREE.MeshStandardMaterial) {
    const original=m.onBeforeCompile, key=m.customProgramCacheKey()
    const response=m.name.startsWith('南广场火烧面')?'(.18+.27*film.x+.18*film.y)':
      m.name==='沥青'?'(.10+.42*roadFilm)':'1.'
    m.onBeforeCompile=function(shader,renderer) {
      original.call(this,shader,renderer)
      shader.uniforms.campusSpecular={value:probe}
      shader.uniforms.specularWeather=enabled
      shader.fragmentShader=`
        uniform sampler2D campusSpecular;
        uniform float specularWeather;
        vec3 duskSpecular(vec3 ray,float rough) {
          float lon=atan(ray.z,ray.x)*.15915494+.5;
          float row=clamp(.5-asin(clamp(ray.y,-1.,1.))*.31830989,.00391,.99609);
          float level=clamp(rough,0.,1.)*5., first=floor(level);
          vec3 a=texture2D(campusSpecular,vec2(lon,(row+first)/6.)).rgb;
          vec3 b=texture2D(campusSpecular,vec2(lon,(row+min(first+1.,5.))/6.)).rgb;
          return 16.*mix(a*a,b*b,fract(level));
        }
        `+shader.fragmentShader.replace('#include <lights_fragment_maps>',`
          #include <lights_fragment_maps>
          #ifdef RE_IndirectSpecular
          vec3 eyeRay=reflect(-geometryViewDir,geometryNormal);
          vec3 worldRay=inverseTransformDirection(normalize(mix(eyeRay,geometryNormal,pow4(material.roughness))),viewMatrix);
          vec3 pSpec=cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz;
          // The open-air probe must not look through the roof or back of the
          // tunnel. The polished floor has its own portal and fixture tracing.
          float roof=smoothstep(-31.,-28.,pSpec.z)*(1.-smoothstep(5.,8.,pSpec.z))*
                     (1.-smoothstep(19.4,21.,abs(pSpec.x)))*(1.-smoothstep(8.5,9.8,pSpec.y));
          radiance+=duskSpecular(worldRay,material.roughness)*specularWeather*(1.-roof)*${response};
          #endif`)
    }
    m.customProgramCacheKey=()=>key+'|hdr-specular'
  }
  include(building);include(site)
  return {enable:(wet:boolean)=>{enabled.value=Number(wet)},include}
}
