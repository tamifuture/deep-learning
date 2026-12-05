import * as THREE from 'three'
import { exteriorTexture } from './exterior-finishes.ts'

// One small, seamless linear data map for metre-scale variations. The two
// channels describe broad changes and smaller divots; colour comes from the
// surface material. Bake once so the eye-height shaders need only texture reads.
let patchMap:THREE.DataTexture | undefined
export function groundPatches() {
  if (patchMap) return patchMap
  const size=128, data=new Uint8Array(size*size*4)
  function value(x:number,y:number,period:number,seed:number) {
    const ix=Math.floor(x),iy=Math.floor(y)
    const sx=x-ix,sy=y-iy
    const u=sx*sx*(3-2*sx),v=sy*sy*(3-2*sy)
    function corner(dx:number,dy:number) {
      let n=Math.imul((ix+dx)%period+seed,374761393)+Math.imul((iy+dy)%period,668265263)
      n=Math.imul(n^(n>>>13),1274126177)
      return ((n^(n>>>16))>>>0)/4294967295
    }
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(corner(0,0),corner(1,0),u),
      THREE.MathUtils.lerp(corner(0,1),corner(1,1),u),v)
  }
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const offset=4*(y*size+x),u=(x+.5)/size,v=(y+.5)/size
    data[offset]=Math.round(255*(.69*value(u*4,v*4,4,13)+.31*value(u*9,v*9,9,71)))
    data[offset+1]=Math.round(255*(.65*value(u*13,v*13,13,23)+.35*value(u*31,v*31,31,51)))
    data[offset+2]=0
    data[offset+3]=255
  }
  patchMap=new THREE.DataTexture(data,size,size)
  patchMap.wrapS=patchMap.wrapT=THREE.RepeatWrapping
  patchMap.generateMipmaps=true
  patchMap.minFilter=THREE.LinearMipmapLinearFilter
  patchMap.magFilter=THREE.LinearFilter
  patchMap.needsUpdate=true
  return patchMap
}

export function campusTurfMaterial() {
  const material=new THREE.MeshStandardMaterial({map:exteriorTexture('turf'),roughness:.96})
  material.name='校园草地 · 短草与表土'
  material.onBeforeCompile=shader=>{
    shader.uniforms.groundPatch={value:groundPatches()}
    shader.fragmentShader='uniform sampler2D groundPatch;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      // World-metre planar UVs. Near the viewer the blade grain is about a
      // centimetre; the 2–9 m growth patches continue across road-side beds.
      vec2 turfUV=vMapUv;
      vec2 cover=texture2D(groundPatch,mat2(.91,-.41,.41,.91)*turfUV*.14).rg;
      float density=smoothstep(.23,.76,cover.r*.75+cover.g*.25);
      vec3 grass=texture2D(map,turfUV*2.8+cover*.80).rgb;
      vec3 soilTint=vec3(1.22,1.02,.84), bladeTint=vec3(.86,1.13,.87);
      diffuseColor.rgb*=grass*mix(soilTint,bladeTint,density)*(.68+.54*density+.32*cover.g);
    `)
  }
  material.customProgramCacheKey=()=> 'grass-growth-patches-v1'
  return material
}

// A drained lane has raised aggregate and thinner, smoother films between
// grains. The smooth polygonal gutter and its reflected trees are separate.
export function asphaltFinish(material:THREE.MeshStandardMaterial,wetness:{value:number}) {
  const profileUrl=new URL('./surfaces/road-aggregate-profile.webp',import.meta.url).href
  const normalUrl=new URL('./surfaces/road-aggregate-normal.webp',import.meta.url).href
  function surveyMap(url:string) {
    const map=typeof document==='undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(url)
    map.wrapS=map.wrapT=THREE.RepeatWrapping
    map.anisotropy=8
    return map
  }
  const profile=surveyMap(profileUrl),normals=surveyMap(normalUrl)
  material.onBeforeCompile=shader=>{
    shader.uniforms.roadWetness=wetness
    shader.uniforms.groundPatch={value:groundPatches()}
    shader.uniforms.asphaltAggregate={value:profile}
    shader.uniforms.aggregateNormals={value:normals}
    shader.fragmentShader='uniform float roadWetness; uniform sampler2D groundPatch, asphaltAggregate, aggregateNormals;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 lanePatch=texture2D(groundPatch,mat2(.98,-.20,.20,.98)*vMapUv*vec2(.27,.13)).rg;
        float hollows=lanePatch.r*.54+lanePatch.g*.46;
        float roadFilm=roadWetness*smoothstep(.30,.71,hollows);
        vec2 crossPos=vMapUv*vec2(3.,-3.);
        float crossroad=(1.-smoothstep(84.,100.,abs(crossPos.x)))*
          smoothstep(47.72,47.92,crossPos.y)*(1.-smoothstep(56.82,57.05,crossPos.y));
        float chips=texture2D(groundPatch,crossPos*vec2(.24,.32)).g;
        float roughTrack=smoothstep(.4,.77,.59*lanePatch.g+.41*chips);
        roadFilm=mix(roadFilm,roadFilm*(.36+.64*roughTrack),crossroad);
        vec3 aggregate=vec3(.50,.40,.93);
        vec2 roadSlope=vec2(0.);
        if(crossroad>.001) {
          // 4.04 m scan, rotated relative to the road. Longer-scale hollows
          // retain liquid, while aggregate peaks still catch the lamp.
          vec2 survey=mat2(.96,.28,-.28,.96)*vec2(crossPos.x,-crossPos.y)/4.04;
          vec3 eyeWorld=normalize(cameraPosition-vec3(crossPos.x,.036,crossPos.y));
          vec2 toEye=mat2(.96,.28,-.28,.96)*vec2(eyeWorld.x,-eyeWorld.z);
          float heightSample=texture2D(asphaltAggregate,survey).g;
          // A 7 mm peak-to-valley relief shifts the aggregate under a grazing eye.
          // Fade the parallax to the registered mip footprint in the distance.
          float resolved=1.-smoothstep(.001,.010,max(fwidth(survey.x),fwidth(survey.y)));
          vec2 reliefUv=survey+(heightSample-.40)*(.014/4.04)*toEye/max(.22,eyeWorld.y)*resolved;
          aggregate=texture2D(asphaltAggregate,reliefUv).rgb;
          roadSlope=texture2D(aggregateNormals,reliefUv).rg*2.-1.;
          float above=smoothstep(.28,.53,aggregate.g);
          float outlet=min(min(abs(crossPos.x+38.4),abs(crossPos.x+20.7)),
              min(abs(crossPos.x-14.8),min(abs(crossPos.x-28.7),abs(crossPos.x-42.6))));
          if(outlet<.357 && abs(crossPos.y-47.99)<.162)discard;
          float lip=1.-smoothstep(.04,.74,abs(crossPos.y-48.04));
          float tread=min(abs(crossPos.y-50.0),abs(crossPos.y-52.0));
          float wheel=1.-smoothstep(.12,.53,tread);
          float runnel=lip*(.44+.46*smoothstep(.2,3.8,outlet));
          float level=.21+.27*hollows+.17*runnel+.095*wheel;
          float poreWater=smoothstep(-.095,.09,level-aggregate.g);
          roadFilm=roadWetness*clamp(.10+.73*poreWater+.15*runnel+.10*wheel,0.,1.);
          float chipValue=pow(clamp(aggregate.r/.50,.38,1.80),2.38);
          diffuseColor.rgb*=mix(1.,chipValue,crossroad*(.95-.22*roadFilm));
          diffuseColor.rgb*=1.-crossroad*(.15*roadFilm+.13*poreWater*(1.-above));
        }
        diffuseColor.rgb*=1.+crossroad*(.20*chips-.12)*(1.-.35*roadFilm);
        diffuseColor.rgb*=(.93+.16*lanePatch.g)*(1.-.24*roadFilm);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,mix(.72,.24,roadFilm),roadWetness);
        roughnessFactor=mix(roughnessFactor,clamp(.88+2.2*(aggregate.b-.93)-.73*roadFilm,.20,.98),crossroad*roadWetness);
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        if(crossroad>.001) {
          // Sloping aggregate breaks the lamp lobe into small islands.
          // Mipmap the grain at grazing angles so it does not sparkle on a walk.
          vec2 slope=mat2(.96,-.28,.28,.96)*roadSlope*(1.36-.94*roadFilm);
          float nearGrain=1.-smoothstep(.05,.32,max(fwidth(vMapUv.x),fwidth(vMapUv.y)));
          normal=normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,-slope.y)*crossroad*nearGrain);
        }
      `)
  }
  material.customProgramCacheKey=()=> 'local-asphalt-scan-pore-water-v3'
}

/** Short verge grass visible across the C144–147 pavement and C153 gutter.
 * Blade height and the distribution within the existing lawns are estimates. */
export function addSouthVergeGrass(group:THREE.Group) {
  const positions:number[]=[],colours:number[]=[],normals:number[]=[]
  for(let i=0;i<7;i++) {
    const angle=i*2.4,dx=Math.cos(angle),dz=Math.sin(angle)
    const x=dx*.023,z=dz*.023,w=.005+(i%3)*.0015
    const height=.063+(i%4)*.017,lean=.023+(i%3)*.015
    positions.push(x-dz*w,0,z+dx*w,x+dz*w,0,z-dx*w,x+dx*lean,height,z+dz*lean)
    colours.push(.56,.58,.39,.59,.64,.47,1.15,1.11,.83)
    for(let j=0;j<3;j++) normals.push(dx*.32,.94,dz*.32)
  }
  const blade=new THREE.BufferGeometry()
  blade.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  blade.setAttribute('color',new THREE.Float32BufferAttribute(colours,3))
  blade.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3))
  const material=new THREE.MeshStandardMaterial({color:0x687c4e,vertexColors:true,roughness:1,side:THREE.DoubleSide})
  // The tiny blades transmit diffuse light. Use their upward-biased normals
  // on both faces to avoid a black reverse side amongst the short turf.
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal*=faceDirection;')
  }
  let seed=32502
  function rand() {seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296}
  const transform=new THREE.Object3D(),cells=new Map<string,{centre:THREE.Vector3;matrices:THREE.Matrix4[]}>()
  for(const [x0,x1,z0,z1] of [[24.4,44.4,472.5,590.5],[283,342,610,618]]) {
    for(let x=x0;x<x1;x+=.89) for(let z=z0;z<z1;z+=.89) {
      const px=x+rand()*.54,pz=z+rand()*.54
      const density=.43+.19*Math.sin(.47*px+.22*pz)+.16*Math.sin(.13*px-.78*pz)
      if(rand()>density) continue
      const cx=Math.floor(px/24)*24+12,cz=Math.floor(pz/24)*24+12,key=cx+','+cz
      let cell=cells.get(key)
      if(!cell){cell={centre:new THREE.Vector3(cx,0,cz),matrices:[]};cells.set(key,cell)}
      for(let j=0;j<3;j++) {
        transform.position.set(px+.23*(rand()-.5)-cx,-.049,pz+.23*(rand()-.5)-cz)
        transform.rotation.set(0,rand()*Math.PI*2,0)
        const scale=.69+rand()*.86
        transform.scale.set(scale,scale*(.66+.42*rand()),scale)
        transform.updateMatrix();cell.matrices.push(transform.matrix.clone())
      }
    }
  }
  for(const {centre,matrices} of cells.values()) {
    const mesh=new THREE.InstancedMesh(blade,material,matrices.length)
    matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
    mesh.receiveShadow=true;mesh.computeBoundingSphere()
    const lod=new THREE.LOD()
    lod.name='C144–153 草带近处短草';lod.position.copy(centre)
    lod.addLevel(mesh,0);lod.addLevel(new THREE.Group(),40,.10);group.add(lod)
  }
}
