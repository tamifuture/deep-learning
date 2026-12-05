import * as THREE from 'three'
import { groundPatches } from './ground-finishes.ts'

// Thin films follow aggregate lows. The crossroad has an additional runnel at
// its mapped north edge; openings and pools along this line vary over metres.
export const plazaHydrology = `
  uniform sampler2D plazaPatches;
  vec2 plazaMoisture(vec2 world) {
    vec2 slow = texture2D(plazaPatches, world * .023).rg;
    vec2 micro = texture2D(plazaPatches, world * vec2(.081,.122) + slow*.048).rg;
    float relief = .65*slow.r + .21*micro.r + .14*micro.g;
    float apron = smoothstep(.32,.59,relief);
    // Near the south apron only the deepest hollows join into puddles.
    // Fine gravel ridges split these into smaller partly connected islands.
    float ridges = texture2D(plazaPatches,world*vec2(.18,.245)).g;
    vec2 course=world/vec2(.92,.46);
    course.x+=.5*mod(floor(course.y),2.);
    vec2 f=fract(course);
    float crown=smoothstep(.0,.10,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));
    // The slightly proud centre of each slab emerges through a thin film.
    // A reflection spans a joint only in a genuine, deeper depression.
    float pools = smoothstep(.609,.724,relief+.19*(ridges-.5)-.053*crown);
    // Grade falls towards the known kerb inlets. The kerb edge fixes the
    // high-water mark; the shallower asphalt side breaks on aggregate peaks.
    float outlet=min(min(abs(world.x+38.4),abs(world.x+20.7)),
                 min(abs(world.x-14.8),min(abs(world.x-28.7),abs(world.x-42.6))));
    float head=smoothstep(.54,5.,outlet);
    float span=(.18+.69*head)*(.65+.8*micro.r);
    float curb=smoothstep(47.87,48.02,world.y)*(1.-smoothstep(48.04,48.04+span,world.y))*
               smoothstep(.20,.47,slow.g*.40+micro.r*.60)*smoothstep(.46,.9,outlet);
    float besidePool=(1.-smoothstep(.12,1.27,abs(abs(world.x)-5.68)))*
                     smoothstep(67.3,69.,world.y)*(1.-smoothstep(118.5,121.,world.y));
    pools=max(pools,besidePool*smoothstep(.45,.68,relief));
    return vec2(max(apron,curb),max(pools,curb));
  }
`

/** Only the original south forecourt and axial walks use this stone finish. */
export function rainCutStone(weather:{value:number}) {
  const load=(url:string)=>typeof document==='undefined'?new THREE.Texture():new THREE.TextureLoader().load(url)
  const photo=load(new URL('./surfaces/court-granite.jpg',import.meta.url).href)
  const relief=load(new URL('./surfaces/court-granite-relief.webp',import.meta.url).href)
  for(const tex of [photo,relief]){
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping
    tex.anisotropy=8
  }
  photo.colorSpace=THREE.SRGBColorSpace
  const material=new THREE.MeshStandardMaterial({map:photo,roughness:.79})
  material.name='南广场火烧面铺石 · 板内矿粒与湿缝'
  material.onBeforeCompile=shader=>{
    shader.uniforms.plazaPatches={value:groundPatches()}
    shader.uniforms.paverScan={value:relief}
    shader.uniforms.plazaRain=weather
    shader.fragmentShader=plazaHydrology+'\nuniform sampler2D paverScan; uniform float plazaRain;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 ground=vMapUv*vec2(1.,-1.);
        // A 2.3 metre source image contains 25 separate dressed stone faces.
        // Lay half-bond courses, assigning a photographed face to each block.
        vec2 course=ground/vec2(.92,.46);
        course.x+=.5*mod(floor(course.y),2.);
        vec2 block=floor(course), edge=min(fract(course),1.-fract(course))*vec2(.92,.46);
        vec2 variation=fract(sin(vec2(dot(block,vec2(18.75,61.4)),dot(block,vec2(45.3,11.8))))*4197.91);
        vec2 scanUV=(.022+.956*fract(course)+floor(variation*5.))*.2;
        vec2 gradX=dFdx(ground)*vec2(1./4.6,1./2.3),gradY=dFdy(ground)*vec2(1./4.6,1./2.3);
        diffuseColor.rgb*=textureGrad(map,scanUV,gradX,gradY).rgb;
        vec3 scan=textureGrad(paverScan,scanUV,gradX,gradY).rgb;
        float gap=smoothstep(.003,.009+min(.018,fwidth(ground.y)),min(edge.x,edge.y));
        float taper=1.-smoothstep(.3,2.5,max(fwidth(ground.x),fwidth(ground.y)));
        vec2 film=plazaRain*plazaMoisture(ground);
        float joint=min(edge.x,edge.y);
        float porousEdge=1.-smoothstep(.004,.022+.034*variation.y,joint);
        float mineral=dot(textureGrad(map,scanUV,gradX,gradY).rgb,vec3(.21,.72,.07));
        float depression=1.-smoothstep(.045,.225,mineral);
        float paverFilm=clamp(film.x*(.27+.26*depression)+film.y*.52+
          plazaRain*porousEdge*(.23+.15*variation.y),0.,1.);
        vec3 cutTint=mix(vec3(.91,.94,.97),vec3(1.13,1.07,.99),variation.x);
        diffuseColor.rgb*=cutTint*mix(1.,.54,paverFilm)*(1.-(1.-gap)*.39*taper);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(.49+.44*scan.b,.14+.29*scan.b,paverFilm);
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 bevelSign=sign(fract(course)-.5);
        vec2 bevel=bevelSign*(1.-smoothstep(vec2(.002),vec2(.011),edge));
        vec2 slope=((scan.rg*2.-1.)*(1.63-.96*paverFilm)+bevel*.31)*taper;
        normal=normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y));
      `)
  }
  material.customProgramCacheKey=()=> 'south-court-beveled-pavers-v2'
  return material
}
