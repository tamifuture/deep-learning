import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import * as THREE from 'three'
import {addStreetBuildings} from '../src/campus/sports-street-buildings.ts'
import {WALKER_RADIUS} from '../src/movement.ts'

const group=new THREE.Group(), blocked=addStreetBuildings(group)
group.updateMatrixWorld(true)
const source=JSON.parse(readFileSync(new URL('../../references/sports-street/osm-control.geojson',import.meta.url),'utf8'))
function collection(rawId:number):number[][]{
  return source.features.find((f:{id:string})=>f.id==='way/'+rawId).properties.local_xz
}
function roof(x:number,z:number){
  return new THREE.Raycaster(new THREE.Vector3(x,105,z),new THREE.Vector3(0,-1,0)).intersectObject(group)[0]?.point.y
}
function hitX(x:number,z:number,sign:number){
  return new THREE.Raycaster(new THREE.Vector3(x,1.65,z),new THREE.Vector3(sign,0,0)).intersectObject(group)[0]?.point.x
}

test('the stepped west block keeps the side street and courtyard open on foot',()=>{
  assert.ok(blocked(185,-241,WALKER_RADIUS))
  assert.ok(blocked(170,-215,WALKER_RADIUS))
  for(const [x,z] of [[207.9,-241],[201,-208],[192,-210],[168,-241]])
    assert.equal(blocked(x,z,WALKER_RADIUS),false)
  const facade=hitX(202,-240,-1)
  assert.ok(facade>195.15&&facade<195.65)
  assert.equal(blocked(195.5+.20,-240,WALKER_RADIUS),true)
  assert.equal(blocked(195.5+.65,-240,WALKER_RADIUS),false)
})

test('the accessible greenhouse west face and its low greenhouse roof follow the OSM control',()=>{
  const ring=collection(1263803740)
  const west=(ring[0][0]+ring[1][0])/2, z=(ring[0][1]+ring[1][1])/2
  assert.ok(Math.abs(hitX(208,z,1)-west)<.13)
  assert.equal(blocked(west-1,z,WALKER_RADIUS),false)
  assert.equal(blocked(west+.02,z,WALKER_RADIUS),true)
  assert.ok(roof(230,-305.4)>5.1&&roof(230,-308.9)<3.8)
  assert.equal(blocked(209,-327,WALKER_RADIUS),false)
})

test('all four mapped upper retail blocks stand separately above the continuous podium',()=>{
  for(let id=1264386925;id<=1264386928;id++){
    const ring=collection(id),x=ring.reduce((s,p)=>s+p[0],0)/ring.length
    assert.ok(roof(x,-400)>70)
  }
  for(const x of [165,230,292]){
    assert.ok(roof(x,-400)>8&&roof(x,-400)<12)
  }
})
