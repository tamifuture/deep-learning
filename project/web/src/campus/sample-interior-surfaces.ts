import * as THREE from 'three'

const files = {
  oak: new URL('./surfaces/classroom-oak.webp', import.meta.url).href,
  oakNormal: new URL('./surfaces/study-oak-normal.webp', import.meta.url).href,
  stone: new URL('./surfaces/classroom-terrazzo.webp', import.meta.url).href,
  stoneNormal: new URL('./surfaces/study-terrazzo-normal.webp', import.meta.url).href,
  plaster: new URL('./surfaces/study-plaster.webp', import.meta.url).href,
  plasterNormal: new URL('./surfaces/study-plaster-normal.webp', import.meta.url).href,
  beads: new URL('./surfaces/glass-rain-normal.png', import.meta.url).href,
  visibility: new URL('./surfaces/study-floor-visibility.png', import.meta.url).href,
}
type Scan = keyof typeof files
const scans = new Map<Scan, THREE.Texture>()

function scan(name: Scan) {
  const cached = scans.get(name)
  if (cached) return cached
  const map = typeof document === 'undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(files[name])
  map.name = name
  map.wrapS = map.wrapT = name==='visibility' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
  map.anisotropy = 8
  map.colorSpace = ['oak','stone','plaster'].includes(name) ? THREE.SRGBColorSpace : THREE.NoColorSpace
  scans.set(name, map)
  return map
}

type Surface = 'wood' | 'floor' | 'paint' | 'ceiling' | 'metal' | 'textile' | 'glass'

// Project in metres so a long wall or the waxed end of a school desk has the
// same texel density regardless of the box UVs, instance scale or transform.
function metric(material: THREE.MeshStandardMaterial, surface: Surface, period: number, roughness: string, colour = '') {
  const board = surface === 'wood' || surface === 'textile' || surface === 'metal'
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 finishUV; varying vec3 finishWorld;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', `
        mat4 finishModel = modelMatrix;
        #ifdef USE_INSTANCING
          finishModel = modelMatrix * instanceMatrix;
        #endif
        finishWorld = (finishModel * vec4(transformed, 1.)).xyz;
        vec3 materialPoint = ${board ? 'transformed * vec3(length(finishModel[0].xyz), length(finishModel[1].xyz), length(finishModel[2].xyz))' : 'finishWorld'};
        vec3 axis = abs(${board ? 'normalize(objectNormal)' : 'inverseTransformDirection(normalize(transformedNormal), viewMatrix)'});
        finishUV = (axis.y > .66 ? materialPoint.xz : axis.z > .66 ? materialPoint.xy : materialPoint.zy) / ${period.toFixed(4)};
        ${board ? 'finishUV += fract(finishModel[3].xz * vec2(.337, .193));' : ''}
        #ifdef USE_MAP
          vMapUv = finishUV;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = finishUV;
        #endif
        #include <project_vertex>
      `)
    shader.fragmentShader = 'varying vec2 finishUV; varying vec3 finishWorld;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + colour)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + roughness)
  }
  material.customProgramCacheKey = () => [surface, period, roughness, colour].join('|')
  return material
}

function oak(color: number) {
  const material = new THREE.MeshStandardMaterial({color, map:scan('oak'), normalMap:scan('oakNormal'),
    normalScale:new THREE.Vector2(.86,.86), roughness:.45})
  return metric(material, 'wood', 1, 'roughnessFactor = .28 + .34 * sampledDiffuseColor.a;')
}

function textile(color: number, doubleSided = false) {
  const material = new THREE.MeshStandardMaterial({color, roughness:.94, side:doubleSided ? THREE.DoubleSide : THREE.FrontSide})
  return metric(material, 'textile', 1, '', `
    vec2 thread = finishUV * vec2(2450., 3050.);
    vec2 contrast = 1. - smoothstep(vec2(.55), vec2(3.0), fwidth(thread));
    vec2 wale = cos(thread + vec2(.17 * sin(thread.y*.51), .21 * sin(thread.x*.49))) * contrast;
    diffuseColor.rgb *= .99 + .055 * (wale.x + wale.y) + .027 * sin(finishUV.x * 57.4 + .9*sin(finishUV.y*24.));
  `)
}

function metal(color: number, metalness: number, roughness: number) {
  const material = new THREE.MeshStandardMaterial({color, metalness, roughness})
  return metric(material, 'metal', 1, `
    float lines = finishUV.y * 1850.;
    float hairline = sin(lines + .37*sin(finishUV.x*19.)) * (1.-smoothstep(.6,3.,fwidth(lines)));
    roughnessFactor = clamp(roughnessFactor+.048*hairline,.20,.77);
  `)
}

function paintedWall(color: number, base: number, relief: number) {
  const material = new THREE.MeshStandardMaterial({color, map:scan('plaster'), normalMap:scan('plasterNormal'),
    normalScale:new THREE.Vector2(relief,relief), roughness:base})
  return metric(material,'paint',1, 'roughnessFactor = clamp(roughnessFactor + (sampledDiffuseColor.a-.85)*.29,.25,1.);',
    `float foot = 1.-smoothstep(.08,.52,finishWorld.y);
     diffuseColor.rgb *= 1. - foot*.09*(.65 + .35*sin(finishWorld.z*2.7+finishWorld.x));`)
}

function stoneFloor() {
  const material = new THREE.MeshStandardMaterial({map:scan('stone'), normalMap:scan('stoneNormal'),
    normalScale:new THREE.Vector2(1.32,1.32), roughness:.42, envMapIntensity:.93})
  metric(material,'floor',2,`
      roughnessFactor = mix(.30+.35*sampledDiffuseColor.a,.74,tileJoint);
    `,`
      vec2 grid = finishWorld.xz / .75;
      vec2 unit = fract(grid);
      vec2 edges = min(unit,1.-unit);
      vec2 aa = max(fwidth(grid), vec2(.0008));
      vec2 seam = 1.-smoothstep(vec2(.001), vec2(.001)+aa,edges);
      vec2 coverage = min(vec2(1.), .003/aa);
      float tileJoint = max(seam.x*coverage.x, seam.y*coverage.y);
      float batch = fract(sin(dot(floor(grid),vec2(11.19,73.27)))*951.31);
      diffuseColor.rgb *= (.96 + .058 * batch) * (1.-.32*tileJoint);
    `)
  const projectStone=material.onBeforeCompile
  material.onBeforeCompile=(shader,renderer)=>{
    projectStone.call(material,shader,renderer)
    shader.uniforms.studyVisibility={value:scan('visibility')}
    shader.fragmentShader='uniform sampler2D studyVisibility;\n'+shader.fragmentShader
      .replace('#include <lights_fragment_begin>',`
        vec2 fieldUV = (finishWorld.xz-vec2(-8.,-9.))/vec2(16.3,18.4);
        vec3 roomTransmission = texture2D(studyVisibility,clamp(fieldUV,0.,1.)).rgb;
      `+THREE.ShaderChunk.lights_fragment_begin
      .replace('rectAreaLight = rectAreaLights[ i ];',
        'rectAreaLight = rectAreaLights[ i ]; rectAreaLight.color *= .10 + .90*roomTransmission.g;')
      .replace('getSpotLightInfo( spotLight, geometryPosition, directLight );',`
        getSpotLightInfo( spotLight, geometryPosition, directLight );
        {
          float sourceY = (transpose(mat3(viewMatrix))*spotLight.position).y + cameraPosition.y;
          directLight.color *= .055+.945*mix(roomTransmission.g,roomTransmission.r,step(3.1,sourceY));
        }
      `))
      .replace('#include <aomap_fragment>',`#include <aomap_fragment>
        float visibleHemisphere=.22+.78*(.54*roomTransmission.r+.46*roomTransmission.g);
        reflectedLight.indirectDiffuse *= visibleHemisphere*roomTransmission.b;
        reflectedLight.indirectSpecular *= (.37+.63*visibleHemisphere)*roomTransmission.b;
      `)
  }
  return material
}

function acousticCeiling() {
  const n=256, pixels=new Uint8Array(n*n*4)
  let seed=61051
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(let i=0;i<pixels.length;i+=4) {
    const v=Math.round(229+random()*8)
    pixels.set([v,v,v-2,255],i)
  }
  for(let i=0;i<1300;i++) {
    const x=Math.floor(random()*n), y=Math.floor(random()*n), length=1+Math.floor(random()**2*4)
    const v=Math.floor(161+53*random())
    for(let k=0;k<length;k++) pixels.set([v,v,v-2,255],4*((x+k)%n+n*((y+Math.floor(k*.65))%n)))
  }
  const fiber=new THREE.DataTexture(pixels,n,n)
  fiber.colorSpace=THREE.SRGBColorSpace
  fiber.wrapS=fiber.wrapT=THREE.RepeatWrapping
  fiber.generateMipmaps=true
  fiber.minFilter=THREE.LinearMipmapLinearFilter
  fiber.magFilter=THREE.LinearFilter
  fiber.anisotropy=6
  fiber.needsUpdate=true
  const material = new THREE.MeshStandardMaterial({color:0xe1e0d6, map:fiber, roughness:.95})
  return metric(material,'ceiling',.60,'',`
    vec2 tile = finishWorld.xz / vec2(.60,1.20);
    vec2 aa = max(fwidth(tile), vec2(.0005));
    vec2 edge = min(fract(tile),1.-fract(tile));
    vec2 rail = (1.-smoothstep(vec2(.003),vec2(.003)+aa,edge))*min(vec2(1.),vec2(.009,.006)/aa);
    float joint = max(rail.x,rail.y);
    diffuseColor.rgb *= (1.-.31*joint);
  `)
}

export function makeSampleFurnitureFinishes() {
  return {
    oak:oak(0xfff2da), plywood:oak(0xe5d5b2), edge:oak(0xb58f6d),
    frame:metal(0x48534f,.34,.49), alloy:metal(0xafb4ae,.78,.35),
    canvas:textile(0xc7bda4), coat:textile(0x485968,true), fabric:textile(0x677576),
    drape:textile(0x908e77,true), bag:textile(0x99765a), enamel:metal(0xcbd0c6,.18,.43),
    light:new THREE.MeshStandardMaterial({color:0xfff7e5,emissive:0xfff1d6,emissiveIntensity:2.25}),
  }
}

export function createSampleInteriorFinishes() {
  const glass = new THREE.MeshStandardMaterial({color:0xc9d7d9, metalness:.17, roughness:.22, envMapIntensity:.82,
    transparent:true, opacity:.13, depthWrite:false, side:THREE.DoubleSide})
  // The rain map stores the lateral slope and drop thickness. Reconstruct the
  // normal instead of treating the thickness channel as the Z component.
  const glassMaterial = metric(glass,'glass',.82,'')
  const projectGlass = glassMaterial.onBeforeCompile
  glassMaterial.onBeforeCompile = (shader,renderer) => {
    projectGlass.call(glassMaterial,shader,renderer)
    shader.uniforms.beadMap = {value:scan('beads')}
    shader.fragmentShader = 'uniform sampler2D beadMap;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 bead = texture2D(beadMap,finishUV).rgb;
        vec3 slope = mat3(viewMatrix) * vec3(0.,bead.g-.5,bead.r-.5);
        normal = normalize(normal + slope*.60);
        float edgeFresnel = pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        diffuseColor.a = .065 + .22*bead.b + .16*edgeFresnel;
      `)
  }
  glassMaterial.forceSinglePass = true
  return {floor:stoneFloor(), plaster:paintedWall(0xf7eee0,.86,.21),
    dado:paintedWall(0xa0b1a1,.54,.12), ceiling:acousticCeiling(),
    metal:metal(0x88938f,.75,.36), glass:glassMaterial, wood:oak(0xffefce)}
}
