import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { BUILDING_FOOTPRINT, YARD_HALF_SIZE } from './movement.ts'

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器无法创建场地纹理。')
  draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function groundPaint(maxAnisotropy: number) {
  const size = 2048
  const fullSize = 2 * YARD_HALF_SIZE
  const texture = paint(size, size, (ctx) => {
    const meter = size / fullSize
    ctx.scale(meter, meter)
    ctx.translate(YARD_HALF_SIZE, YARD_HALF_SIZE)
    ctx.fillStyle = '#c9cdbb'
    ctx.fillRect(-YARD_HALF_SIZE, -YARD_HALF_SIZE, fullSize, fullSize)

    // Canvas +Y points towards world +Z after the plane is laid flat.
    for (let i = -YARD_HALF_SIZE; i <= YARD_HALF_SIZE; i++) {
      ctx.strokeStyle = i % 3 === 0 ? '#89998d' : '#a5b1a2'
      ctx.lineWidth = i % 3 === 0 ? 0.023 : 0.012
      ctx.beginPath()
      ctx.moveTo(i, -YARD_HALF_SIZE)
      ctx.lineTo(i, YARD_HALF_SIZE)
      ctx.moveTo(-YARD_HALF_SIZE, i)
      ctx.lineTo(YARD_HALF_SIZE, i)
      ctx.stroke()
    }
    ctx.strokeStyle = '#4f7364'
    ctx.lineWidth = 0.065
    ctx.strokeRect(-8.71, -8.71, 17.42, 17.42)
    ctx.setLineDash([0.3, 0.26])
    ctx.lineWidth = 0.035
    const outlineWidth = BUILDING_FOOTPRINT.width + 2 * 0.45
    const outlineDepth = BUILDING_FOOTPRINT.depth + 2 * 0.45
    ctx.strokeRect(-outlineWidth / 2, -outlineDepth / 2, outlineWidth, outlineDepth)
    ctx.setLineDash([])

    // Meter ticks run beside the center approach, leaving the grid visible.
    ctx.fillStyle = '#547568'
    for (let iz = -8; iz <= 8; iz++) {
      for (const ix of [-1, 1]) {
        ctx.fillRect(ix * 2.65, iz - 0.017, ix * (iz % 2 ? 0.13 : 0.26), 0.034)
      }
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 0.67px Arial'
    ctx.fillText('N', 0, -7.47)
    ctx.beginPath()
    ctx.moveTo(0, -8.34)
    ctx.lineTo(0.18, -7.94)
    ctx.lineTo(-0.18, -7.94)
    ctx.closePath()
    ctx.fill()
  })
  texture.anisotropy = Math.min(maxAnisotropy, 8)
  return texture
}

export async function buildYard(renderer: THREE.WebGLRenderer) {
  const modelUrl = import.meta.env.BASE_URL + 'models/neutral-building.glb'
  const gltf = await new GLTFLoader().loadAsync(modelUrl).catch((cause: unknown) => {
    throw new Error('中性建筑模型加载失败（' + modelUrl + '）。', { cause })
  })
  const scene = new THREE.Scene()
  scene.background = paint(8, 512, (ctx) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, 512)
    gradient.addColorStop(0, '#adc4be')
    gradient.addColorStop(0.53, '#e1e7d6')
    gradient.addColorStop(1, '#ccd5c7')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 8, 512)
  })
  scene.add(new THREE.HemisphereLight(0xfff9e9, 0xc0cab9, 1.6))
  const sun = new THREE.DirectionalLight(0xfff0da, 2.05)
  sun.position.set(-5, 10, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, far: 25 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.016
  scene.add(sun)

  const yardSize = YARD_HALF_SIZE * 2
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(yardSize, yardSize),
    new THREE.MeshStandardMaterial({ map: groundPaint(renderer.capabilities.getMaxAnisotropy()), roughness: 1 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)

  const building = gltf.scene
  building.traverse(node => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = true
      node.receiveShadow = true
    }
  })
  scene.add(building)
  return { scene, building }
}

export function inspectBuilding(building: THREE.Group) {
  building.updateWorldMatrix(true, true)
  const bounds = new THREE.Box3().setFromObject(building, true)
  const nodes: Record<string, {
    center: number[]
    material: { name: string; color: number[]; roughness: number; metalness: number }
  }> = {}
  building.traverse(node => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial)) return
    const center = new THREE.Box3().setFromObject(node, true).getCenter(new THREE.Vector3())
    const { name, color, roughness, metalness } = node.material
    nodes[node.name] = { center: center.toArray(), material: { name, color: color.toArray(), roughness, metalness } }
  })
  return { bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() }, nodes }
}
