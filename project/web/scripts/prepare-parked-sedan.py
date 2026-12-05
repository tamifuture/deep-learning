"""Rebuild the CC0 Innerscene sedan with world transforms baked and one primitive per finish.
The pinned original remains editable. Run from any directory with NumPy and SciPy installed.
"""
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import struct
import subprocess
from urllib.request import Request, urlopen

import numpy as np
from scipy.spatial.transform import Rotation

ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/'references/local/exhibition-props/sedan.glb'
OUT=ROOT/'web/src/campus/models/parked-sedan.glb'
URL='https://files.innerscene.com/library/white-four-door-sedan-1f271353/726f282367fb68e038d8/white-four-door-sedan.glb'
if not SOURCE.exists():
    SOURCE.parent.mkdir(parents=True,exist_ok=True)
    with urlopen(Request(URL,headers={'User-Agent':'IMU campus educational scene'}),timeout=60) as request:
        SOURCE.write_bytes(request.read())
data=SOURCE.read_bytes()
assert sha256(data).hexdigest()=='177816bdd8a96f12b2356a806684f241c0c9121e905ad04fc5d3834c9b125a74'
size=struct.unpack_from('<I',data,12)[0]
src=json.loads(data[20:20+size])
binary=data[28+size:]
fields={'SCALAR':1,'VEC2':2,'VEC3':3}
dtypes={5126:'<f4',5123:'<u2',5125:'<u4'}
def view(i):
    b=src['bufferViews'][i];off=b.get('byteOffset',0)
    return binary[off:off+b['byteLength']]
def attr(i):
    a=src['accessors'][i]
    return np.frombuffer(view(a['bufferView']),dtype=dtypes[a['componentType']],offset=a.get('byteOffset',0),
                         count=a['count']*fields[a['type']]).reshape(a['count'],-1)

groups=defaultdict(list)
raw_triangles=0
def gather(index,parent):
    global raw_triangles
    node=src['nodes'][index]
    if 'matrix' in node:
        local=np.array(node['matrix']).reshape((4,4),order='F')
    else:
        local=np.eye(4);local[:3,:3]=Rotation.from_quat(node.get('rotation',[0,0,0,1])).as_matrix()@np.diag(node.get('scale',[1,1,1]))
        local[:3,3]=node.get('translation',[0,0,0])
    world=parent@local
    if 'mesh' in node:
        for p in src['meshes'][node['mesh']]['primitives']:
            at=p['attributes'];pos=attr(at['POSITION'])@world[:3,:3].T+world[:3,3]
            normal=attr(at['NORMAL'])@np.linalg.inv(world[:3,:3])
            normal/=np.maximum(np.linalg.norm(normal,axis=1,keepdims=True),1e-8)
            tri=attr(p['indices']).reshape(-1,3)
            raw_triangles+=len(tri)
            if np.linalg.det(world[:3,:3])<0: tri=tri[:,::-1]
            groups[p['material']].append((pos,normal,attr(at['TEXCOORD_0']),tri))
    for child in node.get('children',[]):gather(child,world)
for idx in src['scenes'][src.get('scene',0)]['nodes']:gather(idx,np.eye(4))
doc={'asset':{'version':'2.0','generator':'IMU Campus / CC0 Innerscene reduction'},
     'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'Parked four-door sedan'}],
     'meshes':[{'primitives':[]}],'materials':src['materials'],'textures':src['textures'],'samplers':src['samplers'],
     'images':[],'bufferViews':[],'accessors':[],'extensionsUsed':['KHR_materials_clearcoat']}
buf=bytearray()
def block(raw,target=None):
    buf.extend(bytes((-len(buf))%4))
    record={'buffer':0,'byteOffset':len(buf),'byteLength':len(raw)}
    if target:record['target']=target
    buf.extend(raw);doc['bufferViews'].append(record);return len(doc['bufferViews'])-1
def accessor(vec,component,kind,target,bounds=False):
    a={'bufferView':block(vec.astype(dtypes[component]).tobytes(),target),'componentType':component,
       'count':len(vec),'type':kind}
    if bounds:a.update(min=vec.min(0).tolist(),max=vec.max(0).tolist())
    doc['accessors'].append(a);return len(doc['accessors'])-1
for im in src['images']:
    doc['images'].append({'bufferView':block(view(im['bufferView'])),'mimeType':im['mimeType']})
for m in doc['materials']:
    name=m['name'].split('.')[0]
    m['name']='sedan-'+name
    extensions=m.pop('extensions',{})
    if name=='paint':
        m['extensions']={'KHR_materials_clearcoat':extensions['KHR_materials_clearcoat']}
        m['pbrMetallicRoughness']['metallicFactor']=.37
    if name in ['glass','clearlens']:
        m['alphaMode']='BLEND';m['doubleSided']=False
        m['pbrMetallicRoughness']['baseColorFactor']=[1,1,1,.46 if name=='glass' else .35]
    if name=='redlens':m['pbrMetallicRoughness']['roughnessFactor']=.22

triangles=0;total_vertices=0
all_points=np.concatenate([piece[0] for parts in groups.values() for piece in parts])
low=all_points.min(0);high=all_points.max(0)
origin=np.array([(low[0]+high[0])/2,low[1],(low[2]+high[2])/2])
for material,parts in sorted(groups.items()):
    vertices=[];normals=[];uvs=[];faces=[];offset=0
    for p,n,uv,ix in parts:
        # Keep hard normal edges. Merge sub-centimetre rim / grille / tyre tessellation
        # before joining the pieces, so adjacent independent parts retain their seams.
        pitch=.014 if doc['materials'][material]['name'] in ['sedan-rubber','sedan-chrome','sedan-black'] else .009
        keys=np.column_stack([np.rint(p/pitch),np.rint(n/.19)]).astype(np.int32)
        _,inv=np.unique(keys,axis=0,return_inverse=True);count=np.bincount(inv)
        def mean(v):return np.column_stack([np.bincount(inv,weights=v[:,i])/count for i in range(v.shape[1])])
        pos=mean(p);nr=mean(n);nr/=np.maximum(np.linalg.norm(nr,axis=1,keepdims=True),1e-8)
        idx=inv[ix];keep=(idx[:,0]!=idx[:,1])&(idx[:,1]!=idx[:,2])&(idx[:,0]!=idx[:,2]);idx=idx[keep]
        if not len(idx):continue
        used,newidx=np.unique(idx.ravel(),return_inverse=True)
        faces.append(newidx.reshape(-1,3)+offset);offset+=len(used)
        vertices.append(pos[used]-origin);normals.append(nr[used]);uvs.append(mean(uv)[used])
    pos=np.concatenate(vertices).astype('<f4');normals=np.concatenate(normals).astype('<f4');uv=np.concatenate(uvs);faces=np.concatenate(faces)
    source=struct.pack('<II',len(pos),faces.size)+pos.tobytes()+normals.tobytes()+faces.astype('<u4').tobytes()
    reduced=subprocess.run(['node',str(ROOT/'web/scripts/simplify-sedan.mjs')],input=source,capture_output=True,check=True)
    used,remapped=np.unique(np.frombuffer(reduced.stdout,dtype='<u4'),return_inverse=True)
    pos,normals,uv,faces=pos[used],normals[used],uv[used],remapped.reshape(-1,3)
    ix=accessor(faces.ravel(),5123 if len(pos)<65536 else 5125,'SCALAR',34963)
    attrs={'POSITION':accessor(pos,5126,'VEC3',34962,True),'NORMAL':accessor(normals,5126,'VEC3',34962),
           'TEXCOORD_0':accessor(uv,5126,'VEC2',34962)}
    doc['meshes'][0]['primitives'].append({'attributes':attrs,'indices':ix,'material':material})
    triangles+=len(faces);total_vertices+=len(pos)
buf.extend(bytes((-len(buf))%4));doc['buffers']=[{'byteLength':len(buf)}]
header=json.dumps(doc,separators=(',',':')).encode();header+=b' '*((-len(header))%4)
output=struct.pack('<4sII',b'glTF',2,28+len(header)+len(buf))+struct.pack('<I4s',len(header),b'JSON')+header+struct.pack('<I4s',len(buf),b'BIN\x00')+buf
OUT.parent.mkdir(exist_ok=True);OUT.write_bytes(output)
print('size m',high-low,'source triangles',raw_triangles,'final triangles',triangles,'vertices',total_vertices,'bytes',len(output),'sha256',sha256(output).hexdigest())
