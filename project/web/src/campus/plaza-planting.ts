import * as THREE from 'three'
import { gardenLeafMaterial } from './garden-trees.ts'

interface Bed {x:number; z:number; treeZ:number}

/** Short bunching blades and a few weathered seed heads; all blades are rooted
 * within the original bed footprint. Species and planting plan are inferred. */
export function addForecourtBeds(group:THREE.Group,beds:Bed[]) {
  let seed=43702
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const pos:number[]=[],tints:number[]=[],normal:number[]=[],indices:number[]=[]
  const herbPos:number[]=[],herbTint:number[]=[],herbNormal:number[]=[],herbUV:number[]=[],herbIndices:number[]=[]
  function rootedBlade(cx:number,cz:number,angle:number,height:number,width:number,lean:number,tint:THREE.Color) {
    const x=Math.cos(angle),z=Math.sin(angle),first=pos.length/3
    // A folded midrib catches the sky along one side. Keep the root shaded,
    // taper the folded strip, then sweep its tip toward its growth direction.
    for(let k=0;k<3;k++) {
      const t=k*.5, bend=lean*t*t, y=.125+height*(k===0?0:k===1?.78:1)
      const w=width*(k===2?.025:k===1?.77:.58)
      for(const side of [-1,0,1]) {
        const mid=side===0?w*.30:0
        pos.push(cx+x*(bend+mid)-side*w*z,y,cz+z*(bend+mid)+side*w*x)
        const exposure=.57+t*.41+.11*(side===0?1:0)
        tints.push(tint.r*exposure,tint.g*exposure,tint.b*exposure)
        normal.push(x*.40+side*z*.37,.83,z*.40-side*x*.37)
      }
    }
    for(let k=0;k<2;k++) for(let side=0;side<2;side++) {
      const i=first+k*3+side
      indices.push(i,i+3,i+1,i+1,i+3,i+4)
    }
  }
  const moss=new THREE.Color(0x596345),sedge=new THREE.Color(0x87925d),withered=new THREE.Color(0xaa976c)
  function herb(x:number,z:number,size:number,turn:number,standing:boolean,shade:THREE.Color) {
    const start=herbPos.length/3,dx=Math.cos(turn),dz=Math.sin(turn)
    const column=rand()<.5?0:.5, row=standing?.5:0
    for(let v=0;v<=2;v++) for(let u=0;u<=2;u++) {
      const across=(u-1)*size*.51,t=v/2
      const along=standing?size*(.10*t*t+.12*(u-1)**2):size*(t-.5)
      const lift=standing?t*size*(1.14+.06*(u-1)):size*(.04+.17*(1-Math.abs(t-.5)*1.6)*(1-.65*Math.abs(u-1)))
      herbPos.push(x+dx*across-dz*along,.122+lift,z+dz*across+dx*along)
      herbUV.push(column+.004+.492*u/2,row+.004+.492*t)
      const tone=standing?.78+.22*t:.96-.15*Math.abs(t-.5)
      herbTint.push(shade.r*tone,shade.g*tone,shade.b*tone)
      herbNormal.push(-dz*(standing?.48:.23),standing?.86:.98,dx*(standing?.48:.23))
      if(u && v) {
        const k=start+v*3+u
        herbIndices.push(k-4,k-1,k,k-4,k,k-3)
      }
    }
  }
  for(const bed of beds) {
    for(let i=0;i<380;i++) {
      const xx=(rand()-.5)*3.12,zz=(rand()-.5)*5.77
      const cover=.47+.28*Math.sin(2.47*xx+1.22*zz)+.23*Math.sin(2.78*zz-.52*xx)
      const rootDistance=Math.hypot(xx,zz+bed.z-bed.treeZ)
      if(rand()>.29+.72*cover || rootDistance<.18) continue
      const scale=.095+.155*cover+.075*rand()
      const shade=moss.clone().lerp(sedge,.31+.63*rand())
      if(rand()<.14) shade.lerp(withered,.37+.32*rand())
      const rotation=rand()*Math.PI*2
      if(i%2===0) herb(bed.x+xx,bed.z+zz,scale*(.83+.74*rand()),rotation,false,
        new THREE.Color().setRGB(.70+.24*rand(),.73+.25*rand(),.60+.22*rand()))
      if(cover>.43 && i%4===0) for(let j=0;j<2;j++)
        herb(bed.x+xx,bed.z+zz,scale*(.98+.59*rand()),rotation+1.42*j,true,
          new THREE.Color().setRGB(.91+.27*rand(),.93+.17*rand(),.76+.23*rand()))
      for(let j=0;j<4+Math.floor(cover*3);j++) {
        const angle=j*2.4+rand()*.7
        rootedBlade(bed.x+xx+Math.cos(angle)*.024,bed.z+zz+Math.sin(angle)*.024,
          angle,scale*(.34+.55*rand()),.005+rand()*.008,scale*(.19+.73*rand()),shade)
      }
      if(i%17===0) rootedBlade(bed.x+xx,bed.z+zz,rand()*6.28,scale*1.58,.009,scale*.21,withered)
    }
  }
  const grass=new THREE.BufferGeometry()
  grass.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  grass.setAttribute('color',new THREE.Float32BufferAttribute(tints,3))
  grass.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));grass.setIndex(indices)
  const grassMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.89,side:THREE.DoubleSide})
  grassMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal*=faceDirection;')
  }
  const grassMesh=new THREE.Mesh(grass,grassMat)
  grassMesh.receiveShadow=true
  const herbs=new THREE.BufferGeometry()
  herbs.setAttribute('position',new THREE.Float32BufferAttribute(herbPos,3))
  herbs.setAttribute('color',new THREE.Float32BufferAttribute(herbTint,3))
  herbs.setAttribute('normal',new THREE.Float32BufferAttribute(herbNormal,3))
  herbs.setAttribute('uv',new THREE.Float32BufferAttribute(herbUV,2));herbs.setIndex(herbIndices)
  const herbMesh=new THREE.Mesh(herbs,gardenLeafMaterial('herbs'))
  herbMesh.name='前坪树池 · 贴地阔叶与抽穗草';herbMesh.receiveShadow=true
  const near=new THREE.Group();near.add(grassMesh,herbMesh)
  const lod=new THREE.LOD()
  // Four focal beds lie at most 29 m from this centre.
  lod.name='南广场前坪 · 低矮阔叶与分蘖地被';lod.position.set(0,0,29)
  near.position.copy(lod.position).negate()
  lod.addLevel(near,0);lod.addLevel(new THREE.Group(),62,.1);group.add(lod)
}
