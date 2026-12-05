import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { exteriorTexture } from './exterior-finishes.ts'

/** Stone liners follow the registered basin footprint. Section joints, stone
 * species and the waterline patina are estimates; top and width retain the
 * walking/collision dimensions of the original coping. */
export function addPoolCoping(group:THREE.Group,basins:readonly {minX:number;maxX:number;minZ:number;maxZ:number}[]) {
  const matrices:THREE.Matrix4[]=[], stamps:THREE.Color[]=[]
  const transform=new THREE.Object3D()
  function course(cx:number,cz:number,length:number,alongZ:boolean) {
    const count=Math.ceil(length/1.04),pitch=length/count
    for(let i=0;i<count;i++){
      const along=(i+.5)*pitch-length*.5
      transform.position.set(cx+(alongZ?0:along),.12,cz+(alongZ?along:0))
      transform.scale.set(pitch-.009,1,1)
      transform.rotation.y=alongZ?Math.PI*.5:0
      transform.updateMatrix()
      matrices.push(transform.matrix.clone())
      stamps.push(new THREE.Color().setScalar(.81+.18*(.5+.5*Math.sin(i*93.7+cx+cz))))
    }
  }
  for(const {minX,maxX,minZ,maxZ} of basins){
    for(const x of [minX,maxX])course(x,(minZ+maxZ)/2,maxZ-minZ+.42,true)
    for(const z of [minZ,maxZ])course((minX+maxX)/2,z,maxX-minX-.42,false)
  }
  const stone=new THREE.MeshStandardMaterial({color:0xb5b0a1,roughness:.65})
  stone.onBeforeCompile=shader=>{
    shader.uniforms.bankStone={value:exteriorTexture('entryStone')}
    shader.vertexShader='varying vec3 bankMetres;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      bankMetres=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
    `)
    shader.fragmentShader='uniform sampler2D bankStone;varying vec3 bankMetres;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 stoneUV=bankMetres.xz+vec2(bankMetres.y*.85);
        vec4 data=texture2D(bankStone,stoneUV*1.32);
        float waterline=1.-smoothstep(.097,.147,bankMetres.y+.016*(data.r-.5));
        diffuseColor.rgb*=mix(vec3(.70,.77,.68),vec3(1.),1.-waterline)*(.68+.62*data.r);
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=.45+.36*data.a-.18*waterline;
      `)
  }
  stone.customProgramCacheKey=()=>'pool-bank-granite'
  const blocks=new THREE.InstancedMesh(new RoundedBoxGeometry(1,.22,.42,1,.016),stone,matrices.length)
  matrices.forEach((m,i)=>{blocks.setMatrixAt(i,m);blocks.setColorAt(i,stamps[i])})
  blocks.castShadow=blocks.receiveShadow=true
  blocks.name='南广场中轴水景 · 分段花岗岩压顶'
  blocks.computeBoundingSphere()
  group.add(blocks)
}
