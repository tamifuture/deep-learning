import * as THREE from 'three'
import type { Footprint } from '../movement.ts'
import type { SitePoint } from './site-plan.ts'

// Edge indices in the two M004 polygons. Only sides facing the central court
// or its north approach have identifiable ground-level reference views.
export const diningCourtEdges=[14,15,0]
export const artsCourtEdges=[8,9,10,11,12,13,0]

export function addRearFacades(group:THREE.Group,ring:SitePoint[],dining:boolean,height:number,solids:Footprint[]) {
  const sides=dining?diningCourtEdges:artsCourtEdges
  const sign=THREE.ShapeUtils.isClockWise(ring.map(([x,z])=>new THREE.Vector2(x,z)))?1:-1
  const solidPieces:{matrix:THREE.Matrix4,color:THREE.Color}[]=[],glassPieces:typeof solidPieces=[]
  const object=new THREE.Object3D()
  const red=0xb57866,brick=0xa76a5b, joint=0xb28677, base=0x9f8d7c
  const frame=0x4b575a, stone=0xc1bfb1, metal=0xc6c5b9
  const panes=[0x75868a,0x87969a,0x79898d,0x647a83]
  for(const index of sides) {
    const [x,z]=ring[index],[bx,bz]=ring[(index+1)%ring.length]
    const length=Math.hypot(bx-x,bz-z),tx=(bx-x)/length,tz=(bz-z)/length
    const nx=-tz*sign,nz=tx*sign
    function block(s:number,y:number,out:number,w:number,h:number,d:number,color:number,glazed=false) {
      object.position.set(x+s*tx+out*nx,y,z+s*tz+out*nz)
      object.rotation.set(0,-Math.atan2(tz,tx),0);object.scale.set(w,h,d)
      object.updateMatrix()
      const batch=glazed?glassPieces:solidPieces
      batch.push({matrix:object.matrix.clone(),color:new THREE.Color(color)})
    }
    const longSide=dining?index===14:[9,11,13].includes(index)
    const northCorner=dining?index===15:index===8
    // Pale-clad heads with a tall end strip of blue-grey glass bookend the
    // red courtyard elevation. The display in C084 is on the viewer's right.
    const headSize=northCorner?Math.min(12.6,length):0
    const headStart=dining?0:length-headSize
    const innerCorner=dining?index===14:index===9
    const headReturn=innerCorner?Math.min(7.9,length):0
    const returnStart=dining?length-headReturn:0
    const isHead=(s:number)=>northCorner && s>=headStart && s<headStart+headSize ||
      innerCorner && s>=returnStart && s<returnStart+headReturn
    const cuts=[0,length]
    if(northCorner) cuts.push(headStart,headStart+headSize)
    if(innerCorner) cuts.push(returnStart,returnStart+headReturn)
    const breaks=[...new Set(cuts)].sort((a,b)=>a-b)
    for(let n=1;n<breaks.length;n++) {
      const a=breaks[n-1],b=breaks[n],width=b-a,s=(a+b)/2
      if(isHead(s)) {
        const top=height+1.1
        block(s,top/2,-.18,width,top,.36,stone)
        for(let row=0;row<6;row++) block(s,1.2+row*2.2,.012,width,.035,.032,0xa8aca5)
        if(northCorner) {
          block(s,height+.52,-3.94,width,1.04,7.88,0xafa89d)
          const glazedWidth=Math.min(width*.34,4.3),u=dining?a+glazedWidth*.5:b-glazedWidth*.5
          block(u,(top+.5)/2,.045,glazedWidth,top-.5,.075,frame)
          for(let j=0;j<2;j++) for(let k=0;k<7;k++) {
            const pitch=(top-.54)/7
            block(u+(j-.5)*glazedWidth/2,.52+(k+.5)*pitch,.09,glazedWidth/2-.085,pitch-.08,.05,
              panes[(j+Math.floor(k/2))%panes.length],true)
          }
        } else if(dining) {
          // During the C083–085 pan the dark panel recedes along the court,
          // while the tall glazing wraps the street corner on its right.
          const panelWidth=width-1.1
          block(s,6.2,.18,panelWidth+.34,4.94,.34,0xaaa99d)
          block(s,6.2,.37,panelWidth,4.6,.07,0x414c4e)
          block(s,10.2,.036,width*.43,.30,.059,frame)
        } else {
          for(let k=0;k<2;k++) block(s,4.0+k*5.4,.036,width*.51,.43,.059,frame)
        }
        block(s,top+.08,-.22,width+.08,.16,.61,metal)
        continue
      }
      // Build the openings as a red reveal around inset independent panes.
      // The count, recess and sill levels interpolate the rhythm in C080–106.
      const bays=Math.max(1,Math.round(width/4.35)),pitch=width/bays
      block(s,height/2,-.35,width,height,.32,brick)
      block(s,.32,-.06,width,.64,.20,base)
      const storey=(height-.66)/3
      for(let k=0;k<3;k++) {
        const bottom=.58+k*storey, sill=bottom+(k===0?.29:.70),head=bottom+storey-.61
        block(s,head+(bottom+storey-head)/2,-.075,width,bottom+storey-head,.20,red)
        for(let j=0;j<bays;j++) {
          const u=a+(j+.5)*pitch
          const door=k===0 && (j===Math.floor(bays*.52) || (longSide && j===bays-2))
          const w=pitch*(longSide?.65:.58),low=door?.55:sill
          block(u-pitch/2+(pitch-w)/4,(head+bottom)/2,-.075,(pitch-w)/2,head-bottom,.20,brick)
          block(u+pitch/2-(pitch-w)/4,(head+bottom)/2,-.075,(pitch-w)/2,head-bottom,.20,red)
          if(low>bottom) block(u,(bottom+low)/2,-.075,w,low-bottom,.20,red)
          block(u,(low+head)/2,-.145,w,head-low,.068,frame)
          const clear=(w-.17)/2,bar=head-.68
          for(const dir of [-1,1]) {
            const paneX=u+dir*(clear+.055)/2
            block(paneX,(low+bar)/2,-.099,clear,bar-low-.09,.019,panes[(j+k+(dir+1)/2)%4],true)
            block(paneX,(head+bar)/2,-.098,clear,head-bar-.07,.019,panes[(j+k+2)%4],true)
          }
          if(door) block(u,.58+(head-.58)*.34,-.067,w-.10,.065,.02,metal)
        }
        block(s,bottom+storey-.24,.032,width,.036,.045,joint)
      }
      block(s,height+.03,-.055,width+.05,.19,.42,red)
    }
    // A sparse open steel frame follows both inner eaves. There is daylight
    // between crossbars in C085; it casts shadows but has no solid roof mask.
    if(longSide && length>13) {
      const projection=2.35,top=height+1.02
      block(length/2,top,projection,length,.18,.19,metal)
      block(length/2,top,-.15,length,.16,.19,metal)
      const spans=Math.max(2,Math.round(length/4.4))
      for(let i=0;i<=spans;i++) {
        const u=.18+(length-.36)*i/spans
        block(u,top,projection/2,.10,.13,projection+.5,metal)
        if(i%3===0 || i===spans) {
          block(u,top/2,projection,.135,top,.135,metal)
          const px=x+u*tx+projection*nx,pz=z+u*tz+projection*nz
          solids.push({minX:px-.07,maxX:px+.07,minZ:pz-.07,maxZ:pz+.07})
        }
      }
    }
  }
  const cube=new THREE.BoxGeometry()
  for(const [i,items] of [solidPieces,glassPieces].entries()) {
    const material=new THREE.MeshStandardMaterial({roughness:i===1?.39:.82,metalness:i===1?.16:.02})
    const mesh=new THREE.InstancedMesh(cube,material,items.length)
    items.forEach((piece,j)=>{mesh.setMatrixAt(j,piece.matrix);mesh.setColorAt(j,piece.color)})
    mesh.name=i===1?'C084 楼间竖玻璃与退窗':'C084 楼间红墙、浅色端部及敞开钢架'
    mesh.castShadow=i===0;mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh)
  }
}
