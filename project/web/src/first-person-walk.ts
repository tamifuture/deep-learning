import { EYE_HEIGHT } from './movement.ts'

/** Local velocities, head clearance and jump height in model metres. */
export class FirstPersonWalk {
  forward = 0
  right = 0
  eye = EYE_HEIGHT
  altitude = 0
  private vertical = 0
  private phase = 0
  bob = 0
  get speed() { return Math.hypot(this.forward,this.right) }

  reset() {
    this.forward = this.right = this.altitude = this.vertical = this.phase = this.bob = 0
    this.eye = EYE_HEIGHT
  }
  jump() {
    if (this.altitude === 0 && this.vertical === 0) this.vertical = 4.6
  }
  advance(dt:number, forward:number, right:number, sprint:boolean, crouch:boolean, clearance:number) {
    const pace = crouch ? 1.25 : sprint ? 4.7 : 2.45
    const scale = pace / Math.max(1,Math.hypot(forward,right))
    const ease = 1 - Math.exp(-dt * (forward || right ? 12 : 18))
    this.forward += (forward*scale-this.forward)*ease
    this.right += (right*scale-this.right)*ease
    const maxEye = Math.max(.35,clearance-.1)
    const desiredEye = Math.min(crouch ? 1.12 : EYE_HEIGHT, maxEye-this.altitude)
    this.eye = Math.min(maxEye,this.eye + (desiredEye-this.eye)*(1-Math.exp(-12*dt)))
    if(this.vertical !== 0 || this.altitude > 0) {
      this.altitude += this.vertical*dt - 8*dt*dt
      this.vertical -= 16*dt
      if(this.altitude > maxEye-this.eye) {
        this.altitude = Math.max(0,maxEye-this.eye)
        this.vertical = Math.min(0,this.vertical)
      }
      if(this.altitude <= 0) this.altitude = this.vertical = 0
    }
    this.phase += this.speed*dt*3.6
    const amplitude = Math.min(this.speed/4.7,1) * (this.altitude ? 0 : .024)
    this.bob = Math.sin(this.phase*2)*amplitude
  }
}
