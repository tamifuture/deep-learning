import * as THREE from 'three'
import scan from './surfaces/clay-profile.json' with { type: 'json' }

const bytes=Uint8Array.from(atob(scan.samples), c=>c.charCodeAt(0))
const repeat=(n:number)=>n-Math.floor(n)
const size=scan.width

function relief(x:number,y:number) {
  const u=repeat(x/scan.metres)*size-.5, v=repeat(-y/scan.metres)*size-.5
  const x0=(Math.floor(u)+size)%size, y0=(Math.floor(v)+size)%size
  const x1=(x0+1)%size,y1=(y0+1)%size
  const a=repeat(u),b=repeat(v)
  const top=bytes[y0*size+x0]*(1-a)+bytes[y0*size+x1]*a
  const bottom=bytes[y1*size+x0]*(1-a)+bytes[y1*size+x1]*a
  return .0009+.013*(top*(1-b)+bottom*b)/255
}

/** Photogrammetric relief covers the exposed face around each ground-floor
 * opening. Every court-facing bay retains the same through opening and sill.
 * The relief sits on the structural face and returns to it at the cut jamb. */
export function addMasonryRelief(group:THREE.Group,left:number,right:number,south:number,bays:number,
    sill:number,head:number,top:number) {
  const pitch=(right-left)/bays, halfWindow=pitch*.33
  const finish=new THREE.MeshStandardMaterial({name:'wall',color:0xd7cfc3,roughness:.85})
  for(let first=0;first<bays;first+=2) {
    const end=Math.min(bays,first+2)
    const mid=left+(first+end)*pitch/2, yMid=top/2
    const points:number[]=[], normals:number[]=[], uv:number[]=[], indices:number[]=[]
    function vertex(x:number,y:number,depth:number,nx:number,ny:number,nz:number) {
      points.push(x-mid,y-yMid,depth)
      normals.push(nx,ny,nz)
      uv.push(x/scan.metres,y/scan.metres)
      return points.length/3-1
    }
    function rectangle(x0:number,x1:number,y0:number,y1:number) {
      if(x1-x0<.001||y1-y0<.001)return
      const columns=Math.ceil((x1-x0)/.027), rows=Math.ceil((y1-y0)/.015)
      const start=points.length/3
      for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++) {
        const x=x0+(x1-x0)*i/columns,y=y0+(y1-y0)*j/rows
        const edge=Math.abs(repeat((x+83)/3.55)*3.55-1.775)
        const header=y>head && y<head+.214 && edge<1.255
        const ix=vertex(x,y,header?relief(.027+y-head,x):relief(x,y),0,0,1)
        if(i&&j) indices.push(ix-columns-2,ix-columns-1,ix,ix-columns-2,ix,ix-1)
      }
      // Real cut edges at the window openings. Adjacent field strips share
      // their underlying structural wall and need no individual bottom faces.
      function jamb(i:number,nx:number) {
        let previous=-1
        for(let j=0;j<=rows;j++) {
          const p=(start+j*(columns+1)+i)*3
          const x=points[p]+mid,y=points[p+1]+yMid
          const a=vertex(x,y,points[p+2],nx,0,0)
          vertex(x,y,0,nx,0,0)
          if(previous>=0) {
            if(nx>0)indices.push(previous,previous+1,a+1,previous,a+1,a)
            else indices.push(previous,a+1,previous+1,previous,a,a+1)
          }
          previous=a
        }
      }
      if(y0===sill && y1===head){jamb(0,-1);jamb(columns,1)}
    }
    for(let i=first;i<end;i++) {
      const l=left+i*pitch,r=l+pitch,c=(l+r)/2
      rectangle(l,r,0,sill)
      rectangle(l,c-halfWindow,sill,head)
      rectangle(c+halfWindow,r,sill,head)
      rectangle(l,r,head,top)
    }
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3))
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    geometry.setIndex(indices)
    geometry.computeBoundingSphere()
    const mesh=new THREE.Mesh(geometry,finish)
    mesh.castShadow=mesh.receiveShadow=true
    mesh.name='Photogrammetric fired-clay bed and cut jamb returns'
    const lod=new THREE.LOD()
    lod.name='South annex masonry relief'
    lod.position.set(mid,yMid,south)
    lod.addLevel(mesh,0)
    lod.addLevel(new THREE.Object3D(),13,.12)
    group.add(lod)
  }
}
