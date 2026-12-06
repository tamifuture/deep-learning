import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

function readGLB(url:URL){
  const bytes=readFileSync(url)
  assert.equal(bytes.toString('ascii',0,4),'glTF')
  assert.equal(bytes.readUInt32LE(4),2)
  assert.equal(bytes.readUInt32LE(8),bytes.length)
  const jsonBytes=bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.toString('utf8',20,20+jsonBytes))
  const binaryOffset=28+jsonBytes,binaryLength=bytes.readUInt32LE(20+jsonBytes)
  assert.equal(binaryOffset+binaryLength,bytes.length)
  return {bytes,doc,binaryOffset,binaryLength}
}

const asset=readGLB(new URL('../public/models/forge/viewmodel.glb',import.meta.url))
const {bytes,doc,binaryOffset,binaryLength}=asset

test('the sole R-24 model has complete offline geometry, UVs, normals and embedded PBR images',()=>{
  assert.match(doc.asset.copyright,/Original R-24/)
  assert.equal(doc.buffers.length,1)
  assert.equal(doc.buffers[0].uri,undefined)
  assert.ok(!doc.extensionsRequired?.some((name:string)=>/Draco|meshopt|KTX2/i.test(name)))
  let triangles=0,textured=0
  for(const mesh of doc.meshes){
    assert.ok(mesh.primitives.length>0)
    for(const primitive of mesh.primitives){
      const position=doc.accessors[primitive.attributes.POSITION]
      const normal=doc.accessors[primitive.attributes.NORMAL]
      assert.ok(position.count>0)
      assert.equal(position.count,normal.count)
      assert.ok(primitive.attributes.TEXCOORD_0!==undefined,'every visible primitive needs editable UVs')
      assert.ok(position.min.every(Number.isFinite)&&position.max.every(Number.isFinite))
      assert.ok(primitive.indices!==undefined)
      triangles+=doc.accessors[primitive.indices].count/3
      const material=doc.materials[primitive.material]
      assert.ok(material.pbrMetallicRoughness)
      if(material.pbrMetallicRoughness.baseColorTexture){
        textured++
        assert.ok(material.pbrMetallicRoughness.metallicRoughnessTexture)
        assert.ok(material.normalTexture)
      }
    }
  }
  assert.ok(triangles>10000,'the silhouette and layered mechanical parts must be real geometry')
  assert.ok(textured>=4,'coated metal, machined steel, polymer and rubber need separate PBR surfaces')
  assert.ok(doc.images.length>=12)
  for(const image of doc.images){
    assert.equal(image.uri,undefined)
    assert.equal(image.mimeType,'image/png')
    const view=doc.bufferViews[image.bufferView]
    assert.ok(view.byteOffset+view.byteLength<=binaryLength)
    const pixels=bytes.subarray(binaryOffset+view.byteOffset,binaryOffset+view.byteOffset+view.byteLength)
    assert.equal(pixels.readUInt32BE(0),0x89504e47)
    const width=pixels.readUInt32BE(16),height=pixels.readUInt32BE(20)
    assert.ok(width>=512&&height>=512)
    assert.equal(width,height)
    assert.equal(width&(width-1),0)
  }
})

test('the exported origin, forward axis and animation/effect hooks are valid',()=>{
  const nodes=new Map(doc.nodes.map((node:any)=>[node.name,node]))
  for(const name of ['ViewModel','AimPoint','Muzzle','EjectionPort','Magazine','ChargingHandle','Bolt','Trigger'])assert.ok(nodes.has(name),name)
  const root=nodes.get('ViewModel')
  assert.ok(!root.scale||root.scale.every((value:number)=>Math.abs(value-1)<1e-6))
  const muzzle=nodes.get('Muzzle'),aim=nodes.get('AimPoint'),magazine=nodes.get('Magazine')
  assert.ok(muzzle.translation[2]<-.45,'the muzzle must face glTF -Z')
  assert.ok(Math.abs(muzzle.translation[0])<1e-5&&muzzle.translation[1]>.04)
  assert.ok(aim.translation[1]>.15&&aim.translation[2]>0,'the optic is above and behind the bore')
  assert.ok(magazine.translation[1]<0&&magazine.children.length>0)
  for(const name of ['ChargingHandle','Bolt','Trigger'])assert.ok(Number.isInteger(nodes.get(name).mesh),name+' must remain independently editable/animated')
  assert.equal(existsSync(new URL('../public/models/forge/laser.glb',import.meta.url)),false)
  assert.equal(existsSync(new URL('../public/models/forge/plasma.glb',import.meta.url)),false)
})

test('the editable Blender authority is present beside its reproducible generator',()=>{
  const master=readFileSync(new URL('../../assets/blender/forge-viewmodel.blend',import.meta.url))
  assert.equal(master.toString('ascii',0,7),'BLENDER')
  assert.ok(master.length>1000000)
  const generator=readFileSync(new URL('../../assets/blender/generate_forge_viewmodel.py',import.meta.url),'utf8')
  assert.match(generator,/export_scene\.gltf/)
  assert.match(generator,/AimPoint/)
  assert.match(generator,/No downloaded or commercial game assets/)
})
