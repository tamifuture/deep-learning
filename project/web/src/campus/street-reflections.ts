import * as THREE from 'three'
import { streetLampRadiance, type StreetLamp } from './street-light-layout.ts'
import { mappedBuildings } from './mapped-context.ts'
import { southernHallFootprint, southernLabFootprint } from './southern-labs.ts'
import { dormEight, dormNine } from './dormitory-plan.ts'

// C132.85–133.60 shows one elongated puddle along the kerb on the viewer's
// right heading south. Its position near the end of the transport building,
// length and wet rim are estimates; +Z is south and the west kerb is at -X.
export function transportGutterShape() {
  const rim=[[-.06,-5.1],[.14,-4.3],[.27,-3.55],[.23,-2.6],[.41,-1.4],[.46,-.25],
    [.35,.65],[.32,1.83],[.19,2.74],[.30,3.14],[.14,3.96],[-.03,4.86],
    [-.15,3.4],[-.18,1.76],[-.21,.15],[-.17,-2.4],[-.13,-3.6]]
  return new THREE.Shape(rim.map(([dx,dz])=>new THREE.Vector2(-50.51-.0031*dz+dx,-343-dz)))
}

const cellSize=6, capacity=4
const walls=[...mappedBuildings.map(b=>b.points),southernLabFootprint,southernHallFootprint,dormEight,dormNine].map(points=>({
  points,minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),
  minZ:Math.min(...points.map(p=>p[1])),maxZ:Math.max(...points.map(p=>p[1])),
}))

// Planar visibility is used only for outdoors. Each mapped exterior wall is
// taller than these pedestrian luminaires. The open gaps of the library and
// the west courts of the transport building follow their actual polygons.
function visibleAcrossPlan(x:number,z:number,ex:number,ez:number) {
  const dx=ex-x,dz=ez-z,left=Math.min(x,ex),right=Math.max(x,ex),near=Math.min(z,ez),far=Math.max(z,ez)
  for(const wall of walls) {
    if(right<wall.minX || left>wall.maxX || far<wall.minZ || near>wall.maxZ) continue
    for(let j=0,i=wall.points.length-1;j<wall.points.length;i=j++) {
      const [ax,az]=wall.points[i],[bx,bz]=wall.points[j],sx=bx-ax,sz=bz-az
      const cross=dx*sz-dz*sx
      if(Math.abs(cross)<1e-7) continue
      const t=((ax-x)*sz-(az-z)*sx)/cross,u=((ax-x)*dz-(az-z)*dx)/cross
      if(t>.001 && t<.999 && u>=0 && u<=1) return false
    }
  }
  return true
}

// Material batches also appear across campus. Restrict each set of lamps to
// its own open street or forecourt; around Zhuoyue the front and rear paving
// have separate receivers on opposite sides of the solid building.
function inReceivingArea(zone:string,x:number,z:number) {
  switch(zone) {
    case 'dorm-walk': return x>=109 && x<=205 && z>=-311 && z<=-264
    case 'sports-west': return x>=198 && x<=217 && z>=-278 && z<=17
    case 'zhuoyue-front': return Math.abs(x)<101 && z>=3 && z<203
    case 'zhuoyue-rear': return Math.abs(x)<43 && z< -30 && z> -206
    case 'crossroad': return z>=39 && z<=66
    case 'rear-road': return z>=-79 && z<=-56
    case 'library-front': return x>=-220 && x<=-47 && z>=45 && z<=153
    case 'library-arc': return x>=-280 && x< -202 && z>=42 && z<=206
    case 'academic-road': return x>=-57 && x<=-37 && z>=46 && z<=413
    case 'transport-front': return x>=-73 && x<=-43 && z>=221 && z<=351
    case 'science-north': return x>=-55 && x<=203 && z>=398 && z<=425
    case 'science-west': return x>=9 && x<=74 && z>=409 && z<=607
    case 'science-east': return x>=185 && x<=207 && z>=405 && z<=607
    case 'science-south': return x>=44 && x<=472 && z>=585 && z<=617
    default: return false
  }
}

function lampTextures(emitters:readonly StreetLamp[]) {
  const reach=(lamp:StreetLamp)=>lamp.zone==='sports-west'?95:Math.min(60,7+lamp.emitter[1]*8)
  const margin=cellSize*.72
  const minX=Math.floor(Math.min(...emitters.map(l=>l.emitter[0]-reach(l)-margin))/cellSize)*cellSize
  const minZ=Math.floor(Math.min(...emitters.map(l=>l.emitter[2]-reach(l)-margin))/cellSize)*cellSize
  const width=Math.ceil((Math.max(...emitters.map(l=>l.emitter[0]+reach(l)+margin))-minX)/cellSize)
  const height=Math.ceil((Math.max(...emitters.map(l=>l.emitter[2]+reach(l)+margin))-minZ)/cellSize)
  const cells=new Float32Array(width*height*capacity),details=new Float32Array(emitters.length*16)
  for(const [i,l] of emitters.entries()) {
    const axis=new THREE.Vector2(...l.axis).normalize(),color=new THREE.Color(l.color).multiplyScalar(streetLampRadiance)
    details.set([...l.emitter,l.zone==='sports-west'?1:0,axis.x,axis.y,l.length*.5,l.width*.5,
      color.r,color.g,color.b,reach(l),...l.pole,0,0],i*16)
  }
  for(let iz=0;iz<height;iz++) for(let ix=0;ix<width;ix++) {
    const x=minX+(ix+.5)*cellSize,z=minZ+(iz+.5)*cellSize
    const picks:{id:number;distance:number}[]=[]
    for(const [i,l] of emitters.entries()) {
      const [ex,,ez]=l.emitter,dx=ex-x,dz=ez-z,dist=dx*dx+dz*dz
      if(dist>(details[i*16+11]+margin)**2 || !inReceivingArea(l.zone,x,z)) continue
      if(!visibleAcrossPlan(x,z,ex,ez)) continue
      picks.push({id:i+1,distance:dist})
    }
    picks.sort((a,b)=>a.distance-b.distance)
    for(let k=0;k<Math.min(capacity,picks.length);k++) cells[(iz*width+ix)*4+k]=picks[k].id
  }
  const texture=(data:Float32Array,w:number,h:number)=>{
    const t=new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.FloatType)
    t.needsUpdate=true
    return t
  }
  return {lookup:texture(cells,width,height),fixtures:texture(details,4,emitters.length),
    origin:new THREE.Vector4(minX,minZ,width,height)}
}

/** Flat-water image of a point, useful for locating a lamp in a review frame. */
export function streetReflectionPoint(eye:THREE.Vector3, source:THREE.Vector3, y:number) {
  if(eye.y<=y || source.y<=y) return null
  const fraction=(eye.y-y)/(eye.y+source.y-2*y)
  return new THREE.Vector3().lerpVectors(eye,source,fraction).setY(y)
}

const opticalModel=`
  varying vec3 wetStreetPoint;
  uniform float wetStreetOn,wetStreetTime;
  uniform sampler2D wetLampTiles, wetFixtureData;
  uniform vec4 wetTileOrigin;
  float streetHash(vec2 p) {
    vec3 h=fract(vec3(p.xyx)*.1031);
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  float streetNoise(vec2 p) {
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(streetHash(i),streetHash(i+vec2(1,0)),f.x),
               mix(streetHash(i+vec2(0,1)),streetHash(i+1.),f.x),f.y);
  }
  float reflectedTube(vec3 origin,vec3 ray,vec3 a,vec3 b,vec2 radii,float slope) {
    vec3 segment=b-a, from=origin-a;
    float axial=dot(ray,segment);
    float s=clamp((dot(segment,from)-axial*dot(ray,from))/
      max(.0001,dot(segment,segment)-axial*axial),0.,1.);
    vec3 centre=a+s*segment;
    float t=dot(centre-origin,ray);
    if(t<=0.) return 0.;
    float miss=length(origin+t*ray-centre),radius=mix(radii.x,radii.y,s);
    float blur=.008+t*slope*.23;
    return (1.-smoothstep(radius*.72,radius+blur,miss))*radius/(radius+blur*.35);
  }
  vec3 wetLampImage(vec3 p,vec3 eye,float clearWater,vec3 base) {
    if(wetStreetOn<.5 || eye.y<=p.y+.015) return vec3(0.);
    vec2 tile=floor((p.xz-wetTileOrigin.xy)/${cellSize.toFixed(1)});
    if(any(lessThan(tile,vec2(0.))) || any(greaterThanEqual(tile,wetTileOrigin.zw))) return vec3(0.);
    vec4 ids=texelFetch(wetLampTiles,ivec2(tile),0);
    if(ids.x<.5) return vec3(0.);

    vec3 sight=normalize(eye-p);
    vec2 uv=p.xz;
    // Longitudinal drainage tracks retain water. Aggregate repeatedly breaks
    // the film; the gutter has a continuous surface inside its irregular rim.
    float basin=.59*streetNoise(uv*vec2(1.6,.44))+.41*streetNoise(uv*vec2(4.1,1.6));
    float film=smoothstep(.30,.69,basin);
    float fine=streetNoise(uv*vec2(11.2,18.5));
    float wet=mix((.17+.83*film)*(.62+.38*fine),.96,clearWater);
    float rough=mix(mix(.048,.014,film),.0036+.004*fine,clearWater);
    vec2 grain=vec2(streetNoise(uv*13.7),streetNoise(uv*11.1+27.))-.5;
    vec2 rainCell=uv*2.6, local=fract(rainCell)-.5;
    float phase=fract(wetStreetTime*.84+streetHash(floor(rainCell)));
    float ripple=sin(46.*(length(local)-phase*.54))*exp(-9.*abs(length(local)-phase*.54))*(1.-phase);
    grain+=clearWater*local*ripple*.76;
    vec3 surfaceNormal=normalize(vec3(grain.x*rough*.94,1.,grain.y*rough*.94));
    vec3 ray=reflect(-sight,surfaceNormal);
    if(ray.y<=.014) return vec3(0.);
    vec2 along=ray.xz/max(length(ray.xz),.001);
    float fresnel=.022+.978*pow(1.-clamp(dot(surfaceNormal,sight),0.,1.),5.);
    vec3 result=vec3(0.);
    for(int k=0;k<${capacity};k++) {
      int i=int(ids[k]) - 1;
      if(i<0) break;
      vec4 source=texelFetch(wetFixtureData,ivec2(0,i),0);
      if(source.w>.5 && (any(lessThan(p.xz,vec2(201.,-274.))) ||
         any(greaterThan(p.xz,vec2(213.55,13.))))) continue;
      vec3 head=source.xyz;
      float height=head.y-p.y;
      if(height<=0.) continue;
      float range=length(head.xz-p.xz);
      vec4 radiance=texelFetch(wetFixtureData,ivec2(2,i),0);
      if(range>radiance.w) continue;
      // Trace the reflected viewing ray to the actual horizontal LED aperture.
      // A tilted microfacet changes both its apparent position and its spread.
      float travel=height/ray.y;
      vec2 miss=p.xz+travel*ray.xz-head.xz;
      vec4 shape=texelFetch(wetFixtureData,ivec2(1,i),0);
      vec2 axis=shape.xy, across=vec2(-axis.y,axis.x);
      vec2 halfSize=shape.zw;
      vec2 offset=abs(vec2(dot(miss,axis),dot(miss,across)));
      float sideSpread=travel*rough, forwardSpread=sideSpread/max(ray.y,.08);
      vec2 projected=vec2(dot(along,axis),dot(along,across));
      vec2 spread=sqrt(max(vec2(.0001),vec2(sideSpread*sideSpread)+
        (forwardSpread*forwardSpread-sideSpread*sideSpread)*projected*projected));
      // Integrate the rectangular emitter over the rough footprint and conserve
      // its flux as it widens. This prevents an infinite streak near the horizon.
      vec2 outside=max(offset-halfSize*.78,vec2(0.))/spread;
      float coverage=exp(-.85*dot(outside,outside))*
        halfSize.x*halfSize.y/((halfSize.x+.72*spread.x)*(halfSize.y+.72*spread.y));
      if(clearWater>.5 && range<35. && source.w>.5) {
        // Only a smooth patch resolves the thin metalwork. Project the same
        // tapered mast and arm that carry this luminaire against the sky.
        vec2 pole=texelFetch(wetFixtureData,ivec2(3,i),0).xy;
        vec3 foot=vec3(pole.x,0.,pole.y);
        vec3 mastTop=foot+vec3(0.,head.y+.71,0.);
        vec3 armStart=foot+vec3(0.,head.y-.33,0.);
        vec3 armEnd=head+vec3(-axis.x*.35,.09,-axis.y*.35);
        float mast=reflectedTube(p,ray,foot,mastTop,vec2(.085,.060),rough);
        float arm=reflectedTube(p,ray,armStart,armEnd,vec2(.045),rough);
        result-=base*.65*max(mast,arm)*fresnel;
      }
      result+=radiance.rgb*(coverage*wet*fresnel*(1.-smoothstep(radiance.w*70./95.,radiance.w,range)));
    }
    return result;
  }
`

/** The receivers keep their normal depth test and the existing sky response.
 * Only lamp radiance is added, with zero extra scene or reflection-camera pass. */
export function createStreetReflections(asphalt:THREE.MeshStandardMaterial,gutter:THREE.MeshStandardMaterial,
  fixtures:readonly StreetLamp[],paving?:THREE.MeshStandardMaterial) {
  const enabled={value:0}, time={value:0}
  const grid=fixtures.length?lampTextures(fixtures):null
  const installed=new Set<THREE.Material>()
  function attach(material:THREE.MeshStandardMaterial,clearWater:string,filmStrength:string) {
      if(!grid || installed.has(material)) return
      installed.add(material)
      const previous=material.onBeforeCompile, key=material.customProgramCacheKey()
      material.onBeforeCompile=function(shader,renderer) {
        previous.call(this,shader,renderer)
        shader.uniforms.wetStreetOn=enabled
        shader.uniforms.wetStreetTime=time
        shader.uniforms.wetTileOrigin={value:grid.origin}
        shader.uniforms.wetLampTiles={value:grid.lookup}
        shader.uniforms.wetFixtureData={value:grid.fixtures}
        shader.vertexShader='varying vec3 wetStreetPoint;\n'+shader.vertexShader
          .replace('#include <project_vertex>',`
            vec4 streetLocal=vec4(transformed,1.);
            #ifdef USE_INSTANCING
              streetLocal=instanceMatrix*streetLocal;
            #endif
            wetStreetPoint=(modelMatrix*streetLocal).xyz;
            #include <project_vertex>`)
        shader.fragmentShader=opticalModel+shader.fragmentShader
          .replace('#include <opaque_fragment>',
            'if(dot(normal,viewMatrix[1].xyz)>.94) outgoingLight+='+filmStrength+
            '*wetLampImage(wetStreetPoint,cameraPosition,'+clearWater+',outgoingLight);\n#include <opaque_fragment>')
      }
      material.customProgramCacheKey=()=>key+'|wet-street-'+clearWater+'-'+filmStrength
      material.needsUpdate=true
  }
  const addPaving=(m:THREE.MeshStandardMaterial)=>attach(m,'0.0','.54')
  attach(asphalt,'0.0','1.0');attach(gutter,'1.0','1.0')
  if(paving) addPaving(paving)
  return {addPaving,setEnabled(value:boolean){enabled.value=Number(value)},update(seconds:number){time.value=seconds}}
}
