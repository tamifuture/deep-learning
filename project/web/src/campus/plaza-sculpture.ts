import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {campusTurfMaterial} from './ground-finishes.ts'
import {exteriorTexture} from './exterior-finishes.ts'

// R012 records a whole fruit and an opened fruit on one pale stone plinth.
// Scale and position are fitted to the space between the basin and crosswalk.
export function pomegranateCourt() {
  const court=new THREE.Group()
  court.name='R012 三旗广场 · 双石榴雕塑（估位）'
  court.position.set(0,0,122)
  const stone=new THREE.MeshStandardMaterial({map:exteriorTexture('granite'),color:0xc6c3b9,roughness:.70,metalness:.05})
  const turf=new THREE.PlaneGeometry(9,3.92,54,22)
  turf.rotateX(-Math.PI/2)
  const grassUV=turf.getAttribute('uv'), grassPos=turf.getAttribute('position')
  for(let i=0;i<grassUV.count;i++)grassUV.setXY(i,grassPos.getX(i),grassPos.getZ(i))
  const green=new THREE.Mesh(turf,campusTurfMaterial())
  green.receiveShadow=true;green.position.y=.095;court.add(green)
  function disc(rx:number,rz:number,bottom:number,top:number,bevel:number,material:THREE.Material) {
    const shape=new THREE.LatheGeometry([
      new THREE.Vector2(.001,bottom),new THREE.Vector2(1-bevel,bottom),
      new THREE.Vector2(1,bottom+.024),new THREE.Vector2(1,top-.024),
      new THREE.Vector2(1-bevel,top),new THREE.Vector2(.001,top)],72)
    shape.scale(rx,1,rz)
    const mesh=new THREE.Mesh(shape,material)
    mesh.castShadow=mesh.receiveShadow=true
    court.add(mesh)
  }
  disc(2.72,1.68,.080,.146,.023,stone)
  disc(2.38,1.32,.14,.32,.018,stone)
  disc(2.27,1.24,.319,.35,.015,new THREE.MeshStandardMaterial({color:0x4c4e48,roughness:.45}))
  if(typeof document!=='undefined') {
    const canvas=document.createElement('canvas');canvas.width=1536;canvas.height=144
    const pen=canvas.getContext('2d')!
    pen.fillStyle='#eeeae2';pen.textAlign='center';pen.textBaseline='middle'
    pen.font='bold 119px "Microsoft YaHei",sans-serif';pen.fillText('铸牢中华民族共同体意识',768,76,1480)
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8
    const n=60,verts=[],uv=[],ix=[]
    for(let i=0;i<=n;i++) {
      const t=i/n,a=(t-.5)*2.12
      verts.push(2.75*Math.sin(a),.145,1.74*Math.cos(a),2.40*Math.sin(a),.316,1.34*Math.cos(a))
      uv.push(t,0,t,1)
      if(i)ix.push(2*i-2,2*i,2*i-1,2*i-1,2*i,2*i+1)
    }
    const label=new THREE.BufferGeometry();label.setAttribute('position',new THREE.Float32BufferAttribute(verts,3))
    label.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));label.setIndex(ix);label.computeVertexNormals()
    court.add(new THREE.Mesh(label,new THREE.MeshStandardMaterial({map:texture,transparent:true,alphaTest:.16,side:THREE.DoubleSide,roughness:.69})))
  }
  let seed=735
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  function skin(radius:number,open:boolean) {
    const geometry=new THREE.SphereGeometry(radius,64,40,open?Math.PI:0,open?Math.PI:2*Math.PI)
    const pos=geometry.getAttribute('position'), color=[]
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i), y=pos.getY(i)/radius, z=pos.getZ(i), angle=Math.atan2(z,x)
      const flank=(1+.028*Math.cos(angle*5+.3)*Math.pow(1-y*y,2))*(1-.105*y-.042*y*y)
      const mottling=.5+.5*Math.sin(4.4*angle+y*5.1)*Math.cos(2.3*y-angle*3)
      const tint=new THREE.Color(open?0xbb3336:0xb31d2b).lerp(new THREE.Color(0xd4563c),.23*mottling+.13*Math.max(0,y))
      color.push(tint.r,tint.g,tint.b)
      pos.setXYZ(i,x*flank,y*radius*.995,z*flank)
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(color,3)); geometry.computeVertexNormals()
    return geometry
  }
  const lacquer=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.31,clearcoat:.55,clearcoatRoughness:.25,metalness:.08,side:THREE.DoubleSide})
  const rind=new THREE.MeshStandardMaterial({color:0xf1c59b,roughness:.54})
  const calyx=new THREE.MeshPhysicalMaterial({color:0x93503d,roughness:.46,clearcoat:.24,side:THREE.DoubleSide})
  function fruit(x:number,r:number,open:boolean) {
    const group=new THREE.Group();group.position.set(x,.24+r,.04);group.rotation.y=open?-.08:.24
    const shell=new THREE.Mesh(skin(r,open),lacquer)
    group.add(shell)
    const neck=new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(.07,0),new THREE.Vector2(.12,.08),
      new THREE.Vector2(.14,.16),new THREE.Vector2(.17,.20)],24),calyx)
    neck.position.y=r*.91;group.add(neck)
    const petals=[]
    for(let k=0;k<6;k++) {
      const angle=k*Math.PI/3+.22
      const petal=new THREE.BufferGeometry()
      const pts=[[-.105,.13,.10],[.11,.13,.10],[-.08,.23,.20],[.085,.23,.20],
        [0,.33+(k%3)*.026,.30]].flat()
      petal.setAttribute('position',new THREE.Float32BufferAttribute(pts,3))
      petal.setIndex([0,2,1,1,2,3,2,4,3]);petal.computeVertexNormals()
      petal.rotateY(angle).translate(0,r*.91,0);petals.push(petal)
    }
    group.add(new THREE.Mesh(mergeGeometries(petals),calyx))
    if(open) {
      const slice=new THREE.Shape()
      for(let k=0;k<=110;k++) {
        const a=2*Math.PI*k/110, y=Math.sin(a), dx=r*Math.cos(a)*(1-.105*y-.042*y*y)*(1+.028*Math.cos(5*(Math.cos(a)<0?Math.PI:0)+.3)*(1-y*y)**2)
        if(!k)slice.moveTo(dx,r*y*.995);else slice.lineTo(dx,r*y*.995)
      }
      group.add(new THREE.Mesh(new THREE.ShapeGeometry(slice),rind))
      // Each aril belongs to one of six compartments, with cream septa between.
      const jewels:THREE.Matrix4[]=[], tones:THREE.Color[]=[]
      const stamp=new THREE.Object3D()
      for(let row=-6;row<=6;row++) for(let col=-6;col<=6;col++) {
        const px=(col+(row&1)*.5)*.158+(random()-.5)*.043
        const py=row*.143+(random()-.5)*.047
        const length=Math.hypot(px,py),angle=Math.atan2(py,px)
        const seam=Math.abs(Math.sin(3*(angle+.47+.30*length)+.19*Math.cos(angle*2)))
        if(length>.81-.030*Math.sin(angle*5)-.055*Math.max(0,py)||length<.095||seam*length<.072)continue
        stamp.position.set(px,py,.023+.06*(1-length)+.018*random())
        stamp.rotation.set(random(),random(),angle+random()*.5)
        stamp.scale.set(.078+random()*.027,.087+random()*.029,.060+random()*.032);stamp.updateMatrix()
        jewels.push(stamp.matrix.clone())
        tones.push(new THREE.Color().setHSL(.971+.031*random(),.71+.18*random(),.36+.13*random(),THREE.SRGBColorSpace))
      }
      const arils=new THREE.InstancedMesh(new THREE.SphereGeometry(1,9,7),new THREE.MeshPhysicalMaterial({
        roughness:.25,clearcoat:.60,clearcoatRoughness:.18}),jewels.length)
      jewels.forEach((m,i)=>{arils.setMatrixAt(i,m);arils.setColorAt(i,tones[i])}); group.add(arils)
    }
    group.traverse(o=>{if(o instanceof THREE.Mesh)o.castShadow=o.receiveShadow=true})
    court.add(group)
  }
  fruit(-.97,.91,false);fruit(.96,.94,true)
  return court
}
