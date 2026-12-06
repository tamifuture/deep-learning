import * as T from 'three'
import { makeDrone, type UnitKind } from './units.ts'
import { BattleFx } from './battle-fx.ts'
import type { ForgeCue } from './sound.ts'

export type ResidentUnit={room:string;kind:UnitKind;x:number;z:number;floor:number;zSway?:number}
export interface WorldCombat {
  cast(from:T.Vector3,dir:T.Vector3,distance:number):number
  normal:T.Vector3
  protectedDistance(from:T.Vector3,dir:T.Vector3,distance:number):number
  blocked(x:number,y:number,z:number,floor:number,radius:number):boolean
}
/** A damageable non-hostile object outside the resident-machine roster. */
export interface NeutralTarget {
  hitTest(from:T.Vector3,dir:T.Vector3,max:number):{id:string;distance:number}|undefined
  /** Apply one shot. Returns true only when this shot destroys the target. */
  hit(id:string,damage:number,point:T.Vector3):boolean
}

type Unit={id:number;spawn:ResidentUnit;art:ReturnType<typeof makeDrone>;p:T.Vector3;hp:number;maxHp:number;contact:T.Mesh;
  timer:number;fall:number;flash:number;phase:'patrol'|'windup'|'recover'|'disabled'}
type Orb={p:T.Vector3;v:T.Vector3;age:number}
const spec={size:30,interval:.115,reload:1.22,damage:18}
const rgb=new T.Color(0xff7e47)
const radius=.55

export class Battle {
  readonly group=new T.Group()
  private readonly units:Unit[]
  private readonly fx=new BattleFx(this.group)
  private readonly bolts=new T.InstancedMesh(new T.SphereGeometry(1,10,7),new T.MeshBasicMaterial({color:0xffd6ac,toneMapped:false}),32)
  private readonly halos=new T.InstancedMesh(new T.SphereGeometry(1,10,7),new T.MeshBasicMaterial({color:rgb,toneMapped:false,
    transparent:true,opacity:.28,depthWrite:false,blending:T.AdditiveBlending}),32)
  private readonly orbs:Orb[]=[]
  private readonly events:ForgeCue[]=[]
  private readonly eye=new T.Vector3()
  private readonly aim=new T.Vector3()
  private readonly ray=new T.Ray()
  private readonly hit=new T.Vector3()
  private readonly raycaster=new T.Raycaster()
  private readonly hitParts:T.Intersection[]=[]
  private readonly direction=new T.Vector3()
  private readonly toPlayer=new T.Vector3()
  private readonly sphere=new T.Sphere()
  private readonly muzzle=new T.Vector3()
  private readonly trail=new T.Vector3()
  private readonly end=new T.Vector3()
  private readonly matrix=new T.Matrix4()
  private readonly q=new T.Quaternion()
  private readonly scale=new T.Vector3()
  private muzzleTransform?: (camera:T.PerspectiveCamera,out:T.Vector3)=>T.Vector3
  private hp=100
  private mag=spec.size
  private loading=0
  private cooldown=0
  private shots=0
  private hits=0
  private kills=0
  private hurtSerial=0
  private enemyShots=0
  private time=0
  private recovery=0
  private room='outside'
  private neutralHits=0
  private readonly world:WorldCombat
  private readonly neutrals:readonly NeutralTarget[]

  constructor(scene:T.Scene,world:WorldCombat,spawns:readonly ResidentUnit[],neutrals:readonly NeutralTarget[]=[]) {
    this.world=world
    this.neutrals=neutrals
    this.group.name='Campus · resident machines'
    scene.add(this.group)
    for(const mesh of [this.bolts,this.halos]){
      mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.group.add(mesh)
    }
    const groundDisk=new T.PlaneGeometry(2.22,1.79).rotateX(-Math.PI/2)
    const softenedContact=new T.ShaderMaterial({transparent:true,depthWrite:false,
      vertexShader:'varying vec2 p; void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec2 p; void main(){float a=1.-smoothstep(.08,1.,dot(p,p));gl_FragColor=vec4(.055,.061,.067,a*a*.39);}'})
    this.units=spawns.map((spawn,id)=>{
      const art=makeDrone(spawn.kind),p=new T.Vector3(spawn.x,spawn.floor+1.68,spawn.z)
      art.root.scale.multiplyScalar(spawn.kind==='warden'?.67:.72)
      art.root.position.copy(p)
      // The campus sun's atlas is static; don't leave a patrol silhouette baked at its initial position.
      art.root.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=false})
      const contact=new T.Mesh(groundDisk,softenedContact)
      contact.position.set(p.x,spawn.floor+.016,p.z)
      this.group.add(art.root,contact)
      const maxHp=spawn.kind==='warden'?90:54
      return {id,spawn,art,p,hp:maxHp,maxHp,contact,timer:.68+id*.56,fall:0,flash:0,phase:'patrol'}
    })
  }
  setMuzzle(fn:(camera:T.PerspectiveCamera,out:T.Vector3)=>T.Vector3){this.muzzleTransform=fn}
  clearance(camera:T.PerspectiveCamera) {
    camera.getWorldDirection(this.aim)
    return this.world.cast(camera.position,this.aim,1.05)
  }
  blocks(x:number,z:number,floor:number){
    return this.units.some(u=>u.hp>0 && Math.abs(u.spawn.floor-floor)<.5 && Math.hypot(u.p.x-x,u.p.z-z)<radius+.28)
  }
  reload(){
    if(this.hp<=0||this.loading>0||this.mag===spec.size)return
    this.loading=spec.reload;this.events.push('reload')
  }
  private strike(from:T.Vector3,dir:T.Vector3) {
    const wall=this.world.cast(from,dir,65)
    let unitDistance=wall, selected:Unit|undefined
    this.ray.set(from,dir);this.raycaster.set(from,dir)
    for(const u of this.units) {
      if(!u.hp || !this.ray.intersectsSphere(this.sphere.set(u.p,1.15)))continue
      u.art.root.updateWorldMatrix(true,true)
      this.raycaster.far=unitDistance
      this.hitParts.length=0
      this.raycaster.intersectObject(u.art.root,true,this.hitParts)
      const part=this.hitParts[0]
      if(part&&part.distance<unitDistance){unitDistance=part.distance;selected=u}
    }
    // Walls still occlude, and each shot resolves exactly the nearest target.
    let distance=unitDistance
    let neutral:{target:NeutralTarget;id:string;distance:number}|undefined
    for(const target of this.neutrals) {
      const hit=target.hitTest(from,dir,distance)
      if(hit&&hit.distance<distance){distance=hit.distance;neutral={target,...hit}}
    }
    this.end.copy(from).addScaledVector(dir,distance)
    if(selected&&(!neutral||unitDistance<=neutral.distance)){
      const u=selected
      u.hp=Math.max(0,u.hp-spec.damage);u.flash=.17
      this.hits++;this.events.push('hit');this.fx.burst(this.end,4)
      if(!u.hp){
        u.phase='disabled';this.kills++;this.events.push('break');this.fx.burst(u.p,23,true)
        if(!this.units.some(other=>other.hp>0&&other.spawn.room===u.spawn.room))this.events.push('win')
      }
    }else if(neutral){
      const destroyed=neutral.target.hit(neutral.id,spec.damage,this.end)
      this.neutralHits++;this.events.push('hit');this.fx.burst(this.end,destroyed?18:4)
      if(destroyed)this.events.push('break')
    }else if(wall<65){
      this.fx.scorch(this.end,this.world.normal);this.fx.burst(this.end,2)
    }
    if(distance>.3){
      this.trail.copy(this.muzzle)
      // Converge a short pulse from the in-view emitter without drawing it through the hit surface.
      this.trail.lerp(this.end,.14)
      this.fx.tracer(this.trail,this.end)
    }
  }
  private fire(camera:T.PerspectiveCamera){
    this.mag--;this.shots++;this.events.push('shot')
    camera.getWorldDirection(this.aim)
    this.muzzle.copy(this.eye).addScaledVector(this.aim,.5)
    this.muzzleTransform?.(camera,this.muzzle)
    this.strike(this.eye,this.aim)
  }
  private updateUnit(u:Unit,dt:number,floor:number){
    const {art,p,spawn}=u
    if(!u.hp){
      if(u.fall>=1.2)return false
      u.fall+=dt
      art.root.position.y=Math.max(spawn.floor+.30,p.y-4.9*u.fall*u.fall)
      art.root.rotation.z=(u.id%2?1:-1)*.76*(1-Math.exp(-u.fall*4.5))
      art.signal.emissiveIntensity=3*Math.exp(-u.fall*7)
      return false
    }
    const t=this.time,phi=u.id*1.87,heavy=spawn.kind==='warden'
    const wantedX=spawn.x+Math.sin(.96*t+phi)*(heavy?.68:.87)
    const wantedZ=spawn.z+Math.cos(.77*t+phi)*.55*(spawn.zSway??1)
    const nx=T.MathUtils.damp(p.x,wantedX,1.8,dt),nz=T.MathUtils.damp(p.z,wantedZ,1.8,dt)
    const fits=(x:number,z:number)=>!this.world.blocked(x,p.y-.40,z,spawn.floor,radius)&&
      (Math.abs(floor-spawn.floor)>.5||Math.hypot(this.eye.x-x,this.eye.z-z)>radius+.38)&&
      !this.units.some(other=>other!==u&&other.hp>0&&other.spawn.floor===spawn.floor&&Math.hypot(other.p.x-x,other.p.z-z)<2*radius)
    if(fits(nx,p.z))p.x=nx
    if(fits(p.x,nz))p.z=nz
    p.y=spawn.floor+(heavy?1.64:1.73)+Math.sin(t*1.85+phi)*(heavy?.09:.145)
    art.root.position.copy(p)
    u.contact.position.set(p.x,spawn.floor+.016,p.z)
    this.toPlayer.subVectors(this.eye,p)
    const distance=this.toPlayer.length()
    const close=Math.abs(floor-spawn.floor)<.5 && this.room===spawn.room && distance<18
    const seen=close && this.world.cast(p,this.toPlayer.normalize(),distance+.015)>=distance-.01
    const alert=seen&&this.hp>0
    const heading=alert?Math.atan2(this.toPlayer.x,this.toPlayer.z):Math.sin(t*.71+phi)*.85+Math.PI
    art.root.rotation.y+=Math.atan2(Math.sin(heading-art.root.rotation.y),Math.cos(heading-art.root.rotation.y))*Math.min(1,dt*5)
    u.timer=alert?u.timer-dt:Math.max(.65,u.timer)
    u.phase=alert?u.timer<.58?'windup':u.timer>1.6?'recover':'patrol':'patrol'
    art.shell.rotation.z=.065*Math.sin(t*1.6+phi)
    art.shell.rotation.x=u.phase==='windup'?-.07:Math.cos(t*1.2+phi)*.037
    art.rotor.rotation.y+=dt*(u.phase==='windup'?9.5:5.2)
    u.flash=Math.max(0,u.flash-dt)
    art.signal.emissiveIntensity=u.flash>0?6:u.phase==='windup'?2.9+1.5*Math.cos(u.timer*19):1.3
    if(alert&&u.timer<=0){
      u.timer=heavy?2.75:2.35
      if(this.orbs.length<this.bolts.instanceMatrix.count){
        this.orbs.push({p:p.clone().addScaledVector(this.toPlayer,.49),v:this.toPlayer.clone().multiplyScalar(heavy?7:8.6),age:0})
        this.enemyShots++;this.events.push('enemy')
      }
    }
    return seen
  }
  private updateOrbs(dt:number) {
    let count=0
    this.sphere.set(this.eye,.38)
    for(const shot of this.orbs) {
      shot.age+=dt
      this.direction.copy(shot.v).normalize()
      const travel=shot.v.length()*dt
      const wall=this.world.cast(shot.p,this.direction,travel+.001)
      const stop=this.world.protectedDistance(shot.p,this.direction,wall)
      this.ray.set(shot.p,this.direction)
      const hit=this.ray.intersectSphere(this.sphere,this.hit)
      if(this.sphere.containsPoint(shot.p)||(hit&&shot.p.distanceTo(hit)<=Math.min(travel,stop))){
        if(this.hp>0){this.hp=Math.max(0,this.hp-12);this.hurtSerial++;this.events.push('hurt')}
        continue
      }
      if(stop<travel||shot.age>3.6)continue
      shot.p.addScaledVector(shot.v,dt)
      this.orbs[count]=shot
      this.bolts.setMatrixAt(count,this.matrix.compose(shot.p,this.q,this.scale.setScalar(.084)))
      this.halos.setMatrixAt(count,this.matrix.compose(shot.p,this.q,this.scale.setScalar(.19+.03*Math.sin(shot.age*25))))
      count++
    }
    this.orbs.length=count;this.bolts.count=this.halos.count=count
    if(count)this.bolts.instanceMatrix.needsUpdate=this.halos.instanceMatrix.needsUpdate=true
  }
  update(dt:number,camera:T.PerspectiveCamera,input:{trigger:boolean;ads:boolean;room:string;floor:number}){
    if(dt<=0)return
    this.room=input.room;this.time+=dt;this.eye.copy(camera.position)
    this.cooldown=Math.max(-dt,this.cooldown-dt)
    if(this.loading>0){
      this.loading=Math.max(0,this.loading-dt)
      if(this.loading===0)this.mag=spec.size
    }
    let danger=false
    for(const u of this.units)if(this.updateUnit(u,dt,input.floor))danger=true
    if(input.trigger && this.hp>0 && this.cooldown<=0 && !this.loading && this.mag>0){
      this.fire(camera);this.cooldown=Math.max(0,spec.interval+this.cooldown)
    }
    this.updateOrbs(dt);this.fx.update(dt)
    if(this.hp===0){
      this.recovery=danger?0:this.recovery+dt
      if(this.recovery>2.8){this.hp=35;this.recovery=0}
    }
  }
  drainEvents(){return this.events.splice(0)}
  status(){
    return {hp:this.hp,mag:this.mag,reserve:'unlimited' as const,capacity:spec.size,
      reload:this.loading>0?1-this.loading/spec.reload+.00001:0,shots:this.shots,hits:this.hits,kills:this.kills,
      hurtSerial:this.hurtSerial,enemyShots:this.enemyShots,neutralHits:this.neutralHits}
  }
  snapshot(){
    return {...this.status(),units:this.units.map(({id,spawn,p,hp,maxHp,phase})=>({id,kind:spawn.kind,room:spawn.room,
      x:p.x,y:p.y,z:p.z,hp,maxHp,phase,alive:hp>0}))}
  }
}
