import * as THREE from 'three'

const paths={
  branch:new URL('./surfaces/garden-leaf-sprays.webp',import.meta.url).href,
  canopy:new URL('./surfaces/garden-canopy.webp',import.meta.url).href,
  herbs:new URL('./surfaces/garden-herbs.webp',import.meta.url).href,
  bark:new URL('./surfaces/garden-bark-diff.webp',import.meta.url).href,
  relief:new URL('./surfaces/garden-bark-nor_gl.webp',import.meta.url).href,
  soil:new URL('./surfaces/garden-earth-diff.webp',import.meta.url).href,
  soilRelief:new URL('./surfaces/garden-earth-nor_gl.webp',import.meta.url).href,
}
const cache=new Map<string,THREE.Texture>()
export function gardenTexture(key:keyof typeof paths) {
  let map=cache.get(key)
  if(!map) {
    map=typeof document==='undefined'?new THREE.Texture():new THREE.TextureLoader().load(paths[key])
    map.colorSpace=key==='relief'||key==='soilRelief'?THREE.NoColorSpace:THREE.SRGBColorSpace
    if(key==='bark'||key==='relief'||key==='soil'||key==='soilRelief') map.wrapS=map.wrapT=THREE.RepeatWrapping
    if(key==='soil'||key==='soilRelief')map.repeat.setScalar(1/1.3)
    map.anisotropy=4;cache.set(key,map)
  }
  return map
}

export function gardenLeafMaterial(layer:'branch'|'herbs') {
  const mat=new THREE.MeshStandardMaterial({map:gardenTexture(layer),vertexColors:true,side:THREE.DoubleSide,
    alphaTest:.31,roughness:.80})
  // The card normals describe the bend of the spray. Treat the back of a thin
  // leaf as translucent to diffuse skylight, while retaining front-lit highlights.
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      vec3 leafUp=mat3(viewMatrix)*vec3(0.,1.,0.);
      normal=normalize(normal+.47*leafUp);
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      float diffuseSky=.5+.5*dot(normal,leafUp);
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*irradiance*(.11+.12*(1.-diffuseSky))*RECIPROCAL_PI;
    `)
  }
  return mat
}

type Point=THREE.Vector3
class Geometry {
  positions:number[]=[];normals:number[]=[];uvs:number[]=[];colours:number[]=[];indices:number[]=[]
  vertex(v:Point,n:Point,u:number,w:number,c:THREE.Color) {
    this.positions.push(v.x,v.y,v.z);this.normals.push(n.x,n.y,n.z)
    this.uvs.push(u,w);this.colours.push(c.r,c.g,c.b)
  }
  mesh(material:THREE.Material,name:string) {
    const geo=new THREE.BufferGeometry()
    for(const [key,values,size] of [['position',this.positions,3],['normal',this.normals,3],['uv',this.uvs,2],['color',this.colours,3]] as const)
      geo.setAttribute(key,new THREE.Float32BufferAttribute(values,size))
    geo.setIndex(this.indices);geo.computeBoundingSphere()
    const mesh=new THREE.Mesh(geo,material);mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    return mesh
  }
}

const up=new THREE.Vector3(0,1,0),axisX=new THREE.Vector3(1,0,0)
const tau=2*Math.PI
export class GardenTreeCell {
  private wood=new Geometry()
  private foliage=new Geometry()

  /** A swept taper with uninterrupted UVs and shared vertex normals at bends.
   * Thickening the foot and gently offsetting the rings gives young trunks a flare. */
  private limb(path:Point[],radii:number[],sides:number,tint:THREE.Color,phase:number) {
    const buf=this.wood,start=buf.positions.length/3
    let d=0,reference:Point|undefined
    for(let i=0;i<path.length;i++) {
      if(i) d+=path[i].distanceTo(path[i-1])
      const tangent=path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(0,i-1)]).normalize()
      const right=reference?reference.clone().addScaledVector(tangent,-reference.dot(tangent)).normalize():
        new THREE.Vector3().crossVectors(tangent,Math.abs(tangent.y)>.82?axisX:up).normalize()
      reference=right
      const across=tangent.clone().cross(right)
      for(let j=0;j<=sides;j++) {
        const angle=tau*j/sides+phase,n=right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(across,Math.sin(angle))
        const gauge=radii[i]*(1+.052*Math.sin(angle*3+phase)+.037*Math.cos(angle*5+i*.25))
        const p=path[i].clone().addScaledVector(n,gauge)
        buf.vertex(p,n,phase+j/sides*Math.max(.14,tau*radii[0]/1.45),d/1.45+phase,tint)
        if(i && j) {
          const k=start+i*(sides+1)+j
          buf.indices.push(k-sides-2,k-sides-1,k,k-sides-2,k,k-1)
        }
      }
    }
  }

  /** A slightly twisted and cupped branch plane. Split along the midrib to
   * show the same physical branch from its underside and when seen edge on. */
  private spray(start:Point,aim:Point,span:number,width:number,roll:number,tile:number,tint:THREE.Color) {
    const buf=this.foliage,first=buf.positions.length/3,dir=aim.clone().normalize()
    const right=dir.clone().cross(Math.abs(dir.y)>.95?axisX:up).normalize().applyAxisAngle(dir,roll)
    const face=right.clone().cross(dir).normalize()
    const topU=(tile%2)*.5,topV=tile<2?.5:0
    for(let j=0;j<3;j++) for(let i=0;i<3;i++) {
      const t=j/2,s=i-1
      const p=start.clone().addScaledVector(dir,span*t).addScaledVector(right,s*width*.5)
        .addScaledVector(face,(.11*s*s+.08*s*t)*width).addScaledVector(up,-.13*t*t*span)
      const n=face.clone().addScaledVector(right,-.22*s).addScaledVector(up,.19+.20*t).normalize()
      buf.vertex(p,n,topU+.004+.492*i/2,topV+.004+.492*t,tint)
      if(i && j) {
        const k=first+j*3+i
        buf.indices.push(k-4,k-3,k,k-4,k,k-1)
      }
    }
  }

  plant(x:number,z:number,h:number,shrub:boolean,rng:()=>number,slender:boolean,forecourt:boolean) {
    const yaw=rng()*tau,asym=.09+.18*rng(),stemWidth=h*(shrub?.020:.020+rng()*.006)
    const bend=(rng()-.5)*.072,low=shrub?.13:.32+rng()*.11
    const trunk=(t:number)=>new THREE.Vector3(x+h*(Math.sin(t*3.6+yaw)-Math.sin(yaw))*.024,t*h,
      z+h*(bend*t+.025*Math.sin(t*4.1)*t))
    const woodTone=new THREE.Color().setRGB(.67+.16*rng(),.65+.16*rng(),.62+.15*rng())
    const leafTone=new THREE.Color().setRGB(.80+.22*rng(),.84+.17*rng(),.70+.24*rng())
    const radius=h*(shrub?.46:slender?.27:.33)*(.90+.22*rng())
    const stemTop=shrub?.71:.91+rng()*.05
    const ys=[.025, .08, low, (low+.66)/2,.66,.79,stemTop].sort((a,b)=>a-b)
    this.limb([new THREE.Vector3(x,0,z),...ys.map(trunk)],[stemWidth*1.56,...ys.map(t=>stemWidth*(1.05-.95*t))],
      shrub?7:11,woodTone,yaw)
    if(forecourt && !shrub) {
      for(let j=0;j<5;j++) {
        const a=yaw+j*2.4,dir=new THREE.Vector3(Math.cos(a),0,Math.sin(a))
        const cross=dir.clone().cross(up),width=stemWidth
        const origin=trunk(.077).addScaledVector(dir,width*.42)
        const neck=new THREE.Vector3(x,.158,z).addScaledVector(dir,width*1.15)
        const elbow=new THREE.Vector3(x,.129,z).addScaledVector(dir,width*2.05).addScaledVector(cross,width*.37)
        const tip=new THREE.Vector3(x,.108,z).addScaledVector(dir,width*3.46).addScaledVector(cross,width*.71)
        this.limb([origin,neck,elbow,tip],[width*.50,width*.53,width*.25,width*.035],7,woodTone,a)
      }
    }
    const boughs=shrub?9:11+Math.floor(rng()*3)
    for(let i=0;i<boughs;i++) {
      const v=(i+rng()*.41)/boughs, originHeight=low+v*(stemTop-low)
      const turn=yaw+i*2.4+(rng()-.5)*.88
      const outward=new THREE.Vector3(Math.cos(turn),0,Math.sin(turn))
      const side=outward.clone().cross(up)
      const reach=radius*(1-.83*v*v)*(.78+.42*rng())*(1+asym*Math.sin(turn-yaw))
      const rise=h*(.19+.12*rng())*(1-.70*v), start=trunk(originHeight)
      const end=start.clone().addScaledVector(outward,reach).addScaledVector(up,rise)
      const crook=start.clone().lerp(end,.43).addScaledVector(side,(rng()-.5)*reach*.25)
        .addScaledVector(up,-.05*h)
      const shoulder=crook.clone().lerp(end,.63).addScaledVector(up,.026*h)
      const gauge=stemWidth*(.57-.29*v)*(.85+.30*rng())
      this.limb([start,crook,shoulder,end],[gauge,gauge*.70,gauge*.34,gauge*.11],shrub?5:7,woodTone,turn)
      const forkCount=shrub?4:6
      for(let f=0;f<forkCount;f++) {
        const t=(f+.6+rng()*.32)/forkCount
        const from=t<.55?crook.clone().lerp(shoulder,t/.55):shoulder.clone().lerp(end,(t-.55)/.45)
        const forkTurn=turn+(f%2?1:-1)*(.44+rng()*1.30)
        const along=new THREE.Vector3(Math.cos(forkTurn),.28+rng()*.74,Math.sin(forkTurn)).normalize()
        const length=h*(.075+.068*rng())*(1-.41*v)
        const elbow=from.clone().addScaledVector(along,length*.48)
        const last=from.clone().addScaledVector(along,length).addScaledVector(up,length*(rng()-.45)*.55)
        this.limb([from,elbow,last],[gauge*.29,gauge*.17,gauge*.045],4,woodTone,forkTurn)
        const sprig=h*(shrub?.29:.145)*(.84+.35*rng())*(1-.19*v)
        const exposure=.74+.19*(last.y/h)+.18*rng()
        for(let s=0;s<3;s++) {
          const attachment=elbow.clone().lerp(last,.34+s*.33)
          const curl=(s-1)*(.73+.58*rng())
          const direction=along.clone().applyAxisAngle(up,curl)
          direction.y+=(rng()-.62)*1.30
          const tint=leafTone.clone().multiplyScalar(exposure*(.87+.23*rng()))
          this.spray(attachment,direction,sprig*(.77+.32*rng()),sprig*(.78+.24*rng()),
            (rng()-.5)*2.75,Math.floor(rng()*4),tint)
        }
      }
    }
  }

  addTo(group:THREE.Group,key:string,wood:THREE.Material,leaves:THREE.Material) {
    group.add(this.wood.mesh(wood,'校园树皮与分叉 '+key),this.foliage.mesh(leaves,'校园落叶树枝叶 '+key))
  }
}

export function gardenBarkMaterial() {
  return new THREE.MeshStandardMaterial({map:gardenTexture('bark'),normalMap:gardenTexture('relief'),
    normalScale:new THREE.Vector2(.67,.67),vertexColors:true,roughness:.82})
}

/** Three fixed, bent planes per distant lobe keep real holes in the skyline
 * during a turn; no camera-facing billboards or opaque polygon crowns. */
export function distantCanopy() {
  const tiles=new Geometry()
  for(let j=0;j<3;j++) {
    const angle=j*Math.PI/3, x=Math.cos(angle),z=Math.sin(angle)
    const first=tiles.positions.length/3
    for(let v=0;v<3;v++) for(let u=0;u<3;u++) {
      const s=u-1,t=v-1, arch=.19*(1-s*s)-.08*t*t
      const p=new THREE.Vector3(1.22*s*x-z*arch,1.18*t+.06*s,1.22*s*z+x*arch)
      const n=new THREE.Vector3(x*s*.67-z*.32,.72+.2*t,z*s*.67+x*.32).normalize()
      tiles.vertex(p,n,u*.5,v*.5,new THREE.Color().setScalar(.95+t*.14))
      if(u && v) {
        const k=first+v*3+u
        tiles.indices.push(k-4,k-3,k,k-4,k,k-1)
      }
    }
  }
  const material=new THREE.MeshStandardMaterial({map:gardenTexture('canopy'),vertexColors:true,
    side:THREE.DoubleSide,alphaTest:.27,roughness:.92})
  return {geometry:tiles.mesh(material,'远冠剪影').geometry,material}
}
