import type { SitePoint } from './site-plan.ts'

export const streetLampRadiance=6.8
// 3400 K Planckian-locus approximation gives CIE 1931 xy (.41101,.39364).
// Convert xyY (Y=1) to XYZ, then to linear sRGB using the D65 matrix.
// Normalising the largest component gives (1,.55325,.23686), encoded below
// as IEC sRGB for THREE.Color.setHex. Photometry is controlled separately.
export const streetLampCct=3400
const warmWhite=0xffc486

export interface StreetLamp {
  id:string
  zone:string
  pole:SitePoint
  emitter:readonly [x:number,y:number,z:number]
  length:number
  width:number
  axis:SitePoint
  color:number
  form:'road'|'court'|'path'
  baseY:number
  candela:number
  reach:number
}

// Physical sizes, offsets and photometry are modelling choices, not survey
// data. The high fixture borrows the silhouette in C026/C034 and C126–129.
const fixtures={
  road:{height:5.32,arm:1.14,length:1.06,width:.36,candela:124,reach:19},
  court:{height:4.30,arm:.77,length:.78,width:.29,candela:64,reach:15},
  path:{height:3.35,arm:.54,length:.57,width:.23,candela:38,reach:12},
}
function lamp(zone:string,id:string,form:StreetLamp['form'],x:number,z:number,dx:number,dz:number,baseY=0):StreetLamp {
  const p=fixtures[form],direction=Math.hypot(dx,dz)
  dx/=direction;dz/=direction
  return {id,zone,form,pole:[x,z],emitter:[x+p.arm*dx,baseY+p.height,z+p.arm*dz],
    length:p.length,width:p.width,axis:[dx,dz],color:warmWhite,baseY,candela:p.candela,reach:p.reach}
}

export const streetLightLayout:readonly StreetLamp[]=[
  // V003 C048–054 supports the projecting fixtures; their stations are estimated.
  lamp('dorm-walk','dorm-walk-east','path',187.8,-279.8,0,1),
  lamp('dorm-walk','dorm-walk-west','path',143.2,-270.6,0,-1),
  lamp('dorm-walk','dorm-walk-link','court',112.7,-289.5,1,0),
  ...[[213.1,-44],[213.6,-97],[214,-149],[214.2,-214],[201.9,-167]].map(([x,z],i)=>
    lamp('sports-west','sports-west-'+(i+1),'road',x,z,i===4?1:-1,0)),
  // Retain the eight established locations on the forecourt and flag plaza.
  ...[-1,1].flatMap(side=>[29,71,111,157].map(z=>
    lamp('zhuoyue-front',`plaza-${side<0?'west':'east'}-${z}`,'court',side*(z===29?37:20),z,-side,0))),
  lamp('zhuoyue-front','front-west-entry','court',-24.8,14.2,1,.25),
  lamp('zhuoyue-front','front-east-entry','court',25.6,14.1,-1,.25),
  // The rear passage still opens freely to the road, garden fork and dining
  // court. The last two poles stand on the 0.54 m raised courtyard pavement.
  lamp('zhuoyue-rear','rear-west-apron','court',-14.6,-40.9,1,-.20),
  lamp('zhuoyue-rear','rear-east-apron','court',17.5,-49.6,-1,.25),
  lamp('zhuoyue-rear','rear-garden-north','path',-1.0,-101.7,1,0),
  lamp('zhuoyue-rear','rear-garden-south','path',7.0,-82.6,-1,0),
  lamp('zhuoyue-rear','rear-west-walk','path',-5.8,-146.5,1,0,.54),
  lamp('zhuoyue-rear','rear-east-walk','path',12.1,-178.1,-1,0,.54),
  // M004 transverse road 1263691257. Stand on the outer verge, with the
  // optic facing the road; leave junctions, the flag axis and crossings clear.
  ...[-205.4,-168.3,-128.3,-87.8,-54.6,-16.4,24.6,68.8,105.6,142.8,180.8].map((x,i)=>{
    const side=i%2?1:-1
    return lamp('crossroad','crossroad-'+(i+1),'road',x,52.4+side*5.40,0,-side)
  }),
  ...[[-73.3,-73.6,1],[-21.4,-62.5,-1],[23.3,-73.4,1],[72.8,-62.3,-1]].map(([x,z,dz],i)=>
    lamp('rear-road','rear-road-'+(i+1),'road',x,z,0,dz)),
  lamp('library-front','library-north-walk','path',-147.0,74.5,1,0),
  lamp('library-front','library-northeast','path',-101.8,83.7,-1,0),
  lamp('library-front','library-entrance-north','court',-99.0,106.2,-1,.25),
  lamp('library-front','library-entrance-south','court',-99.3,131.1,-1,-.25),
  // Garden sides of ways 1263980818/816/817 and the junction with 819.
  ...[[-216.2,65.6,1,0],[-230.8,81.2,.6,.8],[-251.1,110.8,1,0],
    [-232.0,152.6,.7,-.7],[-216.2,176.8,1,0]].map(([x,z,dx,dz],i)=>
    lamp('library-arc','library-arc-'+(i+1),'path',x,z,dx,dz)),
  // Western pavement of the plaza street (1263691277), branching to the
  // library and the transport block. Keep the C121 lawn-stone axis open.
  ...[76.4,101.6,139.3,170.8,203.5,237.6,274.9,309.4,334.6,369.2,398.4].map((z,i)=>
    lamp('academic-road','academic-road-'+(i+1),'road',-51.9-.0022*(z-76.4),z,1,0)),
  lamp('transport-front','transport-entrance-north','court',-61.1,247.4,-1,.25),
  lamp('transport-front','transport-entrance-south','court',-60.3,293.8,-1,-.25),
  // C136/144/147/153 register road-edge arms and tilted panels. Absolute
  // stations, street-lamp optics and the low lights at the doors are estimates.
  ...[-27.0,13.8,44.8,84.8,124.1,161.5].map((x,i)=>
    lamp('science-north','science-north-'+(i+1),'road',x,i%2?417.35:406.06,0,i%2?-1:1)),
  ...[426.0,461.8,502.6,535.4,567.9,590.3].map((z,i)=>
    lamp('science-west','science-west-'+(i+1),'road',56.75,z,-1,0)),
  ...[473.0,509.0,535.8,575.0].map((z,i)=>
    lamp('science-west','science-boulevard-'+(i+1),'road',22.43,z,-1,0)),
  lamp('science-east','science-east-1','road',192.72,442,1,0),
  ...[480.5,519.9,553.2].map((z,i)=>
    lamp('science-east','science-east-'+(i+2),'road',192.72-.0107*(z-442),z,1,0)),
  ...[77.4,113.0,151.5,186.4,219.0,268.6,307.4,349.5,383.2,421.4,455.0].map((x,i)=>
    lamp('science-south',x===307.4?'science-south-water':'science-south-'+(i+1),'road',
      x,607.55,0,-1)),
  lamp('science-west','science-north-door','path',63.15,439.75,1,0),
  lamp('science-west','science-south-door','path',63.15,580.3,1,0),
]
