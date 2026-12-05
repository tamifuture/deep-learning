import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js'
import { readFileSync } from 'node:fs'
await MeshoptSimplifier.ready
const bytes=readFileSync(0)
const vertices=bytes.readUInt32LE(),length=bytes.readUInt32LE(4),fraction=bytes.readFloatLE(8)
const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
const coordinates=new Float32Array(buffer,12,vertices*3)
const normals=new Float32Array(buffer,12+vertices*12,vertices*3)
const uv=new Float32Array(buffer,12+vertices*24,vertices*2)
const attributes=new Float32Array(vertices*5)
for(let i=0;i<vertices;i++) {
  attributes.set(normals.subarray(i*3,i*3+3),i*5)
  attributes.set(uv.subarray(i*2,i*2+2),i*5+3)
}
const indices=new Uint32Array(buffer,12+vertices*32,length)
const [result]=MeshoptSimplifier.simplifyWithAttributes(indices,coordinates,3,attributes,5,[.05,.05,.05,.025,.025],
  null,Math.floor(length*fraction/3)*3,.04,['Permissive','Prune'])
process.stdout.write(Buffer.from(result.buffer,result.byteOffset,result.byteLength))
