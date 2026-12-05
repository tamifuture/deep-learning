import * as THREE from 'three'

/** Rain carries individual leaves into the grate seat and into curbstone joints. */
export function addCaughtLeaves(group:THREE.Group) {
  const p:number[]=[],n:number[]=[],col:number[]=[],uv:number[]=[],idx:number[]=[]
  let pick=0
  function leaf(x:number,y:number,z:number,angle:number,length:number,width:number,curl:number) {
    const tile=pick%6,base=p.length/3
    const tone=[0x807330,0xa29145,0x8c6938,0x968b49,0x9ba65f,0x785836][pick%6]
    const color=new THREE.Color(tone)
    for(let j=0;j<3;j++)for(let i=0;i<5;i++) {
      const u=i/4,v=j/2,a=u-.5,b=v-.5
      const xx=a*length,zz=b*width
      p.push(x+Math.cos(angle)*xx-Math.sin(angle)*zz,y+curl*(Math.pow(a*2,2)*.65+Math.abs(b)*.6)+.0015*(1-Math.abs(b)*2),
             z+Math.sin(angle)*xx+Math.cos(angle)*zz)
      n.push(0,1,0);col.push(color.r,color.g,color.b)
      uv.push((tile%3+.015+.97*u)/3,(1-Math.floor(tile/3)+.025+.95*v)/2)
      if(i && j){const k=base+j*5+i;idx.push(k-6,k-1,k,k-6,k,k-5)}
    }
    pick++
  }
  for(const [k,x] of [-38.4,-20.7,14.8,28.7,42.6].entries()) {
    const side=k%2?-1:1
    // One leaf lodges in the frame and its curled tip crosses a grate slot.
    leaf(x+side*.26,.066,48.10,k*.8,.091,.052,.009)
    leaf(x+side*.40,.046,48.14,k*.7-1,.110,.067,.008)
    leaf(x+side*.55,.039,48.12,k*.5,.082,.047,.003)
    leaf(x-side*.91,.039,47.97,k*.81,.108,.064,.005)
    if(k%2===0)leaf(x+side*1.31,.039,47.95,k*.62,.076,.045,.003)
  }
  for(const side of [-1,1])for(const [x,z] of [[26,19],[24,39]]) {
    leaf(side*(x+1.96),.024,z+.56,1.8,.11,.064,.006)
    leaf(side*(x+2.06),.024,z+.74,-.27,.079,.041,.004)
    leaf(side*(x+1.96),.024,z+1.12,2.3,.09,.055,.005)
    leaf(side*(x-.52),.13,z+.72,1.1,.092,.052,.008)
  }
  const geo=new THREE.BufferGeometry()
  for(const [name,data,size] of [['position',p,3],['normal',n,3],['uv',uv,2],['color',col,3]] as const)
    geo.setAttribute(name,new THREE.Float32BufferAttribute(data,size))
  geo.setIndex(idx);geo.computeBoundingSphere()
  const url=new URL('./surfaces/curb-leaves.webp',import.meta.url).href
  const tex=typeof document==='undefined'?new THREE.Texture():new THREE.TextureLoader().load(url)
  tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4
  const mat=new THREE.MeshStandardMaterial({map:tex,vertexColors:true,alphaTest:.4,side:THREE.DoubleSide,roughness:.57})
  const mesh=new THREE.Mesh(geo,mat)
  mesh.name='湿叶 · 箅框与树池石缝';mesh.receiveShadow=true;group.add(mesh)
}
