import assert from 'node:assert/strict'
import test from 'node:test'
import * as audio from '../src/forge/sound.ts'

test('the three chamber responses have distinct arrival times, stereo reflections and decaying room tails',()=>{
  assert.equal(typeof audio.chamberImpulse,'function','each stage needs its own room response')
  for(const rate of [44100,48000]){
    const rooms=([0,1,2] as const).map(stage=>audio.chamberImpulse(stage,rate))
    const onset=(a:Float32Array)=>a.findIndex(v=>Math.abs(v)>.02)/rate
    const starts=rooms.map(([l])=>onset(l))
    assert.ok(starts[1]<starts[0] && starts[0]<starts[2])
    assert.ok(rooms[1][0].length<rooms[0][0].length && rooms[0][0].length<rooms[2][0].length)
    for(const [l,r] of rooms){
      assert.notDeepEqual(l,r);assert.equal(l.length,r.length)
      for(const c of [l,r]){
        const first=onset(c)
        assert.ok(first>.010 && first<.075)
        let early=0,late=0,end=0
        for(let i=0;i<c.length;i++){
          const power=c[i]*c[i]
          if(i<c.length*.5)early+=power
          else late+=power
          if(i>c.length*.9)end+=power
        }
        assert.ok(early+late<.30,'reflected energy stays below the dry hit')
        assert.ok(late>0 && late<early*.18 && end<early*.008)
      }
    }
  }
})
