import * as THREE from 'three'

/** Raised stone rims around the four walk-up planters and by the road apron.
 * World UV and running bond match the adjoining large south-court surface. */
export function addForecourtPaverRelief(group:THREE.Group,stone:THREE.Material) {
  const locations=[[-26,19,10,9],[-24,39,10,10],[26,19,10,9],[24,39,10,10],
    [-22,45.6,18,3.7],[23,45.6,25,3.7],[0,20,15,9]]
  const pos:number[]=[],uv:number[]=[],idx:number[]=[],seen=new Set<string>()
  for(const [x,z,width,depth] of locations) {
    for(let row=Math.ceil((z-depth/2)/.46);row<Math.floor((z+depth/2)/.46);row++) {
      const stagger=(row%2)*.5
      for(let col=Math.ceil((x-width/2)/.92+stagger);col<Math.floor((x+width/2)/.92+stagger);col++) {
        const key=col+','+row
        if(seen.has(key))continue
        seen.add(key)
        const left=(col-stagger)*.92,bottom=row*.46
        const seed=Math.sin(col*51.13+row*17.73)*4197.91
        const v=seed-Math.floor(seed),bevel=.004+.002*v,top=.0165+.0025*v
        const start=pos.length/3
        // A lightly chipped corner, bevel toe, and four slightly tilted upper shoulders.
        const corners=[[.005,.004],[.897+.012*v,.004],[.916,.014+.010*(1-v)],[.916,.456],[.005,.456]]
        for(const inner of [false,true])for(const [dx,dz] of corners) {
          const xx=left+dx+(inner?Math.sign(.46-dx)*bevel:0)
          const zz=bottom+dz+(inner?Math.sign(.23-dz)*bevel:0)
          pos.push(xx,inner?top+(dx/.92-.5)*.0023*(2*v-1):.013,zz)
          uv.push(xx,-zz)
        }
        for(let j=0;j<5;j++) {
          const k=(j+1)%5
          idx.push(start+j,start+5+j,start+k,start+k,start+5+j,start+5+k)
        }
        for(let j=1;j<4;j++)idx.push(start+5,start+6+j,start+5+j)
      }
    }
  }
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setIndex(idx);geo.computeVertexNormals()
  const normals=geo.getAttribute('normal')
  // The dressed upper face stays nearly flat. Only its narrow chamfer catches the sky.
  for(let i=0;i<normals.count;i++)if(i%10>=5)normals.setXYZ(i,0,1,0)
  geo.computeBoundingSphere()
  const mesh=new THREE.Mesh(geo,stone)
  mesh.name='前坪走近区 · 火烧石切边及湿缝';mesh.receiveShadow=true
  group.add(mesh)
}
