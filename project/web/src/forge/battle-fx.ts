import * as T from 'three'

const axis=new T.Vector3(0,1,0)
const offset=new T.Vector3(),rotation=new T.Quaternion(),scale=new T.Vector3(),matrix=new T.Matrix4()
const amber=new T.Color(0xffab49),mint=new T.Color(0x98ffff),white=new T.Color(0xfff1aa)
interface Spark {p:T.Vector3;v:T.Vector3;life:number;size:number}
type Streak={a:T.Vector3;b:T.Vector3;life:number;width:number}

/** Fixed-size pools keep repeated bursts and impact decals bounded across long games. */
export class BattleFx{
  private group=new T.Group()
  private sparks:Spark[]=Array.from({length:112},()=>({p:new T.Vector3(),v:new T.Vector3(),life:0,size:0}))
  private streaks:Streak[]=Array.from({length:12},()=>({a:new T.Vector3(),b:new T.Vector3(),life:0,width:0}))
  private sparkMesh=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),this.sparks.length)
  private streakMesh=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,5),new T.MeshBasicMaterial({color:0xffd095,toneMapped:false}),this.streaks.length)
  private marks=new T.InstancedMesh(new T.CircleGeometry(1,10),
    new T.MeshBasicMaterial({color:0x313336,opacity:.82,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),40)
  private cursor=0
  private lineCursor=0
  private markCursor=0
  private marksPlaced=0
  private seed=917
  constructor(parent:T.Group){
    this.group.name='Forge impact effects';parent.add(this.group)
    // Instancing colour selects a shader variant. Allocate it before the first spark.
    this.sparkMesh.setColorAt(0,white)
    for(const mesh of [this.sparkMesh,this.streakMesh,this.marks]){
      mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.group.add(mesh)
    }
  }
  private noise(){this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0;return this.seed/4294967296}
  burst(at:T.Vector3,amount:number,large=false){
    for(let i=0;i<amount;i++){
      const s=this.sparks[this.cursor++%this.sparks.length]
      s.p.copy(at);s.life=.13+this.noise()*(large?.60:.29);s.size=(large?.048:.027)*(.65+this.noise())
      s.v.set(this.noise()-.5,this.noise()*.85-.12,this.noise()-.5).multiplyScalar(large?7:4)
    }
  }
  tracer(from:T.Vector3,to:T.Vector3){
    const line=this.streaks[this.lineCursor++%this.streaks.length]
    line.a.copy(from);line.b.copy(to);line.life=.044;line.width=.012
  }
  scorch(at:T.Vector3,normal:T.Vector3){
    const i=this.markCursor++%this.marks.instanceMatrix.count
    rotation.setFromUnitVectors(offset.set(0,0,1),normal)
    scale.setScalar(.047+this.noise()*.025)
    this.marks.setMatrixAt(i,matrix.compose(offset.copy(at).addScaledVector(normal,.003),rotation,scale))
    this.marks.count=Math.min(++this.marksPlaced,this.marks.instanceMatrix.count);this.marks.instanceMatrix.needsUpdate=true
  }
  update(dt:number){
    let count=0
    for(const s of this.sparks){
      s.life-=dt;if(s.life<=0)continue
      s.v.y-=4*dt;s.p.addScaledVector(s.v,dt)
      rotation.setFromUnitVectors(axis,offset.copy(s.v).normalize())
      scale.set(s.size,s.size*(1.9+Math.min(2,s.v.length()*.5)),s.size)
      this.sparkMesh.setMatrixAt(count,matrix.compose(s.p,rotation,scale))
      this.sparkMesh.setColorAt(count,count%5===0?mint:s.life>.19?white:amber);count++
    }
    this.sparkMesh.count=count
    if(count){this.sparkMesh.instanceMatrix.needsUpdate=true;this.sparkMesh.instanceColor!.needsUpdate=true}
    count=0
    for(const line of this.streaks){
      line.life-=dt;if(line.life<=0)continue
      offset.subVectors(line.b,line.a)
      scale.set(line.width,offset.length(),line.width)
      rotation.setFromUnitVectors(axis,offset.normalize())
      this.streakMesh.setMatrixAt(count++,matrix.compose(offset.copy(line.a).lerp(line.b,.5),rotation,scale))
    }
    this.streakMesh.count=count;if(count)this.streakMesh.instanceMatrix.needsUpdate=true
  }
  dispose(){
    this.group.removeFromParent()
    for(const mesh of [this.sparkMesh,this.streakMesh,this.marks]){mesh.dispose();mesh.geometry.dispose();mesh.material.dispose()}
  }
}
