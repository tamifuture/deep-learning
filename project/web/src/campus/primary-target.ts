import type { WebGLRenderTarget } from 'three'

// The player's HDR view and the neutral calibration canvas both allow mirrors.
// Nested reflection cameras must never start a second reflection.
const playerTargets = new WeakSet<WebGLRenderTarget>()
export function registerPlayerTarget(target: WebGLRenderTarget) {
  playerTargets.add(target)
}
export function isPlayerTarget(target: WebGLRenderTarget | null) {
  return target === null || playerTargets.has(target)
}
