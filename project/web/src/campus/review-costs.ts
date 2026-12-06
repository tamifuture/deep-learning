import type { Camera, Object3D, Scene, WebGLRenderer } from 'three'
import { Vector2 } from 'three'

// Only loaded on an explicitly requested fixed QA camera. Sweep scene passes
// independently of display refresh, finish each short batch with a 1px read.
export function measureRenderCosts(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
  const gl = renderer.getContext()
  const pixel = new Uint8Array(4)
  const size = renderer.getSize(new Vector2())
  const passes = ['full', 'frozenReflections', 'halfDimensions'] as const
  const names: string[] = []
  const reflective: {object:Object3D; update:Object3D['onBeforeRender']}[] = []
  scene.traverse(object => {
    if ('isReflector' in object && object.isReflector) {
      names.push(object.name)
      reflective.push({object,update:object.onBeforeRender})
    }
  })
  type Sample = { elapsedPerFrameMs:number; submitPerFrameMs:number; calls:number; triangles:number }
  const rounds: Record<(typeof passes)[number], Sample[]> = {full:[],frozenReflections:[],halfDimensions:[]}
  const read = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  try {
    // Rotate the condition order across rounds to reduce warm-cache and boost-clock bias.
    for (let i=0;i<6;i++) for (let j=0;j<passes.length;j++) {
      const pass = passes[(i+j)%passes.length]
      const scale = pass==='halfDimensions' ? .5 : 1
      renderer.setSize(size.x*scale,size.y*scale,false)
      reflective.forEach(({object,update}) => {object.onBeforeRender=pass==='frozenReflections' ? ()=>{} : update})
      for(let warm=0;warm<2;warm++) renderer.render(scene,camera)
      read()
      const start=performance.now()
      const count=6
      for(let k=0;k<count;k++) {
        renderer.info.reset()
        renderer.render(scene,camera)
      }
      const submitted=performance.now()
      read()
      const elapsed=performance.now()-start
      rounds[pass].push({elapsedPerFrameMs:+(elapsed/count).toFixed(3),
        submitPerFrameMs:+((submitted-start)/count).toFixed(3),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles})
    }
  } finally {
    renderer.setSize(size.x,size.y,false)
    reflective.forEach(({object,update}) => {object.onBeforeRender=update})
  }
  return {batchFrames:6,reflectionObjects:names,rounds}
}
