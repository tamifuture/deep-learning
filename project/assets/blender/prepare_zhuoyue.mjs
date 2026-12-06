// Use the actual Three.js batches so editing the parametric white model also
// updates the Blender handoff. Run with the same Node version as the web project.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { buildBuilding } from '../../web/src/campus/building.ts'

const source = new URL('../../web/src/campus/building.ts', import.meta.url)
const output = new URL('../../web/test-results/campus-blender/', import.meta.url)
const { group } = buildBuilding()
group.updateWorldMatrix(true, true)
const min = [Infinity, Infinity, Infinity]
const max = [-Infinity, -Infinity, -Infinity]
const primitives = {}
const batches = []

// Collapse duplicated normal/UV corners inside each primitive, retaining its
// geometry. Adjacent instances remain separate islands for Blender linked selection.
function primitive(geometry, textured) {
  const attribute = geometry.getAttribute('position')
  const vertices = []
  const remap = []
  const indexByPoint = new Map()
  for (let i = 0; i < attribute.count; i++) {
    const v = [attribute.getX(i), attribute.getY(i), attribute.getZ(i)].map(x => Math.round(x * 1e7) / 1e7)
    const key = v.join(',')
    if (!indexByPoint.has(key)) {
      indexByPoint.set(key, vertices.length)
      vertices.push(v)
    }
    remap.push(indexByPoint.get(key))
  }
  const indices = geometry.index ? Array.from(geometry.index.array) : Array.from(remap.keys())
  const faces = []
  const faceUV = []
  function face(corners) {
    faces.push(corners.map(i => remap[i]))
    if (textured) {
      const uv = geometry.getAttribute('uv')
      faceUV.push(corners.map(i => [uv.getX(i), uv.getY(i)]))
    }
  }
  if (geometry.type === 'BoxGeometry') {
    // A box face is indexed [a,b,d, b,c,d] in Three's box primitive.
    for (let i = 0; i < indices.length; i += 6)
      face([indices[i], indices[i + 1], indices[i + 4], indices[i + 2]])
  } else {
    for (let i = 0; i < indices.length; i += 3) face(indices.slice(i, i + 3))
  }
  return { vertices, faces, ...(textured && { faceUV }) }
}

for (const mesh of group.children) {
  const textureFiles = mesh.material.userData.textureFiles
  const shape = mesh.geometry.type + '-' + mesh.geometry.getAttribute('position').count + (textureFiles ? '-uv' : '')
  primitives[shape] ??= primitive(mesh.geometry, Boolean(textureFiles))
  const matrix = mesh.matrix.clone()
  const point = mesh.position.clone()
  const transforms = []
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix)
    matrix.premultiply(mesh.matrixWorld)
    transforms.push(matrix.toArray())
    for (const position of primitives[shape].vertices) {
      point.fromArray(position).applyMatrix4(matrix)
      for (let axis = 0; axis < 3; axis++) {
        const value = point.getComponent(axis)
        min[axis] = Math.min(min[axis], value)
        max[axis] = Math.max(max[axis], value)
      }
    }
  }
  const { name, color, metalness, roughness, opacity } = mesh.material
  batches.push({ shape, finish: name, rgb: color.toArray(), roughness, metalness, opacity, transforms, textureFiles })
}
const sourceText = (await readFile(source, 'utf8')).replace(/\r\n/g, '\n')
const sourceSHA256 = createHash('sha256').update(sourceText).digest('hex')
const sourceFiles = {}
for (const name of ['zhuoyue-crest.ts','surfaces/imu-crest-colour.png','surfaces/imu-crest-finish.png']) {
  const raw = await readFile(new URL(name, source))
  const bytes = name.endsWith('.ts') ? raw.toString('utf8').replace(/\r\n/g,'\n') : raw
  sourceFiles[name] = createHash('sha256').update(bytes).digest('hex')
}
const manifest = { sourceSHA256, sourceFiles, bounds: { min, max }, primitives, batches }
await mkdir(output, { recursive: true })
await writeFile(new URL('source.json', output), JSON.stringify(manifest))
console.log(JSON.stringify({ sourceSHA256, bounds: manifest.bounds, batches: batches.length,
  instances: batches.reduce((n, batch) => n + batch.transforms.length, 0) }))
