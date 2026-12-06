import { insidePassage, type Room } from './interior-layout.ts'
import { createSounds, type ForgeCue } from '../forge/sound.ts'

// Relative levels for a light shower. The filter follows shelter continuously;
// camera and rainfall share the same roof test, including when looking out a window.
export function rainAmbience() {
  let context: AudioContext | undefined
  let source: AudioBufferSourceNode | undefined
  let started = false
  let effects: GainNode | undefined
  let sounds: ReturnType<typeof createSounds> | undefined
  let actionNoise: AudioBuffer | undefined
  let lastCue: 'jump'|'land' | null = null, lastSurface = '', cueCount = 0
  let rainLevel: GainNode | undefined, canopyFilter: BiquadFilterNode | undefined
  let roomTone: GainNode | undefined, analyser: AnalyserNode | undefined
  let muted = false, playing = false, lastReading = -1, lastRms = 0
  let suspendTimer = 0
  let rain = .07, lowpass = 5600, interior = 0
  const samples = new Float32Array(512)
  function makeGraph() {
    if (context || !window.AudioContext) return
    context = new AudioContext()
    const rate = context.sampleRate, n = Math.floor(rate * 6.3)
    const buffer = context.createBuffer(2, n, rate)
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel)
      let state = 21971 + 853*channel, low = 0, mid = 0
      // Two independently seeded channels prevent a mono hiss. Fixed-length
      // circular blending keeps the loop seam below the noise floor.
      for (let i = 0; i < n; i++) {
        state = (Math.imul(1664525,state)+1013904223) >>> 0
        const white = state / 2147483648 - 1
        low = .979*low + .11*white
        mid = .83*mid + .22*white
        data[i] = (low*.68 + mid*.54 + white*.17) * (.90 + .10*Math.sin(2*Math.PI*i/n*3 + channel))
      }
      for (let i = 0; i < 96; i++) {
        const t = i/96
        data[n-96+i] = (1-t)*data[n-96+i]+t*data[i]
      }
    }
    source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.loopStart = 96/rate
    const distances = context.createBiquadFilter()
    distances.type = 'highpass'; distances.frequency.value = 90
    canopyFilter = context.createBiquadFilter()
    canopyFilter.type = 'lowpass'; canopyFilter.Q.value = .45
    rainLevel = context.createGain()
    rainLevel.gain.value = 0
    const air = context.createBiquadFilter()
    air.type = 'bandpass'; air.frequency.value = 175; air.Q.value = .8
    roomTone = context.createGain()
    roomTone.gain.value = 0
    analyser = context.createAnalyser()
    analyser.fftSize = samples.length
    source.connect(distances).connect(canopyFilter).connect(rainLevel).connect(analyser)
    source.connect(air).connect(roomTone).connect(analyser)
    analyser.connect(context.destination)
    effects=context.createGain()
    effects.connect(context.destination)
    sounds=createSounds(context,effects)
    actionNoise=context.createBuffer(1,Math.ceil(rate*.38),rate)
    const grain=actionNoise.getChannelData(0)
    let seed=7079
    for(let i=0;i<grain.length;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      grain[i]=seed/2147483648-1
    }
  }
  function prepare() {
    try {
      makeGraph()
      if (context?.state === 'running') void context.suspend().catch(()=>{})
    } catch { /* The page can still render and walk without an audio device. */ }
  }
  function apply() {
    if (!context || !rainLevel || !canopyFilter || !roomTone) return
    const t = context.currentTime
    rainLevel.gain.setTargetAtTime(playing && !muted ? rain : 0,t,.30)
    canopyFilter.frequency.setTargetAtTime(lowpass,t,.28)
    roomTone.gain.setTargetAtTime(playing && !muted ? interior : 0,t,.32)
  }
  function setPlaying(value: boolean) {
    playing = value
    window.clearTimeout(suspendTimer)
    if (value) {
      try {
        makeGraph()
        if (source && !started) { source.start(); started = true }
      } catch { return } // Audio output may be unavailable on the host.
      // Queue resume after any pending preparation-time suspension, within the user gesture.
      if (context) void context.resume().catch(()=>{})
    }
    if(context && effects)effects.gain.setTargetAtTime(value?1:0,context.currentTime,.009)
    apply()
    if(!value && context?.state==='running')
      suspendTimer=window.setTimeout(()=>{if(!playing) void context?.suspend().catch(()=>{})},2300)
  }
  function update(x:number,z:number,room:Room,sheltered:boolean) {
    const opening = Math.max(0,1 - Math.max(0,Math.min(-z,z+26))/10)
    const nearWindow = Math.max(0,Math.min(1,(z-23)/8))
    let nextRain = .14, nextFilter = 5900, nextTone = 0
    if (sheltered) {
      if (room === 'tunnel' || (room === 'outside' && !insidePassage(x,z))) {
        nextRain = .054 + .055*opening
        nextFilter = 1450 + 1900*opening
      } else {
        nextRain = .022 + .023*nearWindow
        nextFilter = 640 + 860*nearWindow
        nextTone = .016
      }
    }
    if (Math.abs(nextRain-rain)<.0003 && Math.abs(nextFilter-lowpass)<8 && nextTone===interior) return
    rain = nextRain; lowpass = nextFilter; interior = nextTone
    apply()
  }
  function playAction(cue:'jump'|'land',wet:boolean) {
    if(muted || !playing || !context || !effects || !actionNoise)return
    const ctx=context,bus=effects,noise=actionNoise,now=ctx.currentTime
    function sweep(delay:number,duration:number,startHz:number,endHz:number,volume:number,q:number) {
      const at=now+delay,source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),amp=ctx.createGain()
      source.buffer=noise
      filter.type='bandpass';filter.Q.value=q
      filter.frequency.setValueAtTime(startHz,at)
      filter.frequency.exponentialRampToValueAtTime(endHz,at+duration)
      amp.gain.setValueAtTime(.0001,at)
      amp.gain.exponentialRampToValueAtTime(volume,at+duration*.19)
      amp.gain.exponentialRampToValueAtTime(.0001,at+duration)
      source.connect(filter).connect(amp).connect(bus)
      source.onended=()=>{source.disconnect();filter.disconnect();amp.disconnect()}
      source.start(at);source.stop(at+duration+.004)
    }
    if(cue==='land'){
      sweep(0,.14,wet?450:315,wet?130:105,.36,.65)
      sweep(.015,wet?.16:.065,wet?3100:1140,wet?850:470,wet?.115:.1,1.15)
    }else sweep(0,.14,1200,390,.085,1.1)
    lastCue=cue;lastSurface=wet?'wet':'sheltered';cueCount++
  }
  function reading() {
    if (context && analyser && context.currentTime-lastReading>=.16) {
      analyser.getFloatTimeDomainData(samples)
      let power = 0
      for (const v of samples) power += v*v
      lastRms = Math.sqrt(power/samples.length)
      lastReading = context.currentTime
    }
    return {state:context?.state ?? 'idle', muted, playing, rainGain:rain, cutoffHz:Math.round(lowpass), rms:lastRms,lastCue,lastSurface,cueCount}
  }
  function play(cue:ForgeCue,room:Room) {
    if(playing&&!muted)sounds?.play(cue,room==='outside'?1:room==='tunnel'||room==='bridge'?2:0)
  }
  return {prepare,setPlaying,update,playAction,play,reading, get muted(){return muted},setMuted(value:boolean){muted=value;setPlaying(playing)}}
}
