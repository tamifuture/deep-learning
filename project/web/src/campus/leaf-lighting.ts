import * as THREE from 'three'

/** Direct light has already passed the shadow map at this point in Three's
 * directional light loop. Only the lit leaf lamina transmits the warm sun. */
export function thinLeafLighting(material:THREE.MeshStandardMaterial) {
  const source=THREE.ShaderChunk.lights_fragment_begin
  const start=source.indexOf('#if ( NUM_DIR_LIGHTS > 0 )')
  const invocation='RE_Direct( directLight,'
  const directional=source.slice(start).replace(invocation,`
    float throughLeaf=max(0.,-dot(geometryNormal,directLight.direction));
    float towardSun=pow(max(0.,dot(-geometryViewDir,directLight.direction)),3.);
    reflectedLight.directDiffuse+=directLight.color*material.diffuseColor*vec3(.48,.72,.21)
        *throughLeaf*(.20+.80*towardSun)*RECIPROCAL_PI;
    `+invocation)
  const previous=material.onBeforeCompile.bind(material)
  material.onBeforeCompile=(shader,renderer)=>{
    previous(shader,renderer)
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',source.slice(0,start)+directional)
  }
  material.customProgramCacheKey=()=> 'shadowed-leaf-transmission-2'
}
