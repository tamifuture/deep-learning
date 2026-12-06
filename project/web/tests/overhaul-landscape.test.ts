import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import {addForecourtPaverRelief} from '../src/campus/forecourt-pavers.ts'
import {addPlazaLandscape} from '../src/campus/plaza-landscape.ts'

test('walking slabs have an actual bevel below the puddle surface and metre-registered top UVs',()=>{
  const group=new THREE.Group()
  addForecourtPaverRelief(group,new THREE.MeshStandardMaterial())
  const stone=group.children[0] as THREE.Mesh<THREE.BufferGeometry>
  const p=stone.geometry.getAttribute('position'),n=stone.geometry.getAttribute('normal'),uv=stone.geometry.getAttribute('uv')
  assert.ok(p.count>1000)
  for(let i=0;i<p.count;i++) {
    assert.ok(p.getY(i)>.012 && p.getY(i)<.025,'slab protrudes through water or mortar')
    assert.ok(Math.abs(uv.getX(i)-p.getX(i))<1e-5 && Math.abs(uv.getY(i)+p.getZ(i))<1e-5)
    if(i%10>=5)assert.ok(n.getY(i)>.999,'dressed face tilted like a split tile')
  }
})

test('physical gutter parts have a bottom, two lower ribs, and a distinct grate surface',()=>{
  const group=new THREE.Group()
  addPlazaLandscape(group,[],()=>{})
  group.updateMatrixWorld(true)
  const coord=new THREE.Vector3(),matrix=new THREE.Matrix4()
  function elevation(name:string) {
    const mesh=group.getObjectByName('南横路 '+name) as THREE.InstancedMesh
    assert.ok(mesh?.isInstancedMesh)
    mesh.getMatrixAt(0,matrix)
    return coord.setFromMatrixPosition(matrix).y
  }
  assert.ok(elevation('泄水孔')<elevation('沟底横撑'))
  assert.ok(elevation('沟底横撑')+.018<elevation('横向箅条'))
})

test('the distributable plant has independent tree wood, masked lamina, and two shrub variants',()=>{
  const buffer=readFileSync(new URL('../src/campus/models/forecourt-plants.glb',import.meta.url))
  assert.equal(buffer.toString('ascii',0,4),'glTF')
  assert.equal(buffer.readUInt32LE(8),buffer.length)
  const glb=JSON.parse(buffer.toString('utf8',20,20+buffer.readUInt32LE(12)))
  assert.deepEqual(glb.nodes.map((n:{name:string})=>n.name),['tree_small_02_LOD0','shrub_02_a','shrub_02_d'])
  for(const m of glb.materials) {
    assert.ok(m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture)
    if(/leaves|shrub/.test(m.name))assert.ok(m.doubleSided && m.alphaMode==='MASK')
  }
  const triangles=glb.meshes[0].primitives.reduce((s:number,p:{indices:number})=>s+glb.accessors[p.indices].count/3,0)
  assert.ok(triangles<50000 && triangles>10000)
})
