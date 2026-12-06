type AcousticSpace=0|1|2

export type ForgeCue='shot'|'reload'|'hit'|'hurt'|'break'|'enemy'|'step'|'win'

// Classroom, open air, and the wider covered passage have distinct reflection tails.
const spaces=[
  {tail:.33,stereo:.0035,damping:.42,diffuse:.007,
    taps:[[.026,.27],[.049,-.17],[.087,.12],[.146,-.07],[.204,.04]]},
  {tail:.20,stereo:.0018,damping:.19,diffuse:.005,
    taps:[[.014,.19],[.032,-.13],[.058,.075],[.091,-.04]]},
  {tail:.53,stereo:.0065,damping:.54,diffuse:.008,
    taps:[[.048,.25],[.083,-.18],[.135,.13],[.217,-.085],[.319,.055]]},
] as const
const masterGain=.46

export function chamberImpulse(stage:AcousticSpace,rate:number){
  const space=spaces[stage],length=Math.ceil(space.tail*rate)
  return [0,1].map(ch=>{
    const samples=new Float32Array(length)
    const start=Math.floor((space.taps[0][0]+space.stereo*ch)*rate)
    let seed=937+(stage*2+ch)*193,low=0
    const decay=Math.exp(-6.4/(length-start))
    let envelope=space.diffuse
    for(let i=start;i<length;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      low+=space.damping*(seed/2147483648-1-low)
      samples[i]=low*envelope
      envelope*=decay
    }
    space.taps.forEach(([delay,gain],i)=>{
      const stereoOffset=space.stereo*ch*(i%2===0?1:-.6)
      samples[Math.round((delay+stereoOffset)*rate)]+=gain*(ch===1?.95:1)
    })
    return samples
  })
}

export function createSounds(context:AudioContext, bus:AudioNode){
  const output=context.createGain();output.gain.value=masterGain
  const limit=context.createDynamicsCompressor()
  limit.threshold.value=-13;limit.ratio.value=5;limit.release.value=.105
  output.connect(limit);limit.connect(bus)
  const rooms=([0,1,2] as const).map(id=>{
    const channels=chamberImpulse(id,context.sampleRate)
    const ir=context.createBuffer(2,channels[0].length,context.sampleRate)
    channels.forEach((samples,ch)=>ir.getChannelData(ch).set(samples))
    const room=context.createConvolver()
    room.normalize=false;room.buffer=ir;room.connect(output)
    return room
  })
  const buffers=new Map<ForgeCue,AudioBuffer>()
  const active=new Set<AudioBufferSourceNode>()
  let foot=0

  function sample(cue:ForgeCue,rate:number,ctx:AudioContext){
    const duration=({shot:.34,reload:.83,hit:.14,hurt:.37,break:.64,enemy:.34,step:.18,win:.9})[cue]
    const buffer=ctx.createBuffer(1,Math.ceil(rate*duration),rate)
    const out=buffer.getChannelData(0)
    let seed=47+cue.charCodeAt(0)*73,low=0,previous=0
    const pulse=(t:number,decay:number)=>t>=0?Math.exp(-decay*t):0
    for(let i=0;i<out.length;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      const noise=seed/2147483648-1,t=i/rate
      low+=.16*(noise-low)
      const bright=noise-previous;previous=noise
      const thump=Math.sin(2*Math.PI*(68*t+1.4*(1-Math.exp(-32*t))))
      let s=0
      switch(cue){
        case 'shot':
          s=.62*thump*pulse(t,20)+.72*low*pulse(t,19)+.29*bright*pulse(t,78)
            +.16*Math.sin(2*Math.PI*(285*t+5*(1-Math.exp(-20*t))))*pulse(t,33)
          break
        case 'reload':
          s=(.55*bright+.35*low)*(pulse(t,100)+.45*pulse(t-.22,54)+.96*pulse(t-.56,86))
            +.20*Math.sin(2*Math.PI*(430*t+190*t*t))*(pulse(t-.23,13)+.8*pulse(t-.57,30))
          break
        case 'hit': s=(.25*bright+.32*Math.sin(2*Math.PI*(980*t-520*t*t)))*pulse(t,27);break
        case 'hurt':s=(.3*low+.50*Math.sin(2*Math.PI*(140*t-150*t*t)))*(pulse(t,13)+.46*pulse(t-.13,17));break
        case 'break':s=.94*low*pulse(t,7)+.30*bright*pulse(t,16)+.31*thump*pulse(t,11);break
        case 'enemy':s=.37*Math.sin(2*Math.PI*(270*t+280*t*t))*pulse(t,11)+.28*low*pulse(t,14);break
        case 'step':s=(1.2*low+.26*thump)*pulse(t,27)+.13*bright*pulse(t,64);break
        case 'win':
          for(const [at,f] of [[0,392],[.12,494],[.24,587],[.4,784]])s+=.23*Math.sin(2*Math.PI*f*(t-at))*pulse(t-at,8)
          break
      }
      out[i]=Math.tanh(s*1.5)*Math.min(i/(rate*.0015),1)*Math.min((out.length-i)/(rate*.01),1)
    }
    return buffer
  }
  for(const name of ['shot','reload','hit','hurt','break','enemy','step','win'] as const){
    buffers.set(name,sample(name,context.sampleRate,context))
  }
  function play(cue:ForgeCue,space:AcousticSpace){
    const room=rooms[space]
    if(active.size>40)return
    const sample=buffers.get(cue)
    if(!sample)return
    const src=context.createBufferSource();src.buffer=sample
    const volume=context.createGain()
    volume.gain.value=cue==='step'?.35:cue==='enemy'?.56:cue==='hit'?.5:.83
    if(cue==='step'){foot=1-foot;src.playbackRate.value=foot?.90:1.08}
    if(cue==='shot')src.playbackRate.value=.96+Math.random()*.09
    src.connect(volume);volume.connect(output);volume.connect(room);active.add(src)
    src.onended=()=>{src.disconnect();volume.disconnect();active.delete(src)}
    src.start()
  }
  return {play}
}
