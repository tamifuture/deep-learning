import {MeshoptSimplifier} from 'three/addons/libs/meshopt_simplifier.module.js'
import {readFileSync} from 'node:fs'
await MeshoptSimplifier.ready
const input=readFileSync(0)
const vertexCount=input.readUInt32LE(0),indexCount=input.readUInt32LE(4)
const floats=3*vertexCount
const src=input.buffer.slice(input.byteOffset,input.byteOffset+input.byteLength)
const positions=new Float32Array(src,8,floats),normals=new Float32Array(src,8+floats*4,floats)
const indices=new Uint32Array(src,8+floats*8,indexCount)
const target=3*Math.floor(indexCount*.36/3)
const [result]=MeshoptSimplifier.simplifyWithAttributes(indices,positions,3,normals,3,[.12,.12,.12],
  null,target,.018,['Permissive'])
process.stdout.write(Buffer.from(result.buffer,result.byteOffset,result.byteLength))
