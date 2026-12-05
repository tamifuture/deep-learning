import {filmDefaults,type Imaging} from './cinema.ts'

type RangeKey = Exclude<keyof Imaging,'tone'|'aa'>
const ranges: [RangeKey,string,number,number,number][]=[
  ['exposure','曝光 EV',-2,2,.01],['grade','冷暖分级',0,1,.05],['volume','空气散射',0,1,.05],
  ['bloom','高光扩散',0,.6,.01],['detail','局部细节',0,.6,.01],['vignette','边角衰减',0,.4,.01],['grain','胶片颗粒',0,.5,.01],
]

export function imagingControls(settings:Imaging,update:()=>void,params:URLSearchParams) {
  const dialog=document.querySelector<HTMLDialogElement>('#imaging-menu')!
  const container=document.querySelector<HTMLElement>('#imaging-values')!
  const refresh:(()=>void)[]=[]
  function apply(changes:Partial<Imaging>) {
    const previousAA=settings.aa
    for(const [key,,min,max] of ranges){
      const value=changes[key]
      if(typeof value==='number' && Number.isFinite(value))settings[key]=Math.max(min,Math.min(max,value))
    }
    for(const key of ['tone','aa'] as const)if(typeof changes[key]==='boolean')settings[key]=changes[key]!
    refresh.forEach(fn=>fn())
    if(settings.aa!==previousAA)update()
  }
  for(const [key,label,min,max,step] of ranges){
    const row=document.createElement('label'),text=document.createElement('span'),input=document.createElement('input'),value=document.createElement('output')
    text.textContent=label
    input.type='range';input.min=String(min);input.max=String(max);input.step=String(step)
    input.setAttribute('aria-label',label)
    refresh.push(()=>{input.value=String(settings[key]);value.value=settings[key].toFixed(2)})
    input.addEventListener('input',()=>apply({[key]:input.valueAsNumber}))
    row.append(text,input,value);container.append(row)
  }
  for(const [key,label] of [['tone','胶片色调映射'],['aa','多重采样抗锯齿']] as const){
    const row=document.createElement('label'),input=document.createElement('input')
    input.type='checkbox'
    refresh.push(()=>{input.checked=settings[key]})
    input.addEventListener('change',()=>apply({[key]:input.checked}))
    row.append(input,document.createTextNode(label));container.append(row)
  }
  const ungraded:Partial<Imaging>={grade:0,bloom:0,volume:0,detail:0,vignette:0,grain:0}
  const preset=(name:string)=>apply(name==='linear'?{...ungraded,exposure:0,tone:false}:name==='tone'?{...ungraded,exposure:filmDefaults.exposure,tone:true}:filmDefaults)
  const open=document.querySelector<HTMLButtonElement>('#imaging-open')!
  open.onclick=()=>dialog.showModal()
  document.querySelector<HTMLButtonElement>('#imaging-close')!.onclick=()=>dialog.close()
  document.querySelector<HTMLButtonElement>('#imaging-reset')!.onclick=()=>preset('film')
  preset(params.get('post')??'film')
  if(params.get('volume')==='off')apply({volume:0})
  return {apply,preset,dialog,open}
}
