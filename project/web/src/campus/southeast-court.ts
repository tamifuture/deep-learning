import * as THREE from 'three'
import { polygonBlocker, type SitePoint } from './site-plan.ts'
import { southernFacadeMaterial } from './southern-labs.ts'

// Broad light/dark roof clusters on 10 m Sentinel-2 imagery and the
// silhouettes in C153–156. These rectangles are approximate masses;
// the image does not resolve surveyed corners or identify occupants.
const blocks = [
  { x1:315, x2:465, z1:540, z2:570, height:31.4, floors:8, bay:3.72, brick:'#926e62' },
  { x1:315, x2:360, z1:697, z2:719, height:28.1, floors:7, bay:3.35, brick:'#977567' },
  { x1:397, x2:452, z1:702, z2:723, height:34.8, floors:9, bay:3.24, brick:'#916b5f' },
  { x1:401, x2:450, z1:630, z2:670, height:13.5, floors:3, bay:4.35, brick:'#a58e7d' },
]
const ring = (x1:number,z1:number,x2:number,z2:number):SitePoint[] => [[x1,z1],[x2,z1],[x2,z2],[x1,z2]]
const walls=blocks.map(b=>ring(b.x1,b.z1,b.x2,b.z2))
export const southeastMassing=blocks.map((b,i)=>({outline:walls[i],height:b.height}))
// C153 shows a low, plain grey face beyond the brick pavement. Its exact
// position, depth and function are unknown. It is deliberately unlabelled.
const screenX=293,screenZ=622.9,screenLength=10.8,screenDepth=1.8
const screen=ring(screenX-screenLength/2,screenZ-screenDepth/2,screenX+screenLength/2,screenZ+screenDepth/2)

type FacadePoint=[along:number, height:number, inset:number]
type Skin={positions:number[]; colors:number[]; indices:number[]}

// C156–162 show deep ground-storey piers, upright punched windows and dark
// transoms. Opening sizes, subdivisions and finish selections are estimates.
// Store only visible faces of the openings; each block can be culled on its own.
function courtyardElevations(group:THREE.Group, block:typeof blocks[number], id:number,
  masonryMaterial:THREE.Material, glazingMaterial:THREE.Material) {
  const masonry:Skin={positions:[],colors:[],indices:[]}, glass:Skin={positions:[],colors:[],indices:[]}
  const glassUV:number[]=[],roomIds:number[]=[]
  const outline=walls[id], brick=new THREE.Color(block.brick)
  const pier=brick.clone().multiplyScalar(.78), jamb=brick.clone().multiplyScalar(.63)
  const plinth=new THREE.Color(0x8b847d), frame=new THREE.Color(0x4c4944)
  const glassTones=[0x64767d,0x819193,0x829095,0x586970,0x999a8e].map(c=>new THREE.Color(c))
  const base=id===3?2.9:3.55, pitch=(block.height-.38-base)/(block.floors-1)
  for (const [edge,[x,z]] of outline.entries()) {
    const [xx,zz]=outline[(edge+1)%4], length=Math.hypot(xx-x,zz-z)
    const dx=(xx-x)/length,dz=(zz-z)/length
    function quad(skin:Skin, colour:THREE.Color, a:FacadePoint,b:FacadePoint,c:FacadePoint,d:FacadePoint) {
      const start=skin.positions.length/3
      for(const [u,y,inset] of [a,b,c,d]) {
        skin.positions.push(x+u*dx-inset*dz,y,z+u*dz+inset*dx)
        skin.colors.push(colour.r,colour.g,colour.b)
      }
      skin.indices.push(start,start+1,start+2,start,start+2,start+3)
    }
    function face(skin:Skin,colour:THREE.Color,l:number,r:number,lo:number,hi:number,offset=0) {
      quad(skin,colour,[l,lo,offset],[l,hi,offset],[r,hi,offset],[r,lo,offset])
    }
    function window(l:number,r:number,lo:number,hi:number,inset:number,roomId:number,wide:boolean) {
      const tone=glassTones[roomId%glassTones.length]
      quad(masonry,jamb,[l,lo,0],[l,hi,0],[l,hi,inset],[l,lo,inset])
      quad(masonry,jamb,[r,hi,0],[r,lo,0],[r,lo,inset],[r,hi,inset])
      const sillEdge=lo<.4?0:-.075
      quad(masonry,plinth,[l,lo,sillEdge],[l,lo,inset],[r,lo,inset],[r,lo,sillEdge])
      face(masonry,plinth,l,r,lo-.068,lo,sillEdge)
      quad(masonry,jamb,[r,hi,0],[r,hi,inset],[l,hi,inset],[l,hi,0])
      face(glass,tone,l,r,lo,hi,inset)
      glassUV.push(0,0,0,1,1,1,1,0)
      roomIds.push(roomId,roomId,roomId,roomId)
      const y=hi-(hi-lo)*.27,front=inset-.038
      face(masonry,frame,l,r,y-.028,y+.028,front)
      if(wide) {
        const m=(l+r)/2
        face(masonry,frame,m-.035,m+.035,lo,hi,front-.005)
      }
    }
    const bays=Math.max(3,Math.round(length/block.bay)),unit=length/bays
    face(masonry,plinth,0,length,0,.38)
    face(masonry,pier,0,length,base-.28,base)
    const groundBays=Math.max(2,Math.round(bays/2)),groundPitch=length/groundBays
    for(let i=0;i<groundBays;i++) {
      const a=i*groundPitch,b=a+groundPitch
      const left=a+.58,right=b-.58
      face(masonry,pier,a,left,.38,base-.28)
      face(masonry,pier,right,b,.38,base-.28)
      window(left,right,.38,base-.28,.64,i+id*11+edge*97,true)
    }
    for(let level=0;level<block.floors-1;level++) {
      const y=base+level*pitch
      const sill=y+.78,head=y+pitch-(id===3?.55:.46)
      face(masonry,brick,0,length,y,sill)
      face(masonry,brick,0,length,head,y+pitch)
      for(let j=0;j<bays;j++) {
        const a=j*unit,b=a+unit
        // On the tall end blocks the vertical brickwork takes precedence over
        // the narrow lights. The lower courtyard bar has wider horizontal bays.
        const accent=id!==3 && (j%5===0 || j===bays-1)
        const margin=accent?.32:id===3?.135:.205
        const left=a+margin*unit,right=b-margin*unit
        face(masonry,brick,a,left,sill,head)
        face(masonry,brick,right,b,sill,head)
        const room=Math.floor(j/2)+level*11+edge*7+id*17
        window(left,right,sill,head,accent?.34:.24,room*room+3*j+level,!accent)
      }
    }
  }
  for(const [skin,material,label] of [[masonry,masonryMaterial,'墙墩和窗套'],[glass,glazingMaterial,'退进玻璃']] as const) {
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(skin.positions,3))
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(skin.colors,3))
    if(skin===glass) {
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(glassUV,2))
      geometry.setAttribute('roomId',new THREE.Float32BufferAttribute(roomIds,1))
    }
    geometry.setIndex(skin.indices)
    geometry.computeVertexNormals()
    const mesh=new THREE.Mesh(geometry,material)
    mesh.name='东南体量 '+(id+1)+' · '+label
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
}

export function addSoutheastCourt(group:THREE.Group, pavement:THREE.Material, plant:(x:number,z:number,h:number,i:number)=>void,wet:{value:number}) {
  const court=new THREE.Group()
  court.name='东南道路与庭院背景 · 屋面影像配准，立面和低墙推定'
  group.add(court)
  const details:THREE.Matrix4[]=[], colors:THREE.Color[]=[]
  const transform=new THREE.Object3D()
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
    transform.position.set(x,y,z); transform.scale.set(w,h,d); transform.updateMatrix()
    details.push(transform.matrix.clone()); colors.push(new THREE.Color(color))
  }
  const masonryMaterial=southernFacadeMaterial(false,wet),glazingMaterial=southernFacadeMaterial(true,wet,true)
  masonryMaterial.vertexColors=glazingMaterial.vertexColors=true
  for (const [i,b] of blocks.entries()) {
    const {x1,x2,z1,z2,height}=b, width=x2-x1, depth=z2-z1
    const cx=(x1+x2)/2,cz=(z1+z2)/2
    courtyardElevations(court,b,i,masonryMaterial,glazingMaterial)
    box(cx,height-.18,cz,width+.23,.42,depth+.23,0xaca396)
    box(cx,height+.24,cz+depth*.15,width*.61,.53,depth*.42,0x878983)
  }
  box(screenX,1.70,screenZ,screenLength,3.4,screenDepth,0x969a99)
  box(screenX,.11,screenZ,screenLength+.22,.22,screenDepth+.17,0x797c78)
  box(screenX,3.43,screenZ,screenLength+.17,.09,screenDepth+.13,0xb1b1a9)
  for (let i=1;i<5;i++) box(screenX+screenLength*(i/5-.5),1.72,screenZ-screenDepth/2-.012,.022,3.1,.02,0x727878)
  const solids=new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({roughness:.81}),details.length)
  details.forEach((matrix,i)=>{solids.setMatrixAt(i,matrix);solids.setColorAt(i,colors[i])})
  solids.castShadow=solids.receiveShadow=true; solids.computeBoundingSphere(); court.add(solids)

  // The north–south paths and transverse walk through the gardens can be
  // followed in the same image. Their widths and the planting are estimates.
  const paths=[
    ring(267,608,271.2,727),ring(389,608,393.5,721),ring(269,636,390,641),
    ring(253,676,390,680),ring(268,691,376,696.5),ring(393,606.5,397.8,698),
  ]
  const surface=new THREE.ShapeGeometry(paths.map(path=>new THREE.Shape(path.map(([x,z])=>new THREE.Vector2(x,-z)))))
  surface.rotateX(-Math.PI/2).translate(0,.019,0)
  const paving=new THREE.Mesh(surface,pavement)
  paving.name='东南庭院石铺园路 · 影像中心线'; paving.receiveShadow=true;court.add(paving)
  const planting:SitePoint[]=[[261,616],[275,629],[310,629],[327,624],[346,622],[364,623],
    [376,634],[299,653],[312,667],[357,659],[375,667],[255,653],[283,672],[395,685]]
  planting.forEach(([x,z],i)=>plant(x,z,3.5+(i%4)*.7,310+i))
  return polygonBlocker([...walls,screen])
}
