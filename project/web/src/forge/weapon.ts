import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
export { createSounds } from './sound.ts'

export type WeaponFrame = {
  ads: boolean
  sprint: boolean
  speed: number
  reload: number
  shots: number
  time: number
  lookX: number
  lookY: number
}

const effectColor = 0x72d9e8

function radial(smoke: boolean) {
  const canvas = document.createElement('canvas'), side = 128
  canvas.width = canvas.height = side
  const ctx = canvas.getContext('2d')!
  if (smoke) {
    for (let i = 0; i < 13; i++) {
      const angle = i * 2.39996, r = 8 + 2 * i, x = 64 + Math.cos(angle) * r, y = 64 + Math.sin(angle) * r
      const g = ctx.createRadialGradient(x, y, 0, x, y, 27 + i % 4)
      g.addColorStop(0, 'rgba(218,228,224,.33)')
      g.addColorStop(1, 'rgba(146,156,160,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, side, side)
    }
  } else {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 62)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(.13, 'rgba(255,255,255,.98)')
    g.addColorStop(.30, 'rgba(255,255,255,.72)')
    g.addColorStop(.60, 'rgba(255,255,255,.20)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, side, side)
    ctx.translate(64, 64)
    for (let i = 0; i < 7; i++) {
      ctx.rotate(.897)
      ctx.beginPath()
      ctx.moveTo(-5, 0)
      ctx.lineTo(0, 39 + (i % 3) * 9)
      ctx.lineTo(5, 0)
      ctx.fillStyle = 'rgba(255,198,115,.72)'
      ctx.fill()
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

export async function createWeapon(renderer: T.WebGLRenderer, world: T.Scene) {
  const loader = new GLTFLoader()
  const asset = await loader.loadAsync(import.meta.env.BASE_URL + 'models/forge/viewmodel.glb')
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(51, 16 / 9, .012, 4)
  const rig = new T.Group(), model = asset.scene
  model.name = 'R24_ViewModel_Runtime'
  model.scale.setScalar(.86)
  rig.add(model)
  scene.add(rig)

  function hook<T extends T.Object3D = T.Object3D>(name: string) {
    const object = model.getObjectByName(name)
    if (!object) throw new Error('R-24 viewmodel is missing its ' + name + ' hook')
    return object as T
  }
  const outlet = hook('Muzzle'), optic = hook('AimPoint'), ejection = hook('EjectionPort')
  const magazine = hook('Magazine'), charging = hook('ChargingHandle'), bolt = hook('Bolt'), trigger = hook('Trigger')
  const magazineRest = magazine.position.clone(), chargingRest = charging.position.clone(), boltRest = bolt.position.clone()
  const triggerRest = trigger.rotation.x
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  model.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    node.frustumCulled = false
    for (const material of new Set(Array.isArray(node.material) ? node.material : [node.material])) {
      if (!(material instanceof T.MeshStandardMaterial)) continue
      for (const map of [material.map, material.aoMap, material.roughnessMap, material.metalnessMap, material.normalMap]) {
        if (map) map.anisotropy = aniso
      }
      if (material.aoMap) material.aoMapIntensity = 1.0
      if (material.transparent) material.depthWrite = false
    }
  })

  let reflectionProbe: T.WebGLRenderTarget | undefined
  if (world.environment) scene.environment = world.environment
  else {
    const studio = new RoomEnvironment(), generator = new T.PMREMGenerator(renderer)
    try {
      reflectionProbe = generator.fromScene(studio, .08, .1, 48, { size: 64 })
      scene.environment = reflectionProbe.texture
    } finally {
      studio.dispose()
      generator.dispose()
    }
  }
  const bounce = new T.HemisphereLight(0xd3e0f4, 0xb9ac9b, 1)
  const warm = new T.DirectionalLight(0xffdeb2, 1)
  const cool = new T.DirectionalLight(0xcbdae3, .42)
  const sun = world.children.find((o): o is T.DirectionalLight => o instanceof T.DirectionalLight)
  const sky = world.children.find((o): o is T.HemisphereLight => o instanceof T.HemisphereLight)
  const fromSun = new T.Vector3(-1, .33, -.36).normalize(), invView = new T.Quaternion(), coolSky = new T.Color(0xbfd2e4)
  // A weak neutral ambient keeps shadowed faces readable without adding a
  // direction that would paste a rim on the silhouette.
  const ambient = new T.AmbientLight(0xb9c6d6, .34)
  scene.add(bounce, ambient)
  const light = new T.PointLight(effectColor, 0, 1.8, 2)
  scene.add(warm, cool, light)

  /**
   * The view model used to reflect a neutral studio even in the middle of the
   * classroom, because the campus scene carries no `environment`. Capture the
   * real surroundings from the player's eye, one cube face per frame, and use
   * that as the reflection. Only re-captured on a room/light change or after
   * walking a few metres, so the cost never lands inside a fight.
   */
  const skyCube = new T.WebGLCubeRenderTarget(48, { type: T.HalfFloatType, generateMipmaps: false })
  const skyCamera = new T.CubeCamera(.2, 120, skyCube)
  const skyPmrem = new T.PMREMGenerator(renderer)
  const skyOrigin = new T.Vector3(0, 0, 0), skyEye = new T.Vector3()
  let skyTarget: T.WebGLRenderTarget | undefined, skyFace = 6, skyLux = -1, skyCaptured = false, skyStamp = -1e9
  function captureSky(eye: T.PerspectiveCamera, exposure: number) {
    if (skyFace < 6 || performance.now() - skyStamp < 2500) return
    eye.getWorldPosition(skyEye)
    // The reflection only has to follow the place: a new room, or a new patch
    // of campus. Standing still never re-captures.
    if (skyCaptured && skyEye.distanceTo(skyOrigin) < 20 && Math.abs(exposure - skyLux) < .18) return
    skyOrigin.copy(skyEye)
    skyLux = exposure
    skyFace = 0
  }
  function stepSky() {
    if (skyFace >= 6) return
    const face = skyCamera.children[skyFace] as T.PerspectiveCamera
    skyCamera.position.copy(skyOrigin)
    skyCamera.updateMatrixWorld(true)
    face.updateMatrixWorld(true)
    const target = renderer.getRenderTarget(), clear = renderer.autoClear
    try {
      renderer.autoClear = true
      renderer.setRenderTarget(skyCube, skyFace)
      renderer.render(world, face)
    } finally {
      renderer.setRenderTarget(target)
      renderer.autoClear = clear
    }
    if (++skyFace < 6) return
    const next = skyPmrem.fromCubemap(skyCube.texture)
    scene.environment = next.texture
    skyTarget?.dispose()
    skyTarget = next
    reflectionProbe?.dispose()
    reflectionProbe = undefined
    skyCaptured = true
    skyStamp = performance.now()
  }

  const flashMat = new T.SpriteMaterial({
    map: radial(false), color: effectColor, transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, toneMapped: false,
  })
  const flash = new T.Sprite(flashMat)
  flash.visible = false
  scene.add(flash)
  const vapor = radial(true)
  const smoke = Array.from({ length: 14 }, () => {
    const material = new T.SpriteMaterial({ map: vapor, transparent: true, depthWrite: false, color: 0xc5d2df, opacity: 0 })
    const sprite = new T.Sprite(material)
    sprite.visible = false
    scene.add(sprite)
    return { sprite, material, age: 1, vx: 0, vy: 0 }
  })
  const shellGeometry = new T.CylinderGeometry(.0042, .0036, .032, 12)
  const shellMaterial = new T.MeshStandardMaterial({ color: 0x8a7350, metalness: .82, roughness: .34 })
  const casings = Array.from({ length: 14 }, () => {
    const mesh = new T.Mesh(shellGeometry, shellMaterial)
    mesh.visible = false
    scene.add(mesh)
    return { mesh, velocity: new T.Vector3(), age: 1, spin: 0 }
  })

  let lastShots = 0, heat = 0, kick = 0, focus = 0, running = 0, gait = 0, phase = 0, particle = 0
  let lagX = 0, lagY = 0, flashAge = 1, retract = 0, lux = 1
  const muzzle = new T.Vector3(), sightPoint = new T.Vector3(), size = new T.Vector2()

  function emit() {
    outlet.getWorldPosition(muzzle)
    flash.position.copy(muzzle)
    flash.scale.setScalar(.14)
    flashMat.rotation = Math.random() * Math.PI
    flashAge = 0
    light.position.copy(muzzle)
    const p = smoke[particle % smoke.length]
    p.age = 0
    p.sprite.position.copy(muzzle)
    p.material.rotation = Math.random() * Math.PI
    p.vx = (Math.random() - .5) * .075
    p.vy = .12 + Math.random() * .09
    const c = casings[particle % casings.length]
    c.age = 0
    ejection.getWorldPosition(c.mesh.position)
    c.velocity.set(.59 + Math.random() * .32, .47 + Math.random() * .36, .12 + Math.random() * .1)
    c.mesh.rotation.set(.55, Math.random(), .78)
    c.spin = 6 + Math.random() * 8
    particle++
  }

  function update(dt: number, s: WeaponFrame, eye: T.PerspectiveCamera, clearance: number, lightExposure = 1) {
    dt = Math.min(.12, Math.max(0, dt))
    lux = T.MathUtils.damp(lux, Math.min(1.15, Math.max(.30, lightExposure)), 5, dt)
    captureSky(eye, lux)
    stepSky()
    if (sun) {
      fromSun.subVectors(sun.position, sun.target.position).normalize()
      warm.color.copy(sun.color)
    }
    if (sky) {
      bounce.color.copy(sky.color)
      bounce.groundColor.copy(sky.groundColor)
      // The scene hemisphere is warm at dusk; copying it into the "cool" fill
      // left every weapon face with a brown cast. Blend the real ground colour
      // toward the dusk sky so the shadow side reads as graphite.
      cool.color.copy(sky.groundColor).lerp(coolSky, .55)
    }
    // Balance the view-model rig against the captured surroundings: the sun
    // supplies direction, a soft frontal fill keeps the camera-facing side
    // readable, and the capture supplies the reflection. A narrow rim would
    // paste an outline on the silhouette, so the fill stays broad and low.
    ambient.intensity = .22 + .10 * lux
    warm.intensity = (sun?.intensity ?? 1.63) * lux
    cool.intensity = .55 + .24 * (1 - lux)
    bounce.intensity = .50 + .26 * lux
    scene.environmentIntensity = (world.environment ? world.environmentIntensity : 1) * (.95 + .40 * lux)
    invView.copy(eye.quaternion).invert()
    warm.position.copy(fromSun).applyQuaternion(invView)
    cool.position.set(-.25, .55, .80).normalize().applyQuaternion(invView)
    bounce.position.set(0, 1, 0).applyQuaternion(invView)
    // The reflection follows the eye, so turning the camera sweeps the sky and
    // the arcade across the shell instead of pinning one highlight in place.
    scene.environmentRotation.setFromQuaternion(invView)
    retract = T.MathUtils.damp(retract, T.MathUtils.clamp((.83 - clearance) / .50, 0, 1), 16, dt)
    renderer.getSize(size)
    const aspect = size.x / Math.max(1, size.y)
    if (cam.aspect !== aspect) {
      cam.aspect = aspect
      cam.updateProjectionMatrix()
    }

    const fresh = s.shots > lastShots
    if (fresh) {
      kick = Math.min(kick + .64, 1.35)
      heat = Math.min(1, heat + .30)
    }
    lastShots = s.shots
    kick *= Math.exp(-dt * 15)
    heat *= Math.exp(-dt * 4)
    const reload = T.MathUtils.clamp(s.reload, 0, 1)
    focus = T.MathUtils.damp(focus, Number(s.ads && !s.sprint && reload === 0), 14, dt)
    running = T.MathUtils.damp(running, Number(s.sprint), 9, dt)
    gait = T.MathUtils.damp(gait, Math.min(1, s.speed / 2.5), 10, dt)
    phase += dt * (s.sprint ? 11 : 7.2) * gait
    lagX = T.MathUtils.damp(lagX, T.MathUtils.clamp(s.lookX, -25, 25) * .0018, 12, dt)
    lagY = T.MathUtils.damp(lagY, T.MathUtils.clamp(s.lookY, -25, 25) * .0013, 12, dt)

    const service = Math.sin(reload * Math.PI), sway = (1 - focus * .92) * gait
    const hipX = .190 * Math.min(1, aspect / 1.5)
    rig.position.set(
      hipX * (1 - focus) + Math.sin(phase) * .005 * sway - lagX * .05,
      T.MathUtils.lerp(-.205, -.218, focus) + Math.sin(s.time * 1.77) * .0017
        + Math.cos(phase * 2) * .004 * sway - .055 * running + .050 * service + kick * .007,
      -.57 + retract * .10 + focus * .04 + kick * .028 + running * .05,
    )
    rig.rotation.set(
      (.075 + lagY) * (1 - focus) - retract * .52 + kick * .055 - running * .18 + service * .17,
      (.160 + lagX) * (1 - focus) + running * .28 + service * .31,
      -.055 * (1 - focus) + Math.sin(phase) * .012 * sway - running * .15 - service * .28,
    )

    // One physical magazine follows the same 0..1 clock as the HUD and ammo lock.
    const drop = reload < .5
      ? T.MathUtils.smoothstep(reload, .08, .45)
      : 1 - T.MathUtils.smoothstep(reload, .55, .86)
    magazine.position.copy(magazineRest)
    magazine.position.y -= .205 * drop
    magazine.position.x -= .045 * service
    magazine.rotation.z = .25 * service
    magazine.visible = reload < .47 || reload > .55
    const rack = Math.sin(T.MathUtils.smoothstep(reload, .74, .97) * Math.PI)
    charging.position.copy(chargingRest)
    charging.position.z += .046 * rack
    bolt.position.copy(boltRest)
    bolt.position.z += .034 * rack + .024 * kick
    trigger.rotation.x = triggerRest - .24 * Math.min(1, kick * 2.5)

    if (focus > .01 && retract < .45) {
      optic.getWorldPosition(sightPoint)
      const alignment = T.MathUtils.smoothstep(focus, .28, .99) * (1 - T.MathUtils.smoothstep(retract, .1, .45))
      rig.position.x -= sightPoint.x * alignment
      rig.position.y -= sightPoint.y * alignment
    }
    rig.updateMatrixWorld(true)
    if (fresh) emit()
    flashAge += fresh ? 0 : dt
    if (flashAge < .059) {
      outlet.getWorldPosition(flash.position)
      light.position.copy(flash.position)
    }
    flash.visible = flashAge < .059
    flashMat.opacity = Math.max(0, 1 - flashAge / .059)
    light.intensity = flash.visible ? .42 * flashMat.opacity : 0
    for (const p of smoke) {
      p.age += dt
      p.sprite.visible = p.age < .48
      if (!p.sprite.visible) continue
      p.sprite.position.x += p.vx * dt
      p.sprite.position.y += p.vy * dt
      p.sprite.position.z -= .11 * dt
      p.material.opacity = .29 * (1 - p.age / .48)
      p.sprite.scale.setScalar(.035 + p.age * .3)
    }
    for (const c of casings) {
      c.age += dt
      c.mesh.visible = c.age < .57
      if (!c.mesh.visible) continue
      c.velocity.y -= dt * 2.75
      c.mesh.position.addScaledVector(c.velocity, dt)
      c.mesh.rotation.z += dt * c.spin
      c.mesh.rotation.x += dt * c.spin * .65
    }
  }

  /** Place world-space effects at the same screen pixel as the rendered barrel. */
  function muzzleWorld(mainCamera: T.PerspectiveCamera, out: T.Vector3) {
    outlet.getWorldPosition(out)
    const depth = Math.max(mainCamera.near * 1.025, -out.z)
    out.project(cam)
    out.z = .5
    out.applyMatrix4(mainCamera.projectionMatrixInverse)
    out.multiplyScalar(-depth / out.z)
    return mainCamera.localToWorld(out)
  }

  function draw() {
    const clear = renderer.autoClear
    try {
      renderer.autoClear = false
      renderer.clearDepth()
      renderer.render(scene, cam)
    } finally {
      renderer.autoClear = clear
    }
  }

  async function warmup() {
    const textures = new Set<T.Texture>()
    scene.traverse(object => {
      if (!(object instanceof T.Mesh || object instanceof T.Sprite)) return
      for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
        for (const value of Object.values(mat)) if (value instanceof T.Texture) textures.add(value)
      }
    })
    await Promise.all([...textures].map(async texture => {
      const image = texture.source.data
      if (image instanceof HTMLImageElement) await image.decode()
      renderer.initTexture(texture)
    }))
    const effects = [flash, ...smoke.map(p => p.sprite), casings[0].mesh]
    const before = effects.map(object => ({ visible: object.visible, position: object.position.clone() }))
    const rigPosition = rig.position.clone(), modelVisible = model.visible, magazineVisible = magazine.visible
    try {
      rig.position.set(0, 0, -1)
      model.visible = true
      magazine.visible = true
      for (const object of effects) {
        object.visible = true
        object.position.set(0, 0, -.45)
      }
      await renderer.compileAsync(scene, cam)
      draw()
    } finally {
      rig.position.copy(rigPosition)
      model.visible = modelVisible
      magazine.visible = magazineVisible
      effects.forEach((object, i) => {
        object.position.copy(before[i].position)
        object.visible = before[i].visible
      })
      scene.updateMatrixWorld(true)
    }
  }

  function dispose() {
    const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>([shellMaterial]), textures = new Set<T.Texture>()
    scene.traverse(object => {
      if (object instanceof T.Mesh) geometries.add(object.geometry)
      if (object instanceof T.Mesh || object instanceof T.Sprite) {
        for (const mat of Array.isArray(object.material) ? object.material : [object.material]) materials.add(mat)
      }
    })
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof T.Texture) textures.add(value)
      material.dispose()
    }
    for (const geometry of geometries) geometry.dispose()
    for (const texture of textures) texture.dispose()
    reflectionProbe?.dispose()
    skyTarget?.dispose()
    skyCube.dispose()
    skyPmrem.dispose()
  }

  function status() {
    const aim = optic.getWorldPosition(new T.Vector3()).project(cam)
    return {
      focus,
      retract,
      magazineDrop: magazineRest.y - magazine.position.y,
      aimCentre: [aim.x, aim.y],
    }
  }

  return { update, draw, dispose, muzzleWorld, warmup, status }
}
