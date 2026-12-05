import * as THREE from 'three'
import { occupiedGlazing,closedGlazing } from './facade-glass.ts'
import { westWindowReflection } from './west-window-reflection.ts'
import { WIND_PASSAGE } from './building.ts'
import { passageDaylight, passageDusk, portalLight, shelterLighting } from './passage-light.ts'

const paths = {
  granite: new URL('./surfaces/flamed-granite.jpg', import.meta.url).href,
  asphalt: new URL('./surfaces/asphalt.jpg', import.meta.url).href,
  turf: new URL('./surfaces/turf.jpg', import.meta.url).href,
  foliage: new URL('./surfaces/deciduous-spray.png', import.meta.url).href,
  sky: new URL('./surfaces/rain-break.jpg', import.meta.url).href,
  firedClay: new URL('./surfaces/facade-fired-clay.webp', import.meta.url).href,
  clayRelief: new URL('./surfaces/facade-clay-relief.webp', import.meta.url).href,
  clayBed: new URL('./surfaces/facade-clay-bed.webp', import.meta.url).href,
  paneWater: new URL('./surfaces/glass-rain-normal.png', import.meta.url).href,
  gymStreet: new URL('./surfaces/gym-west-street.webp', import.meta.url).href,
  entryStone: new URL('./surfaces/entry-granite.webp', import.meta.url).href,
  stoneFaces: new URL('./surfaces/portico-stone-colour.webp', import.meta.url).href,
  stoneFinish: new URL('./surfaces/portico-stone-finish.webp', import.meta.url).href,
  plaster: new URL('./surfaces/soffit-plaster.webp', import.meta.url).href,
  clippedHedge: new URL('./surfaces/clipped-hedge.webp', import.meta.url).href,
}
const textures = new Map<keyof typeof paths, THREE.Texture>()

export function exteriorTexture(kind: keyof typeof paths) {
  const saved = textures.get(kind)
  if (saved) return saved
  // CPU collision tests instantiate the same scene without a DOM or WebGL.
  const t = typeof document === 'undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(paths[kind])
  t.colorSpace = kind==='entryStone' || kind==='plaster' || kind==='stoneFinish' || kind==='clayRelief' || kind==='clayBed' || kind==='paneWater' ? THREE.NoColorSpace : THREE.SRGBColorSpace
  const plate=kind==='gymStreet'
  t.wrapS = plate ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
  t.wrapT = kind === 'sky' || kind === 'foliage' || plate ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
  t.anisotropy = 4
  if (kind === 'granite') t.repeat.setScalar(1/4.8)
  if (kind === 'turf') t.repeat.setScalar(1/3.8)
  if (kind === 'asphalt') t.repeat.setScalar(1/3)
  if (kind === 'clippedHedge') t.repeat.set(9,3)
  textures.set(kind,t)
  return t
}

const projection = `
  varying vec3 finishWorld;
  varying vec3 finishNormal;
  varying vec3 finishCentre;
  varying vec2 finishUV;
`
const projectsFromInstance = `
  vec4 samplePosition = vec4(transformed,1.);
  vec3 faceNormal = objectNormal;
  vec4 centre = vec4(0.,0.,0.,1.);
  #ifdef USE_INSTANCING
  samplePosition = instanceMatrix * samplePosition;
  mat3 axes=mat3(instanceMatrix);
  faceNormal = axes*(faceNormal/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2])));
  centre = instanceMatrix * centre;
  #endif
  finishWorld = (modelMatrix * samplePosition).xyz;
  finishNormal = normalize(mat3(modelMatrix) * faceNormal);
  finishCentre = (modelMatrix * centre).xyz;
  finishUV = uv;`

const stone = `
  vec3 n = abs(normalize(finishNormal));
  vec3 p = finishWorld;
  vec2 plane = n.y > .72 ? p.xz : vec2(n.z > n.x ? p.x : p.z,p.y);
  vec2 module = `
const mineralFinish = `
    vec2 cell = plane/module;
    float seam = panelJoint(cell);
    float grain = texture2D(graniteSample,plane*.56).r;
    float tile = cellHash(floor(cell));
    float age = .82 + .40*grain + .088*tile;
    diffuseColor.rgb *= mix(1.,age * (1.-.095*seam), duskFinish);
`
/** Surface finish is tied to metres, not the stretched UV of each individual box. */
export function applyExteriorFinishes(building:THREE.Group, bounds:THREE.Vector4, site:THREE.Group) {
  const dusk = {value:0}
  const occupied=building.getObjectByName('box-clearGlass')
  const westView=occupied instanceof THREE.Mesh ? westWindowReflection(site,occupied) : undefined
  const shellMats = new Set<THREE.MeshStandardMaterial>()
  building.traverse(part=>{
    if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshStandardMaterial) shellMats.add(part.material)
  })
  for (const mat of shellMats) {
    const key=mat.name
    let treatment=''
    const columnStone=key==='shaftStone'||key==='plinth'
    const ashlar=columnStone||key==='step'||key==='trim'
    if (key==='wall') {
      treatment=stone+`vec2(1.9);
        // Metre-scaled fired clay sample. Running bond continues across adjacent boxes.
        // Slender projecting fins retain a separate mineral cap.
        vec2 uv=plane/module;
        bool annex=abs(p.z-31.6)<.06 && n.z>.96 && abs(p.x)>40.4 && abs(p.x)<83.;
        float dx=abs(mod(p.x+83.,3.55)-1.775);
        float head=p.y<4.6?4.20:p.y<8.76?8.36:12.52;
        bool header=annex && p.y>head && p.y<head+.214 && dx<1.255;
        if(header) uv=vec2(.027+p.y-head,p.x)/module;
        vec3 fired=texture2D(clayColour,uv).rgb;
        clayData=texture2D(clayShape,uv).rgb;
        if(header) clayData.rg=clayData.gr;
        vec3 bed=texture2D(clayBed,uv).rgb;
        clayVisibility=mix(.34,1.,bed.g);
        float nearField=1.-smoothstep(3.,7.,distance(cameraPosition,p));
        if(nearField>0. && bed.b>.025) {
          // The fired body retains its photographed flecks. Mineral grains
          // remain visible in the recessed joint even in diffuse shade.
          float grit=texture2D(graniteSample,plane*5.9).r;
          fired*=1.+(.43*grit-.15)*bed.b*nearField;
        }
        clayData.b=mix(clayData.b,.91,bed.b*.57);
        // Mortar and fired clay have separately developed colour and porosity.
        // Relative variation in faces follows the actual scanned material.
        fired=mix(vec3(.231,.090,.077),fired,.91);
        float tracks=texture2D(graniteSample,vec2(plane.x*.27,p.y*.052)).r;
        float grime=texture2D(graniteSample,vec2(plane.x*.091+p.y*.013,p.y*.043)).r;
        fired*=.92+.28*grime;
        wallWet=(1.-smoothstep(.14,1.22,p.y))*(.31+.51*tracks);
        if(annex) {
          float sill=p.y<1.65?1.64:p.y<5.35?5.34:p.y<9.51?9.50:13.65;
          float below=sill-p.y;
          float drip=exp(-max(0.,below)*2.65)*exp(-13.*abs(dx-1.17));
          float shelter=(1.-smoothstep(.08,.36,below))*(1.-smoothstep(1.09,1.28,dx));
          wallWet+=.59*drip*(.46+1.50*tracks);
          fired*=1.-.20*shelter;
          // The downpipe shoe splashes the plinth and its brackets briefly
          // shelter the facing. Their origins match the physical rain leaders.
          float pipe=min(abs(abs(p.x)-72.35),abs(abs(p.x)-47.50));
          float shoe=exp(-pipe*3.8)*exp(-max(0.,p.y-.11)*4.8);
          float wash=exp(-pipe*11.)*(.48+.9*tracks);
          wallWet+=.43*shoe+.16*wash;
          fired*=1.-.18*shoe;
          fired+=vec3(.019,.016,.011)*bed.b*(.22+.78*tracks)*
                 exp(-abs(p.y-.29-.11*grime)*14.)*exp(-pipe*1.4);
        }
        if(p.y>12.93 && p.z<-.005 && p.z>-.718 && abs(p.x)<59.5) {
          fired*=1.-.46*smoothstep(0.,.33,-p.z);
        }
        fired*=1.-.32*wallWet;
        diffuseColor.rgb=mix(diffuseColor.rgb,fired,duskFinish);
      `
    } else if (key==='pier'||key==='sill') {
      // The large masses have a red cladding skin; actual stone type/joint pitch is unmeasured.
      treatment = stone+'vec2(1.18,.59);'+mineralFinish+`
        diffuseColor.rgb *= mix(vec3(1.),vec3(.99+.05*tile,.79+.08*tile,.76+.09*tile),duskFinish);
      `
    } else if (key==='step'||key==='trim'||key==='lining'||columnStone) {
      const slab = key==='step'?'vec2(1.15,.58)':key==='lining'?'vec2(1.8,.9)':'vec2(.85,.65)'
      treatment = stone+slab+`;
        vec2 cell=plane/module;
        ${key==='step'?'cell.x+=.5*mod(floor(cell.y),2.);':''}
        float seam=${columnStone?'0.':'panelJoint(cell)'};
        // Each column jacket is already made of laid courses with recessed
        // physical joints. Its stone grain varies by course and across faces.
        float tile=cellHash(${columnStone?'floor(vec2(finishCentre.x+finishCentre.z*2.,finishCentre.y*2.))':'floor(cell)'});
        // The scan has no baked lines. Only joints at the model slab spacing
        // and actual tread noses break the mineral surface.
        vec2 coordinate=plane*${key==='lining'?'1.0':'1.112'}+vec2(tile*.81,tile*.49);
        measured=texture2D(mineralScan,coordinate);
        diffuseColor.rgb*=mix(1.,${ashlar?'(.95+.085*tile)':'(.62+.67*measured.r+.12*tile)'}*
          (1.-${key==='lining'?'.11':'.235'}*seam),duskFinish);
      `
      if(ashlar)treatment+=`
        // Eight separate cuts of two natural stones. Keep the scale of the
        // source quarries' 1.50 m / 1.80 m photographic plates, and move the
        // sample at each cladding joint. Mirrored repeats lie inside one cut.
        const float materialRow=${key==='shaftStone'||key==='trim'?'1.':'0.'};
        float piece=floor(min(.9999,tile)*4.);
        vec2 metresPerCut=materialRow>.5?
          (piece<.5?vec2(.571,.322):piece<1.5?vec2(.434,.313):piece<2.5?vec2(.419,.313):vec2(.340,.437)):
          vec2(.518,.518);
        vec2 metric=plane/metresPerCut+vec2(tile*5.63,tile*3.12);
        vec2 mirror=1.-abs(mod(metric,2.)-1.);
        vec2 signUV=1.-2.*step(vec2(1.),mod(metric,2.));
        vec2 uvStone=(vec2(piece,materialRow)+.008+.984*mirror)/vec2(4.,2.);
        vec3 quarry=texture2D(ashlarColour,uvStone).rgb;
        vec3 stoneSurface=texture2D(ashlarData,uvStone).rgb;
        measured.gb=.5+(stoneSurface.rg-.5)*signUV;
        measured.a=stoneSurface.b;
        diffuseColor.rgb*=mix(vec3(1.),clamp(quarry/.263,vec3(.33),vec3(1.81)),duskFinish*
          ${key==='trim'?'.69':key==='step'?'.64':'.88'});
      `
      if(key==='shaftStone')treatment+=`
        // Damp wick at the bottom bed and lime marks alongside the joint.
        float base=finishWorld.z< -26.?3.32:1.27;
        float wick=exp(-max(0.,finishWorld.y-base)*5.2)*(.43+.70*measured.r);
        film+=.40*wick;
        diffuseColor.rgb*=1.-.15*wick*duskFinish;`
      if(key==='step') treatment+=`
        if(n.y>.9) {
          float entryDistance=p.z>0. ? p.z : passageBounds.y-p.z;
          bool south=p.z>0.;
          float run=south?8.4:11.,tread=south?.45:.55;
          float front=run-tread*floor((run-entryDistance)/tread+.0001);
          float setback=front-entryDistance;
          float nose=1.-smoothstep(.012,.029,setback);
          float grooveDistance=min(abs(setback-.047),min(abs(setback-.070),abs(setback-.093)));
          float grooves=1.-smoothstep(.0015,.0045+fwidth(setback)*.4,grooveDistance);
          float outerTread=(entryDistance>.0 && entryDistance<=run+.001 &&
                           entryDistance>=run-tread*(south?6.:7.))?1.:0.;
          diffuseColor.rgb*=mix(1.,1.+outerTread*(.062*nose-.23*grooves),duskFinish);
          // Wind-blown moisture ends near the openings. The sheltered middle
          // remains a dry, broad highlight under the ceiling luminaires.
          float dripLine=south?5.8:3.2;
          float atOpening=smoothstep(dripLine-2.1,dripLine+.65,entryDistance);
          float worn=.5+.5*cos(p.x*1.11+sin(p.x*.49));
          film=atOpening*(.39+.38*measured.r+.14*worn)*duskFinish;
          diffuseColor.rgb*=1.-.13*film;
          if(abs(p.x)<passageBounds.x && p.z<.01 && p.z>passageBounds.y) {
            // Twin bands of darker aggregate frame the original open walking surface.
            float fromSide=passageBounds.x-abs(p.x);
            float inner=smoothstep(.39,.405,fromSide)*(1.-smoothstep(.70,.715,fromSide));
            float joint=(1.-smoothstep(.003,.010+fwidth(p.z),abs(mod(p.z+3.50,8.)-4.)));
            diffuseColor.rgb*=1.-duskFinish*(.40*inner+.19*joint);
          }
        }`
      if(key==='lining') treatment+=`
        if(finishNormal.y<-.9 && abs(p.x)<passageBounds.x && p.z>passageBounds.y && p.z<passageBounds.z) {
          // Contact shade in the returns of the two existing downstand beams.
          float beamDistance=min(abs(p.z-columnLinesZ.x),abs(p.z-columnLinesZ.y))-.56;
          diffuseColor.rgb*=1.-.17*duskFinish*exp(-3.2*abs(beamDistance));
        }`
      if(key==='plinth') treatment+=`
        // Dark honed stone at shoe height. The upper chamfer and shallow
        // bedding joint carry grazing light independently of the jacket.
        float mineral=.76+.50*measured.r;
        diffuseColor.rgb*=mix(1.,mineral,duskFinish);
        `
      if (key==='trim') treatment+=`
        if(n.y<.65 && abs(p.x)<24. && p.z<6. && p.z>-30.) {
          float skirt = 1.-smoothstep(1.13,1.17,p.y);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.40,.40,.42),duskFinish*skirt);
        }`
    } else if(key==='sash') {
      treatment=`
        vec3 n=normalize(finishNormal),v=normalize(cameraPosition-finishWorld);
        vec3 ray=reflect(-v,n);
        vec2 uv=vec2(atan(ray.z,ray.x)*.15915494+.5,asin(clamp(ray.y,-1.,1.))*.31830989+.5);
        vec3 sky=texture2D(duskPanorama,uv,4.).rgb;
        float coat=.11+.29*pow(1.-abs(dot(n,v)),3.);
        totalEmissiveRadiance+=sky*coat*duskFinish;
        float along=abs(n.z)>abs(n.x)?finishWorld.x:finishWorld.z;
        vec2 brush=vec2(along*21.+finishWorld.y*.28,finishWorld.y*.31);
        float fleck=texture2D(graniteSample,brush).r;
        float proximity=1.-smoothstep(2.,7.,distance(cameraPosition,finishWorld));
        diffuseColor.rgb*=1.+duskFinish*proximity*(fleck-.38)*.20;
      `
    } else if (key==='glazing') treatment=closedGlazing
    else if (key==='clearGlass') treatment=occupiedGlazing
    else continue
    const shadeInside=['trim','step','wall','pier','lining'].includes(key)||columnStone
    const glass=key==='glazing'||key==='clearGlass'
    const scanned=key==='trim'||key==='step'||key==='lining'||columnStone
    mat.onBeforeCompile=shader=>{
      shader.uniforms.duskFinish=dusk
      shader.uniforms.graniteSample={value:exteriorTexture('granite')}
      shader.uniforms.duskPanorama={value:exteriorTexture('sky')}
      if(key==='clearGlass' && westView) {
        shader.uniforms.glassWater={value:exteriorTexture('paneWater')}
        shader.uniforms.courtGeometry=westView.texture
        shader.uniforms.courtMatrix=westView.matrix
        shader.uniforms.courtWeight=westView.weight
      }
      shader.uniforms.passageBounds={value:bounds}
      shader.uniforms.columnLinesX={value:new THREE.Vector4(...WIND_PASSAGE.columnXs)}
      shader.uniforms.columnLinesZ={value:new THREE.Vector2(...WIND_PASSAGE.columnZs)}
      shader.uniforms.columnHalfWidth={value:WIND_PASSAGE.columnWidth/2}
      if(shadeInside) shader.uniforms.passageDaylightMap={value:passageDaylight()}
      if(scanned) shader.uniforms.mineralScan={value:exteriorTexture(key==='lining'?'plaster':'entryStone')}
      if(ashlar) {
        shader.uniforms.ashlarColour={value:exteriorTexture('stoneFaces')}
        shader.uniforms.ashlarData={value:exteriorTexture('stoneFinish')}
      }
      if(key==='wall') {
        shader.uniforms.clayColour={value:exteriorTexture('firedClay')}
        shader.uniforms.clayShape={value:exteriorTexture('clayRelief')}
        shader.uniforms.clayBed={value:exteriorTexture('clayBed')}
      }
      shader.vertexShader=projection+shader.vertexShader.replace('#include <project_vertex>',projectsFromInstance+'\n#include <project_vertex>')
      if(key==='glazing') shader.vertexShader='varying vec3 paneSize;\n'+shader.vertexShader.replace('#include <project_vertex>',
        'paneSize=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));\n#include <project_vertex>')
      shader.fragmentShader=projection+`
        uniform float duskFinish;
        uniform sampler2D graniteSample, duskPanorama;
        ${key==='clearGlass'?'uniform sampler2D courtGeometry,glassWater; uniform mat4 courtMatrix; uniform float courtWeight;':''}
        ${key==='glazing'?'varying vec3 paneSize;':''}
        ${scanned?'uniform sampler2D mineralScan;':''}
        ${ashlar?'uniform sampler2D ashlarColour,ashlarData;':''}
        ${key==='wall'?'uniform sampler2D clayColour,clayShape,clayBed;':''}
        uniform vec4 passageBounds;
        uniform vec4 columnLinesX;
        uniform vec2 columnLinesZ;
        uniform float columnHalfWidth;
        ${shadeInside?'uniform sampler2D passageDaylightMap;'+portalLight:''}
        float cellHash(vec2 p){return fract(sin(dot(p,vec2(21.71,47.53)))*12476.98);}
        float panelJoint(vec2 uv) {
          vec2 fw=max(fwidth(uv),vec2(.001));
          vec2 edge=min(fract(uv),1.-fract(uv));
          vec2 gap=1.-smoothstep(vec2(.002),fw+vec2(.008),edge);
          return max(gap.x*(1.-smoothstep(.04,.27,fw.x)),gap.y*(1.-smoothstep(.04,.27,fw.y)));
        }
        `+shader.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n'+(scanned?'vec4 measured=vec4(.5);float film=0.;':'')+
          (glass?'float paneResidue=0.;':'')+(key==='wall'?'vec3 clayData=vec3(.5);float wallWet=0.,clayVisibility=1.;':'')+'{'+treatment+'}')
      if(glass) shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.10+.48*paneResidue,duskFinish);')
      if(key==='wall') shader.fragmentShader=shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          roughnessFactor=mix(roughnessFactor,(.48+.45*clayData.b)*(1.-.33*wallWet),duskFinish);`)
        .replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          vec3 f=normalize(finishNormal);
          vec3 tangent=abs(f.z)>abs(f.x)||abs(f.y)>.72?vec3(1.,0.,0.):vec3(0.,0.,1.);
          vec3 upwards=abs(f.y)>.72?vec3(0.,0.,1.):vec3(0.,1.,0.);
          vec2 relief=clayData.rg*2.-1.;
          normal=normalize(normal+mat3(viewMatrix)*(tangent*relief.x+upwards*relief.y)*.76*duskFinish);`)
      if(scanned) shader.fragmentShader=shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          roughnessFactor=mix(roughnessFactor,(${key==='plinth'?'.33+.34*measured.a':'.49+.41*measured.a'})*(1.-film*.57),duskFinish);
        `)
        .replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          vec3 face=normalize(finishNormal), an=abs(face);
          vec3 u=an.y>.72||an.z>an.x?vec3(1.,0.,0.):vec3(0.,0.,1.);
          vec3 v=an.y>.72?vec3(0.,0.,1.):vec3(0.,1.,0.);
          vec2 slope=(measured.gb*2.-1.)*duskFinish*(1.-.53*film);
          normal=normalize(normal+mat3(viewMatrix)*(u*slope.x+v*slope.y)*.72);
        `)
      if (shadeInside) shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        ${shelterLighting}
        ${key==='wall'?'reflectedLight.indirectDiffuse*=mix(1.,clayVisibility,duskFinish);':''}
        ${key==='step' ? `
          // The blocked fraction of diffuse skylight rises beside each square
          // footing. Keep direct sun and real lamp shadows intact.
          vec4 dx=abs(vec4(finishWorld.x)-columnLinesX);
          vec2 dz=abs(vec2(finishWorld.z)-columnLinesZ);
          vec2 toPier=vec2(min(min(dx.x,dx.y),min(dx.z,dx.w)),min(dz.x,dz.y));
          float distanceToStone=length(max(toPier-columnHalfWidth,vec2(0.)));
          // The porch columns have their own centres, and the northern feet
          // project toward the steps. Include both flights in the local sky mask.
          bool back=finishWorld.z< -13.;
          float extent=back?20.8:18.6, pitch=2.*extent/(back?11.:9.);
          float cx=clamp(pitch*floor((finishWorld.x+extent)/pitch+.5)-extent,-extent,extent);
          if(back && abs(cx)<3.) cx+=sign(cx)*1.12;
          vec2 plinth=abs(finishWorld.xz-vec2(cx,back?-28.82:5.08))-vec2(back?.56:.41,back?.975:.435);
          distanceToStone=min(distanceToStone,length(max(plinth,0.)));
          float contact=.40*exp(-1.65*distanceToStone)+.43*exp(-13.*distanceToStone);
          reflectedLight.indirectDiffuse*=1.-contact*covered*smoothstep(.75,.95,finishNormal.y);
        ` : ''}
      `)
      if(key==='step') shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        if(finishNormal.y>.9 && abs(finishWorld.x)<passageBounds.x &&
            finishWorld.z<passageBounds.z && finishWorld.z>passageBounds.y) {
          vec3 incident=normalize(finishWorld-cameraPosition);
          vec3 face=inverseTransformDirection(normal,viewMatrix);
          vec3 ray=reflect(incident,face);
          // Directional glints on the polished floor see the actual six strip
          // lights. A rough patch broadens the reflected lens but lowers its peak.
          if(ray.y>.025) {
            vec2 hit=finishWorld.xz+ray.xz*(passageBounds.w-.13-finishWorld.y)/ray.y;
            vec2 nearest=vec2(abs(abs(hit.x)-10.),abs(hit.y-clamp(-4.+9.*floor((hit.y+4.)/9.+.5),-22.,-4.)));
            nearest.y=max(0.,nearest.y-.78);
            float width=.58+1.6*measured.a;
            float shine=exp(-dot(nearest,nearest)/(width*width));
            outgoingLight+=vec3(.29,.20,.11)*shine/(width*width)*duskFinish;
          }
          // Trace the broad reflected lobe to a portal instead of reflecting
          // the sky through the roof. The two rows of piers block the ray.
          if(abs(ray.z)>.12) {
            float endZ=ray.z>0.?passageBounds.z:passageBounds.y;
            vec3 exitPoint=finishWorld+ray*((endZ-finishWorld.z)/ray.z);
            float skyView=smoothstep(.60,2.0,exitPoint.y)*(1.-smoothstep(passageBounds.w-1.2,passageBounds.w+.5,exitPoint.y))*
                          (1.-smoothstep(passageBounds.x-1.2,passageBounds.x+.5,abs(exitPoint.x)));
            for(int row=0;row<2;row++){
              float t=(columnLinesZ[row]-finishWorld.z)/ray.z;
              if(t>0. && t<(endZ-finishWorld.z)/ray.z) {
                vec4 dx=abs(vec4(finishWorld.x+t*ray.x)-columnLinesX);
                skyView*=smoothstep(.40,1.05,min(min(dx.x,dx.y),min(dx.z,dx.w)));
              }
            }
            float gloss=pow(1.-abs(dot(-incident,face)),3.);
            outgoingLight+=vec3(.12,.145,.17)*skyView*(.12+.75*gloss)*(.78-.53*measured.a)*duskFinish;
          }
        }
        #include <opaque_fragment>`)
    }
    mat.customProgramCacheKey=()=> 'campus-finish-'+key
  }
  return (walking:boolean)=>{dusk.value=passageDusk.value=Number(walking);westView?.setEnabled(walking)}
}

export function passageLuminaires(soffit:number) {
  const group=new THREE.Group()
  group.name='风洞防潮灯 · 示意'
  const body=new THREE.InstancedMesh(new THREE.BoxGeometry(.40,.075,1.72),
    new THREE.MeshStandardMaterial({color:0x69665d,roughness:.52}),6)
  const lens=new THREE.MeshStandardMaterial({color:0xe8e0cf,roughness:.48,
    emissive:0xffd59a,emissiveIntensity:.88})
  const diffuser=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,12).rotateX(Math.PI/2),lens,6)
  const retainers=new THREE.InstancedMesh(new THREE.BoxGeometry(.32,.045,.032),body.material,12)
  const matrix=new THREE.Matrix4()
  let i=0
  for(const x of [-10,10]) for(const z of [-22,-13,-4]){
    body.setMatrixAt(i,matrix.makeTranslation(x,soffit-.038,z))
    matrix.makeScale(.142,.050,1.60).setPosition(x,soffit-.080,z)
    diffuser.setMatrixAt(i,matrix)
    retainers.setMatrixAt(i*2,matrix.makeTranslation(x,soffit-.105,z-.67))
    retainers.setMatrixAt(i*2+1,matrix.makeTranslation(x,soffit-.105,z+.67))
    i++
  }
  group.add(body,diffuser,retainers)
  return group
}
