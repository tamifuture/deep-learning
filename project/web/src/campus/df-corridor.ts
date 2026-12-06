import * as THREE from 'three'
import { annexTexture } from './classroom-surfaces.ts'
import { FLOOR_ONE } from './interior-layout.ts'
import { isPlayerTarget } from './primary-target.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// 东附 DF / 西附 XF 一楼走廊共用：抛光水磨石地坪、局部平面反射、原创科研展板与导视牌。
// 两翼各有一段三段同高通道（主廊、玻璃转接廊、教室门外）。每翼一套 8 位反射贴图、
// 投影矩阵与启停状态，贴图只覆盖本翼地坪；换翼时贴图与矩阵在同一次绘制里一起写好。

/** 反射目标的长边像素。超出帧时间预算时先降这一项。 */
export const REFLECTION_LONG_SIDE = 448
/** 相机移动或转向时的刷新间隔（帧）。逐帧绘制会超出帧预算；3 帧约 48 Hz，倒影仍随视角连续移动。 */
export const REFLECTION_REFRESH_FRAMES = 3
/** 上一帧已经错过垂直同步时退让到的间隔（帧）。等帧时间恢复正常再退回 3 帧。 */
export const REFLECTION_SLOW_FRAMES = 10
const REFLECTION_STILL_FRAMES = 8

export type CorridorWingId = 'df' | 'xf'
export interface CorridorWing {
  id: CorridorWingId
  /** 材质与反射批次的名字前缀。 */
  label: string
  /** 三段同高地坪的世界矩形 [minX, minZ, maxX, maxZ]，供可见性判定与反射裁剪使用。 */
  floorRects: readonly (readonly [number, number, number, number])[]
  /** 只有这一盒内的内容参与地坪倒影；盒外对象在反射绘制期间隐藏。 */
  region: { minX: number, maxX: number, minZ: number, maxZ: number, minY: number, maxY: number }
  /** 主相机门控盒：只有站到本翼一楼及其门口附近才值得绘制。 */
  gate: { minX: number, maxX: number, minZ: number, maxZ: number }
}

export const corridorWings: Record<CorridorWingId, CorridorWing> = {
  df: {
    id: 'df', label: 'DF',
    floorRects: [[20, -7, 53.05, -2], [44.15, -2, 53.05, 16], [40.5, 16, 82.8, 20]],
    region: { minX: 13.5, maxX: 85.5, minZ: -11, maxZ: 22, minY: 0.28, maxY: 4.62 },
    gate: { minX: 13, maxX: 90, minZ: -15, maxZ: 27 },
  },
  xf: {
    id: 'xf', label: 'XF',
    floorRects: [[-53.05, -7, -20, -2], [-53.05, -2, -44.15, 16], [-82.8, 16, -40.5, 20]],
    region: { minX: -85.5, maxX: -13.5, minZ: -11, maxZ: 22, minY: 0.28, maxY: 4.62 },
    gate: { minX: -90, maxX: -13, minZ: -15, maxZ: 27 },
  },
}

/** 兼容旧引用：东附走廊的裁剪盒与地坪矩形。 */
export const reflectionRegion = corridorWings.df.region
export const corridorFloorRects = corridorWings.df.floorRects

export function createReflectionUniforms() {
  return {
    corridorReflection: { value: null as THREE.Texture | null },
    corridorReflectionMatrix: { value: new THREE.Matrix4() },
    corridorReflectionOn: { value: 0 },
    corridorReflectionTexel: { value: new THREE.Vector2(1 / REFLECTION_LONG_SIDE, 1 / REFLECTION_LONG_SIDE) },
  }
}
export type CorridorReflectionUniforms = ReturnType<typeof createReflectionUniforms>

function emptyReflectionStats() {
  return {
    serial: 0, frame: 0, ms: 0, calls: 0, triangles: 0, width: 0, height: 0, on: 0,
    prepared: false, baked: 0, bakedTriangles: 0, culled: 0, kept: 0, prepareMs: 0, bakedNames: [] as string[],
  }
}
export type CorridorReflectionStats = ReturnType<typeof emptyReflectionStats>

/** verify 模式读取的反射诊断：两翼分别计数，顶层字段是当前可见走廊的汇总。 */
export const corridorReflectionStats = {
  ...emptyReflectionStats(),
  wing: null as CorridorWingId | null,
  wings: {} as Partial<Record<CorridorWingId, CorridorReflectionStats>>,
}

/** 把两翼的最新状态汇总到顶层字段：serial 与 frame 相加保持单调，其余取当前或最近绘制的一翼。 */
export function publishCorridorReflectionStats() {
  let serial = 0, frame = 0, baked = 0, bakedTriangles = 0, culled = 0, kept = 0, prepareMs = 0
  let prepared = true, active: CorridorReflectionStats | null = null, latest: CorridorReflectionStats | null = null
  let wing: CorridorWingId | null = null
  const names: string[] = []
  for (const [id, stats] of Object.entries(corridorReflectionStats.wings)) {
    if (!stats) continue
    serial += stats.serial
    frame += stats.frame
    baked += stats.baked
    bakedTriangles += stats.bakedTriangles
    culled += stats.culled
    kept += stats.kept
    prepareMs = Math.max(prepareMs, stats.prepareMs)
    prepared = prepared && stats.prepared
    for (const name of stats.bakedNames) names.push(name)
    if (stats.on) { active = stats; wing = id as CorridorWingId }
    if (!latest || stats.serial > latest.serial) latest = stats
  }
  const shown = active ?? latest
  Object.assign(corridorReflectionStats, {
    serial, frame, prepared, baked, bakedTriangles, culled, kept, prepareMs, wing,
    bakedNames: names, on: active ? 1 : 0,
    ms: shown?.ms ?? 0, calls: shown?.calls ?? 0, triangles: shown?.triangles ?? 0,
    width: shown?.width ?? 0, height: shown?.height ?? 0,
  })
}

export interface CorridorReflectionRig {
  wing: CorridorWing
  uniforms: CorridorReflectionUniforms
  stats: CorridorReflectionStats
  target: THREE.WebGLRenderTarget
  targets: THREE.WebGLRenderTarget[]
  prepare(scene: THREE.Scene, skip: readonly THREE.Object3D[], floor: THREE.Object3D,
    statics: readonly THREE.Object3D[]): void
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera,
    floor: THREE.Object3D, hide: readonly THREE.Object3D[]): void
}

/** 暖灰细颗粒抛光水磨石：约 900 毫米分缝，砖面粗糙度 0.23–0.31，缝 0.65–0.80。 */
export function polishedTerrazzo(rig: CorridorReflectionRig) {
  const mat = new THREE.MeshStandardMaterial({
    map: annexTexture('terrazzo'), normalMap: annexTexture('terrazzoNormal'),
    normalScale: new THREE.Vector2(.32, .32), roughness: .27, color: 0xe4dacb,
  })
  mat.name = rig.wing.label + ' 一楼 · 抛光水磨石'
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, rig.uniforms)
    shader.vertexShader = 'varying vec3 corridorP;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      corridorP=(modelMatrix*vec4(transformed,1.)).xyz;
      #include <project_vertex>`)
    shader.fragmentShader = `uniform sampler2D corridorReflection;
      uniform mat4 corridorReflectionMatrix;
      uniform float corridorReflectionOn;
      uniform vec2 corridorReflectionTexel;
      varying vec3 corridorP;
      ` + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 slabGrid=vMapUv*vec2(2./.90,2./.90);
        vec2 seamWidth=max(fwidth(slabGrid),vec2(.0008));
        vec2 seamDist=min(fract(slabGrid),1.-fract(slabGrid));
        vec2 joint=(1.-smoothstep(vec2(.001),vec2(.001)+seamWidth,seamDist))*min(vec2(1.),.003/seamWidth);
        float grout=max(joint.x,joint.y);
        float pour=fract(sin(dot(floor(slabGrid),vec2(31.7,21.1)))*823.31);
        diffuseColor.rgb*=(.965+.06*pour)*(1.-.24*grout);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor=mix(.23+.08*sampledDiffuseColor.a,.65+.15*pour,grout);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if(corridorReflectionOn>.5) {
          vec4 rc=corridorReflectionMatrix*vec4(corridorP,1.);
          vec2 ruv=rc.xy/max(rc.w,.0001);
          // 反射权重只按几何平面法线计算：石材微法线留给颗粒高光，整片倒影不再跟着法线抖动。
          vec3 planeNormal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
          float facing=saturate(dot(normalize(vViewPosition),planeNormal));
          float fresnel=.05+.68*pow(1.-facing,3.4);
          float gloss=1.-roughnessFactor;
          // 紧凑二维柔化：十字配对角四点，间距随粗糙度从一个纹素内收放，
          // 每个取样都与双线性足迹重叠，细长灯带只会变软，不会被复制成串。
          vec2 blur=corridorReflectionTexel*mix(.46,.96,smoothstep(.28,.80,roughnessFactor));
          vec3 mirrored=texture2D(corridorReflection,ruv).rgb*.32;
          mirrored+=texture2D(corridorReflection,ruv+vec2(blur.x,0.)).rgb*.11;
          mirrored+=texture2D(corridorReflection,ruv-vec2(blur.x,0.)).rgb*.11;
          mirrored+=texture2D(corridorReflection,ruv+vec2(0.,blur.y)).rgb*.11;
          mirrored+=texture2D(corridorReflection,ruv-vec2(0.,blur.y)).rgb*.11;
          mirrored+=texture2D(corridorReflection,ruv+blur*.62).rgb*.06;
          mirrored+=texture2D(corridorReflection,ruv-blur*.62).rgb*.06;
          mirrored+=texture2D(corridorReflection,ruv+vec2(blur.x,-blur.y)*.62).rgb*.06;
          mirrored+=texture2D(corridorReflection,ruv+vec2(-blur.x,blur.y)*.62).rgb*.06;
          reflectedLight.indirectSpecular+=mirrored*fresnel*mix(.34,1.,gloss)*(1.-.90*grout)*1.2;
        }`)
  }
  mat.customProgramCacheKey = () => 'corridor-polished-terrazzo-' + rig.wing.id
  return mat
}

export function createCorridorReflection(wing: CorridorWing): CorridorReflectionRig {
  const stats = emptyReflectionStats()
  corridorReflectionStats.wings[wing.id] = stats
  const uniforms = createReflectionUniforms()
  // 两张目标交替写：地坪着色器采样的那张在上一帧读过，写入另一张不会与本次读数打架。
  // 8 位 LDR：16F 目标在 ANGLE/D3D11 上每次绑定都要多一次整帧同步，实测一次绘制贵 3 ms 以上；
  // 柔和倒影用 8 位足够，亮部封顶 1.0 正好让灯带不炸开。
  const targets = [0, 1].map(index => {
    const rt = new THREE.WebGLRenderTarget(REFLECTION_LONG_SIDE, REFLECTION_LONG_SIDE, {
      type: THREE.UnsignedByteType, colorSpace: THREE.LinearSRGBColorSpace, stencilBuffer: false,
    })
    rt.texture.name = wing.label + ' 一楼走廊地坪反射 ' + index
    rt.texture.wrapS = rt.texture.wrapT = THREE.ClampToEdgeWrapping
    return rt
  })
  const target = targets[0]
  let writeIndex = 0
  let wasOn = false
  uniforms.corridorReflection.value = targets[1].texture

  const virtualCamera = new THREE.PerspectiveCamera()
  const normal = new THREE.Vector3(0, 1, 0)
  const planePoint = new THREE.Vector3(0, FLOOR_ONE, 0)
  const plane = new THREE.Plane()
  const eye = new THREE.Vector3()
  const rotation = new THREE.Matrix4()
  const lookAt = new THREE.Vector3()
  const view = new THREE.Vector3()
  const aim = new THREE.Vector3()
  const clip = new THREE.Vector4()
  const q = new THREE.Vector4()
  const frustum = new THREE.Frustum()
  const viewProjection = new THREE.Matrix4()
  const floorBox = new THREE.Box3()
  for (const [minX, minZ, maxX, maxZ] of wing.floorRects) {
    floorBox.expandByPoint(new THREE.Vector3(minX, FLOOR_ONE, minZ))
    floorBox.expandByPoint(new THREE.Vector3(maxX, FLOOR_ONE, maxZ))
  }
  const previousWorld = new THREE.Matrix4()
  const previousLens = new THREE.Matrix4()
  let rendered = false
  let frame = 0
  let lastFrame = -Infinity
  let previousUpdateAt = 0

  // ---- 反射范围裁剪：只把地坪正上方的静态内容烘焙成一份按材质合并的反射几何 ---------------------
  // 横跨全校的实例批次与分散的标牌在这里一次算成世界坐标几何、按材质合并；反射绘制时只画这份
  // 几何和区域内会转动的门扇，其余对象（机械、光弹、雨、室外、家具区）在反射里全部隐藏。
  const region = new THREE.Box3(
    new THREE.Vector3(wing.region.minX, wing.region.minY, wing.region.minZ),
    new THREE.Vector3(wing.region.maxX, wing.region.maxY, wing.region.maxZ))
  const baked = new THREE.Group()
  baked.name = wing.label + ' 一楼走廊 · 反射静态批次'
  baked.visible = false
  const culled: THREE.Object3D[] = []
  const kept: THREE.Object3D[] = []
  const keptProxies: THREE.Object3D[] = []
  const geometryCache = new Map<string, THREE.BufferGeometry>()
  let prepared = false

  function instanceSphere(matrix: THREE.Matrix4, sphere: THREE.Sphere) {
    sphere.center.setFromMatrixPosition(matrix)
    const e = matrix.elements
    sphere.radius = .5 * Math.hypot(e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]) + .02
    return sphere
  }
  /** 统一成非索引、只含位置/法线/UV 的基础几何，同一材质的零件才能合并。 */
  function baseGeometry(geometry: THREE.BufferGeometry) {
    const cached = geometryCache.get(geometry.uuid)
    if (cached) return cached
    const base = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    for (const name of Object.keys(base.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') base.deleteAttribute(name)
    }
    const positions = base.getAttribute('position')
    if (!base.getAttribute('normal')) base.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(positions.count * 3), 3))
    if (!base.getAttribute('uv')) base.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.count * 2), 2))
    geometryCache.set(geometry.uuid, base)
    return base
  }
  const bakeParts = new Map<string, { material: THREE.Material; parts: THREE.BufferGeometry[] }>()
  // 平色 PBR 表面：同参数、同着色器补丁的材质合并成一次绘制，材质颜色烘进顶点色。
  // 复刻原来材质的 onBeforeCompile 与程序缓存键，反射里的 BRDF 与逐材质绘制一致。
  // roughness / metalness 按档位归并：反射只有 448×252 且做过柔化，档内差异看不出来，
  // 却能多个道具并进同一次绘制。
  const bucketRoughness = (value: number) => value <= .3 ? .3 : value <= .45 ? .45 : value <= .62 ? .6 : .83
  const bucketMetalness = (value: number) => value <= .06 ? 0 : value <= .3 ? .2 : value <= .6 ? .55 : .9
  // 贴图道具（展板、导视、公告栏）在倒影里只有十几个像素，把贴图平均成顶点色即可保住亮度与色相，
  // 省掉十几张各自独立的贴图绘制。
  const linear = (value: number) => value <= .04045 ? value / 12.92 : Math.pow((value + .055) / 1.055, 2.4)
  const averageColor = new Map<string, THREE.Color>()
  function textureAverage(material: THREE.MeshStandardMaterial) {
    const cached = averageColor.get(material.uuid)
    if (cached) return cached
    const result = material.color.clone()
    try {
      const image = (material.map?.image ?? null) as (CanvasImageSource & { width?: number, height?: number }) | null
      if (image && (image.width ?? 0) > 0 && (image.height ?? 0) > 0) {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 8
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (ctx) {
          ctx.drawImage(image, 0, 0, 8, 8)
          const data = ctx.getImageData(0, 0, 8, 8).data
          let r = 0, g = 0, b = 0
          for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2] }
          const pixels = data.length / 4
          const srgb = material.map?.colorSpace === THREE.SRGBColorSpace
          result.setRGB(
            srgb ? linear(r / pixels / 255) : r / pixels / 255,
            srgb ? linear(g / pixels / 255) : g / pixels / 255,
            srgb ? linear(b / pixels / 255) : b / pixels / 255,
            THREE.LinearSRGBColorSpace)
          // 贴图材质常带一点自发光（展板背光），合并后没有 emissiveMap，按同比例抬亮顶点色补回来。
          const glow = material.emissiveMap ? Math.min(material.emissiveIntensity ?? 0, .5) : 0
          if (glow) result.multiplyScalar(1 + glow)
        }
      }
    } catch { /* 贴图还没解码好就退回材质底色，不影响几何合并 */ }
    averageColor.set(material.uuid, result)
    return result
  }
  function flatSignature(material: THREE.Material) {
    const m = material as THREE.MeshStandardMaterial
    if (m.isMeshStandardMaterial !== true || (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return null
    if (m.normalMap || m.roughnessMap || m.metalnessMap || m.aoMap ||
      m.alphaMap || m.lightMap || m.bumpMap || m.displacementMap || m.envMap) return null
    if (m.transparent || m.opacity !== 1 || m.alphaTest > 0 || m.vertexColors || m.flatShading ||
      m.polygonOffset || !m.depthWrite || !m.depthTest || m.side !== THREE.FrontSide) return null
    if (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0) {
      // 展板背光（emissive 当贴图调制）允许合并，颜色与自发光一起烘进顶点色；
      // 纯色自发光（灯带透镜）必须留着材质单独画，否则倒影里的亮度会变。
      if (!m.emissiveMap) return null
    }
    if (m.blending !== THREE.NormalBlending) return null
    // 带贴图的只接受「自发光很弱」的那批；灯带透镜那种强自发光必须留着贴图与自发光单独画。
    if (m.map && (m.emissiveMap ? (m.emissiveIntensity ?? 0) : 0) > .5) return null
    // 着色器补丁按函数源码归组：同一段补丁代码的材质才共享一次绘制，
    // customProgramCacheKey 带的是各材质自己的捕获值，不能用来判等。
    return `${String(m.onBeforeCompile)}|${m.defines ? JSON.stringify(m.defines) : ''}|` +
      `${bucketMetalness(m.metalness).toFixed(2)}|${bucketRoughness(m.roughness).toFixed(2)}|` +
      `${m.toneMapped ? 't' : 'n'}|${m.map ? 'tex' : 'flat'}`
  }
  /** 无光照标牌底材：合并成一次顶点色绘制，贴图同样取平均色。 */
  function basicSignature(material: THREE.Material) {
    const m = material as THREE.MeshBasicMaterial
    if (m.isMeshBasicMaterial !== true) return null
    if (m.alphaMap || m.transparent || m.opacity !== 1 || m.alphaTest > 0 || m.vertexColors ||
      m.polygonOffset || !m.depthWrite || !m.depthTest || m.side !== THREE.FrontSide) return null
    if (m.blending !== THREE.NormalBlending) return null
    return `basic|${m.toneMapped ? 't' : 'n'}`
  }
  const flatMaterials = new Map<string, THREE.MeshStandardMaterial>()
  function flatMaterial(signature: string, sample: THREE.MeshStandardMaterial) {
    const cached = flatMaterials.get(signature)
    if (cached) return cached
    const metalness = bucketMetalness(sample.metalness)
    const roughness = bucketRoughness(sample.roughness)
    const merged = new THREE.MeshStandardMaterial({
      vertexColors: true, metalness, roughness, color: 0xffffff, toneMapped: sample.toneMapped,
    })
    merged.name = `合并 · 平色 m${metalness.toFixed(2)} r${roughness.toFixed(2)}${sample.map ? ' tex' : ''}`
    merged.defines = sample.defines
    merged.onBeforeCompile = sample.onBeforeCompile.bind(merged)
    merged.customProgramCacheKey = sample.customProgramCacheKey.bind(merged)
    flatMaterials.set(signature, merged)
    return merged
  }
  const basicMaterials = new Map<string, THREE.MeshBasicMaterial>()
  function basicMaterial(signature: string, sample: THREE.MeshBasicMaterial) {
    const cached = basicMaterials.get(signature)
    if (cached) return cached
    const merged = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xffffff, toneMapped: sample.toneMapped })
    merged.name = '合并 · 无光照标牌'
    basicMaterials.set(signature, merged)
    return merged
  }
  function bakePart(material: THREE.Material, geometry: THREE.BufferGeometry, transform: THREE.Matrix4) {
    // 地坪自身在斜裁剪面以下，进不了倒影；6 个三角形的碎块没必要多画一次。
    if (material.name.includes('水磨石')) return
    const part = baseGeometry(geometry).clone()
    part.applyMatrix4(transform)
    const basic = basicSignature(material)
    const signature = basic ?? flatSignature(material)
    if (signature) {
      const source = material as THREE.MeshStandardMaterial
      const tint = source.map ? textureAverage(source) : source.color
      const count = part.getAttribute('position').count
      const colors = new Float32Array(count * 3)
      for (let i = 0; i < count; i++) {
        colors[i * 3] = tint.r
        colors[i * 3 + 1] = tint.g
        colors[i * 3 + 2] = tint.b
      }
      part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      const entry = bakeParts.get(signature) ?? {
        material: basic ? basicMaterial(basic, material as THREE.MeshBasicMaterial) : flatMaterial(signature, source),
        parts: [],
      }
      entry.parts.push(part)
      bakeParts.set(signature, entry)
      return
    }
    // 同一材质合并：建筑外壳的材料按 finish 名称归组，室内材质按对象归组。
    const key = material.name || material.uuid
    const entry = bakeParts.get(key) ?? { material, parts: [] }
    entry.parts.push(part)
    bakeParts.set(key, entry)
  }
  function prepare(scene: THREE.Scene, skip: readonly THREE.Object3D[], floor: THREE.Object3D,
    statics: readonly THREE.Object3D[]) {
    if (prepared) return
    prepared = true
    const started = performance.now()
    scene.updateMatrixWorld(true)
    const hiddenRoots = new Set(skip)
    const containers = new Set(statics)
    const box = new THREE.Box3()
    const world = new THREE.Matrix4()
    const local = new THREE.Matrix4()
    const sphere = new THREE.Sphere()
    // 静态容器：直接子对象里的 Mesh / InstancedMesh 是静态内容，按区域取实例后烘焙。
    for (const container of statics) {
      // 迭代快照：代理会挂回容器，边遍历边加子节点会无限递归。
      for (const object of [...container.children]) {
        if (object.userData.reflectionProxy) continue
        const instanced = object as THREE.InstancedMesh
        const mesh = object as THREE.Mesh
        if (instanced.isInstancedMesh) {
          // 玻璃外壳的自定义着色器按实例尺度算窗格，不能烘焙成世界坐标几何；
          // 用只含盒内实例的代理保留真实实例矩阵。
          const glazing = (instanced.material as THREE.Material).name === 'glazing'
          const keptMatrices: THREE.Matrix4[] = []
          for (let i = 0; i < instanced.count; i++) {
            instanced.getMatrixAt(i, local)
            world.copy(local).premultiply(instanced.matrixWorld)
            if (!region.intersectsSphere(instanceSphere(world, sphere))) continue
            if (glazing) keptMatrices.push(local.clone())
            else bakePart(instanced.material as THREE.Material, instanced.geometry, world)
          }
          if (keptMatrices.length) {
            const proxy = new THREE.InstancedMesh(instanced.geometry, instanced.material as THREE.Material, keptMatrices.length)
            keptMatrices.forEach((matrix, i) => proxy.setMatrixAt(i, matrix))
            proxy.name = instanced.name + ' · 反射代理'
            proxy.userData.reflectionProxy = true
            proxy.castShadow = false
            proxy.receiveShadow = true
            proxy.visible = false
            proxy.computeBoundingSphere()
            ;(instanced.parent ?? instanced).add(proxy)
            keptProxies.push(proxy)
          }
          culled.push(object)
        } else if (mesh.isMesh) {
          box.setFromObject(mesh)
          if (!region.intersectsBox(box)) { culled.push(object); continue }
          bakePart(mesh.material as THREE.Material, mesh.geometry, mesh.matrixWorld)
          culled.push(object)
        } else if (object instanceof THREE.Group && object.name.endsWith('转轴门')) {
          // 会转动的门扇不能烘焙，区域内的保留原样参与反射。
          box.setFromObject(object)
          if (region.intersectsBox(box)) kept.push(object)
          else culled.push(object)
        } else {
          // 家具区、活动门套等由房间可见性控制的对象不在反射里重复画。
          culled.push(object)
        }
      }
    }
    // 容器之外的一切（机械、光弹、雨、远景、室外）整棵子树都不进反射，
    // 连遍历一起省掉：反射绘制只走烘焙组和区域内的门扇。
    for (const object of scene.children) {
      if (hiddenRoots.has(object) || containers.has(object) || object === floor || object === baked) continue
      culled.push(object)
    }
    for (const { material, parts } of bakeParts.values()) {
      if (!parts.length) continue
      const merged = mergeGeometries(parts)
      for (const part of parts) part.dispose()
      if (!merged) continue
      merged.computeBoundingSphere()
      const mesh = new THREE.Mesh(merged, material)
      mesh.name = (material.name || '材质') + ' · 反射合并'
      stats.bakedNames.push(mesh.name + ' ' + (merged.getAttribute('position').count / 3))
      mesh.castShadow = false
      mesh.receiveShadow = true
      baked.add(mesh)
      stats.bakedTriangles += merged.getAttribute('position').count / 3
    }
    scene.add(baked)
    stats.prepared = true
    stats.baked = baked.children.length
    stats.culled = culled.length
    stats.kept = kept.length
    stats.prepareMs = performance.now() - started
  }

  function resize(aspect: number) {
    const long = REFLECTION_LONG_SIDE
    const width = aspect >= 1 ? long : Math.max(1, Math.round(long * aspect))
    const height = aspect >= 1 ? Math.max(1, Math.round(long / aspect)) : long
    if (targets[0].width === width && targets[0].height === height) return
    for (const rt of targets) rt.setSize(width, height)
    uniforms.corridorReflectionTexel.value.set(1 / width, 1 / height)
    stats.width = width
    stats.height = height
  }

  /**
   * 只在主相机看得见这段地坪时更新，且每帧至多一次反射场景绘制。
   * 相机移动或转向时逐帧重绘；完全静止时每 8 帧补一次，动态物体的倒影不会冻住。
   */
  function update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera,
    floor: THREE.Object3D, hide: readonly THREE.Object3D[]) {
    if (!isPlayerTarget(renderer.getRenderTarget())) return
    eye.setFromMatrixPosition(camera.matrixWorld)
    if (eye.y <= FLOOR_ONE + .05 || eye.y >= FLOOR_ONE + 3.4
      // 只有站到本翼一楼及其门口附近才值得绘制。
      || eye.x < wing.gate.minX || eye.x > wing.gate.maxX
      || eye.z < wing.gate.minZ || eye.z > wing.gate.maxZ) {
      uniforms.corridorReflectionOn.value = 0
      stats.on = 0
      wasOn = false
      return
    }
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    if (!frustum.intersectsBox(floorBox) || !prepared) {
      uniforms.corridorReflectionOn.value = 0
      stats.on = 0
      wasOn = false
      return
    }
    uniforms.corridorReflectionOn.value = 1
    stats.on = 1
    frame++
    stats.frame = frame
    // 门控刚打开（换翼或从走廊外进来）时先画一张：第一帧可见画面就用本次位姿的贴图，
    // 不会短暂沿用上一次进入本翼时的旧倒影。
    if (!wasOn) lastFrame = -Infinity
    wasOn = true
    // 视角不变时保持原样，只按固定间隔补画动态物体；视角变化时按 REFLECTION_REFRESH_FRAMES 重绘。
    // 上一帧已经掉出垂直同步时退让到 REFLECTION_SLOW_FRAMES：反射重绘不再追着掉帧放大延迟。
    const at = performance.now()
    const interval = previousUpdateAt ? at - previousUpdateAt : 0
    previousUpdateAt = at
    const sameView = rendered && camera.matrixWorld.equals(previousWorld) && camera.projectionMatrix.equals(previousLens)
    const cadence = sameView ? REFLECTION_STILL_FRAMES
      : interval > 9.5 ? REFLECTION_SLOW_FRAMES : REFLECTION_REFRESH_FRAMES
    if (frame - lastFrame < cadence) return
    rotation.extractRotation(camera.matrixWorld)
    view.subVectors(planePoint, eye).reflect(normal).negate().add(planePoint)
    lookAt.set(0, 0, -1).applyMatrix4(rotation).add(eye)
    aim.subVectors(planePoint, lookAt).reflect(normal).negate().add(planePoint)
    virtualCamera.position.copy(view)
    virtualCamera.up.set(0, 1, 0).applyMatrix4(rotation).reflect(normal)
    virtualCamera.lookAt(aim)
    virtualCamera.near = camera.near
    virtualCamera.far = camera.far
    virtualCamera.updateMatrixWorld()
    virtualCamera.projectionMatrix.copy(camera.projectionMatrix)
    // 反射贴图与投影矩阵在同一帧里一起写好，倒影不会用到上一帧的位姿。
    uniforms.corridorReflectionMatrix.value
      .set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1)
      .multiply(virtualCamera.projectionMatrix)
      .multiply(virtualCamera.matrixWorldInverse)
    // 斜裁剪面：反射相机只画地坪以上的部分。
    plane.setFromNormalAndCoplanarPoint(normal, planePoint).applyMatrix4(virtualCamera.matrixWorldInverse)
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
    const projection = virtualCamera.projectionMatrix
    q.x = (Math.sign(clip.x) + projection.elements[8]) / projection.elements[0]
    q.y = (Math.sign(clip.y) + projection.elements[9]) / projection.elements[5]
    q.z = -1
    q.w = (1 + projection.elements[10]) / projection.elements[14]
    clip.multiplyScalar(2 / clip.dot(q))
    projection.elements[2] = clip.x
    projection.elements[6] = clip.y
    projection.elements[10] = clip.z + 1 - .003
    projection.elements[14] = clip.w

    resize(camera.aspect)
    const hiddenObjects = hide.map(object => object.visible)
    const culledVisible = culled.map(object => object.visible)
    const keptVisible = kept.map(object => object.visible)
    const proxyVisible = keptProxies.map(object => object.visible)
    const floorVisible = floor.visible
    const autoUpdate = scene.matrixWorldAutoUpdate
    hide.forEach(object => { object.visible = false })
    culled.forEach(object => { object.visible = false })
    keptProxies.forEach(object => { object.visible = true })
    baked.visible = true
    floor.visible = false
    // 反射沿用上一帧的世界矩阵：省掉每帧第二次全场景矩阵遍历，倒影只滞后一帧。
    scene.matrixWorldAutoUpdate = false
    const restore = renderer.getRenderTarget()
    const started = performance.now()
    const write = targets[writeIndex]
    try {
      renderer.setRenderTarget(write)
      renderer.state.buffers.depth.setMask(true)
      if (renderer.autoClear === false) renderer.clear()
      renderer.render(scene, virtualCamera)
      rendered = true
      lastFrame = frame
      stats.serial++
      stats.calls = renderer.info.render.calls
      stats.triangles = renderer.info.render.triangles
      previousWorld.copy(camera.matrixWorld)
      previousLens.copy(camera.projectionMatrix)
      // 本次写好的那张交给地坪着色器，下一帧写另一张。
      uniforms.corridorReflection.value = write.texture
      writeIndex ^= 1
    } finally {
      stats.ms = performance.now() - started
      hide.forEach((object, i) => { object.visible = hiddenObjects[i] })
      culled.forEach((object, i) => { object.visible = culledVisible[i] })
      kept.forEach((object, i) => { object.visible = keptVisible[i] })
      keptProxies.forEach((object, i) => { object.visible = proxyVisible[i] })
      baked.visible = false
      floor.visible = floorVisible
      scene.matrixWorldAutoUpdate = autoUpdate
      renderer.setRenderTarget(restore)
    }
  }
  return { wing, uniforms, stats, target: targets[0], update, prepare, targets }
}

// ---------------------------------------------------------------------------
// 原创校园科研展板与导视牌。全部用 Canvas 图元绘制，文字用系统字体渲染。

const fonts = '"Microsoft YaHei","Noto Sans CJK SC",sans-serif'
function ink(ctx: CanvasRenderingContext2D, message: string, x: number, y: number, size: number, color: string, bold = false) {
  ctx.fillStyle = color
  ctx.font = (bold ? '600 ' : '') + size + 'px ' + fonts
  ctx.fillText(message, x, y)
}
function stroke(ctx: CanvasRenderingContext2D, points: number[][], color: string, width = 2) {
  ctx.beginPath()
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}
function rng(seed: number) {
  let state = seed >>> 0
  return () => { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296 }
}
function drawn(width: number, height: number, paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  if (typeof document === 'undefined') return new THREE.MeshStandardMaterial({ color: 0xe9e6da, roughness: .86 })
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d')!, width, height)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return new THREE.MeshStandardMaterial({ map, roughness: .84, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .16 })
}

const posterCache = new Map<number, THREE.MeshStandardMaterial>()
/** 三幅原创校园科研展板：生态遥感、风洞绕流、材料晶粒。 */
export function researchPoster(index: number) {
  const cached = posterCache.get(index)
  if (cached) return cached
  const material = drawn(1080, 720, (c, w, h) => {
    const paper = '#efece1', dark = '#233e3b', green = '#467062', ochre = '#a45b38'
    c.fillStyle = paper; c.fillRect(0, 0, w, h)
    c.fillStyle = dark; c.fillRect(0, 0, w, 92)
    const titles = [
      ['校园生态遥感', '植被指数与物候观测', 'CAMPUS REMOTE SENSING'],
      ['风洞实验', '翼型绕流与压力分布', 'WIND TUNNEL MEASUREMENT'],
      ['材料表征', '晶粒成像与取向统计', 'MATERIAL CHARACTERISATION'],
    ][index % 3]
    ink(c, titles[0], 40, 44, 34, '#f2efe3', true)
    ink(c, titles[1], 40, 76, 20, '#c3d1c5')
    c.textAlign = 'right'
    ink(c, titles[2], w - 40, 44, 17, '#c3d1c5')
    c.textAlign = 'left'
    if (index % 3 === 0) {
      // 假彩色植被指数格网
      const random = rng(4127)
      const x0 = 40, y0 = 128, cols = 14, rows = 9, cw = 44, ch = 44
      for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
        const v = .5 + .5 * Math.sin(col * .55 + r * .3) * Math.cos(r * .7 - col * .2) + (random() - .5) * .35
        const t = Math.max(0, Math.min(1, v))
        c.fillStyle = `rgb(${Math.round(60 + 150 * t)},${Math.round(110 + 90 * t)},${Math.round(90 - 40 * t)})`
        c.fillRect(x0 + col * cw, y0 + r * ch, cw - 3, ch - 3)
      }
      stroke(c, [[x0, y0], [x0 + cols * cw, y0], [x0 + cols * cw, y0 + rows * ch], [x0, y0 + rows * ch], [x0, y0]], dark, 2)
      ink(c, 'NDVI  0.18', x0, y0 + rows * ch + 30, 18, dark)
      ink(c, 'NDVI  0.82', x0 + cols * cw - 96, y0 + rows * ch + 30, 18, dark)
      c.fillStyle = green; c.fillRect(x0 + 92, y0 + rows * ch + 16, 262, 12)
      c.fillStyle = ochre; c.fillRect(x0 + 354, y0 + rows * ch + 16, 180, 12)
      const bx = 700, by = 150, bw = 340, bh = 300
      for (let i = 0; i <= 5; i++) stroke(c, [[bx, by + i * bh / 5], [bx + bw, by + i * bh / 5]], '#c8cbc0', 1)
      stroke(c, [[bx, by], [bx, by + bh], [bx + bw, by + bh]], dark, 2)
      const series = (amp: number, phase: number, color: string) => {
        const pts: number[][] = []
        for (let px = 0; px <= bw; px += 4) {
          const t = px / bw
          pts.push([bx + px, by + bh * (.62 - amp * Math.sin(t * 5.2 + phase) * Math.exp(-t * 1.1))])
        }
        stroke(c, pts, color, 3)
      }
      series(.30, 0, green); series(.22, 1.4, ochre)
      ink(c, '物候曲线', bx, by - 12, 18, dark, true)
    } else if (index % 3 === 1) {
      // 翼型与绕流流线
      const cx = 400, cy = 330
      c.beginPath()
      c.moveTo(cx - 210, cy)
      c.bezierCurveTo(cx - 150, cy - 66, cx + 40, cy - 54, cx + 210, cy)
      c.bezierCurveTo(cx + 40, cy + 30, cx - 150, cy + 34, cx - 210, cy)
      c.closePath()
      c.fillStyle = '#d7dbd2'; c.fill()
      c.strokeStyle = dark; c.lineWidth = 3; c.stroke()
      for (let i = -5; i <= 5; i++) {
        if (i === 0) continue
        const pts: number[][] = []
        for (let px = 0; px <= 760; px += 6) {
          const x = 40 + px
          const bulge = Math.exp(-Math.pow((x - cx) / 170, 2))
          const y = cy + i * 34 + (i > 0 ? 1 : -1) * 26 * bulge * Math.exp(-Math.abs(i) * .22)
          pts.push([x, y])
        }
        stroke(c, pts, i % 2 ? green : '#7f948c', 2)
      }
      const bx = 60, by = 520, bw = 960, bh = 150
      stroke(c, [[bx, by], [bx, by + bh], [bx + bw, by + bh]], dark, 2)
      const pts: number[][] = []
      for (let px = 0; px <= bw; px += 4) {
        const t = px / bw
        pts.push([bx + px, by + bh * (.5 - .42 * Math.sin(t * 6.1) * Math.exp(-Math.pow((t - .35) / .28, 2)))])
      }
      stroke(c, pts, ochre, 3)
      ink(c, '压力分布  Cp', bx, by - 10, 18, dark, true)
      ink(c, '来流 12 m/s', 40, 150, 18, green)
    } else {
      // 晶粒拼块
      const random = rng(9137)
      const x0 = 40, y0 = 128, size = 420, n = 9
      c.save()
      c.beginPath(); c.rect(x0, y0, size, size); c.clip()
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const px = x0 + i * size / n, py = y0 + j * size / n
        const tint = 150 + Math.round(random() * 90)
        c.fillStyle = `rgb(${tint},${tint + 8},${tint - 6})`
        c.beginPath()
        c.moveTo(px + random() * 14, py + random() * 14)
        c.lineTo(px + size / n + random() * 12, py + random() * 16)
        c.lineTo(px + size / n + random() * 14, py + size / n + random() * 12)
        c.lineTo(px + random() * 16, py + size / n + random() * 14)
        c.closePath(); c.fill()
        c.strokeStyle = '#55605c'; c.lineWidth = 2; c.stroke()
      }
      c.restore()
      stroke(c, [[x0, y0], [x0 + size, y0], [x0 + size, y0 + size], [x0, y0 + size], [x0, y0]], dark, 3)
      const bx = 520, by = 150, bw = 520, bh = 300
      stroke(c, [[bx, by], [bx, by + bh], [bx + bw, by + bh]], dark, 2)
      for (let i = 0; i < 16; i++) {
        const hgt = bh * (.18 + .7 * Math.exp(-Math.pow((i - 6.5) / 3.2, 2)))
        c.fillStyle = i % 4 === 0 ? ochre : green
        c.fillRect(bx + 14 + i * (bw - 28) / 16, by + bh - hgt, (bw - 28) / 16 - 6, hgt)
      }
      ink(c, '取向角分布', bx, by - 12, 18, dark, true)
      ink(c, '平均晶粒尺寸  46 μm', x0, y0 + size + 34, 18, green)
    }
    stroke(c, [[40, h - 62], [w - 40, h - 62]], '#9eaa99', 1)
    ink(c, '卓越楼 · 教学展示', 40, h - 30, 15, dark)
    c.textAlign = 'right'
    ink(c, ['图版 01 / 03', '图版 02 / 03', '图版 03 / 03'][index % 3], w - 40, h - 30, 15, dark)
    c.textAlign = 'left'
  })
  posterCache.set(index, material)
  return material
}

const wayfindingCache = new Map<string, THREE.MeshStandardMaterial>()
/** 转角短墙上的导视牌：两行带箭头的指向。 */
export function wayfindingPlate(top: string, bottom: string) {
  const key = top + '|' + bottom
  const cached = wayfindingCache.get(key)
  if (cached) return cached
  const material = drawn(900, 340, (c, w, h) => {
    c.fillStyle = '#2f3d3c'; c.fillRect(0, 0, w, h)
    c.fillStyle = '#a6c0a9'; c.fillRect(0, 0, w, 10)
    ink(c, top, 44, 132, 50, '#f2efe3', true)
    stroke(c, [[44, 178], [w - 44, 178]], '#6f817a', 2)
    ink(c, bottom, 44, 268, 50, '#f2efe3', true)
  })
  wayfindingCache.set(key, material)
  return material
}
