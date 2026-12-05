import { Vector3 } from 'three'
import photographedSun from './surfaces/rain-break-sun.json' with {type:'json'}

// Registered against the photo, in the same coordinates as the display sky
// and both the diffuse and specular convolutions of the Radiance source.
export const sunsetDirection=new Vector3().fromArray(photographedSun).normalize()
export const duskSunColor=0xffcc96
export const duskSunIntensity=1.63
