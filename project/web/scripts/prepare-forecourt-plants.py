"""Build the two CC0 Poly Haven models into one offline GLB of editable source-derived parts."""
import argparse
import hashlib
import io
import json
import struct
import subprocess
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

WEB = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('cache', type=Path)
args = parser.parse_args()
args.cache.mkdir(parents=True, exist_ok=True)
doc = dict(asset=dict(version='2.0', generator='IMU campus / Rico Cilliers CC0 forecourt derivatives'),
           scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], textures=[], images=[],
           bufferViews=[], accessors=[], extensionsUsed=['EXT_texture_webp'])
buf = bytearray()


def fetch(dest, url, digest=None):
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        with urlopen(Request(url, headers={'User-Agent':'IMU campus educational visualization'}), timeout=180) as r:
            dest.write_bytes(r.read())
    data=dest.read_bytes()
    if digest and hashlib.md5(data).hexdigest()!=digest:
        raise ValueError('Unexpected original '+str(dest))
    return data


def block(data, target=None):
    buf.extend(bytes(-len(buf)%4))
    v=dict(buffer=0, byteOffset=len(buf), byteLength=len(data))
    if target: v['target']=target
    buf.extend(data)
    doc['bufferViews'].append(v)
    return len(doc['bufferViews'])-1


def texture(im, lossless=False):
    raw=io.BytesIO()
    im.save(raw,format='WEBP',quality=91,method=4,lossless=lossless,exact=True)
    doc['images'].append(dict(bufferView=block(raw.getvalue()),mimeType='image/webp'))
    doc['textures'].append(dict(extensions={'EXT_texture_webp':dict(source=len(doc['images'])-1)}))
    return dict(index=len(doc['textures'])-1)


def acc(data, role, idx=False):
    typ=5123 if idx and data.max()<65535 else 5125 if idx else 5126
    data=data.astype({5123:'<u2',5125:'<u4',5126:'<f4'}[typ])
    a=dict(bufferView=block(data.tobytes(),34963 if idx else 34962),componentType=typ,
           count=len(data),type=role)
    if role=='VEC3':
        a.update(min=data.min(axis=0).tolist(),max=data.max(axis=0).tolist())
    doc['accessors'].append(a)
    return len(doc['accessors'])-1


def leaf_blades(p,n,uv,tri):
    # Each source leaf is a connected mesh. Keep a spatially uniform subset
    # and its actual attachment, fold, UV and face normal. An octagonal fan
    # follows the blade outline; petioles on the woody mesh remain in 3D.
    edges=coo_matrix((np.ones(tri.size,dtype='u1'),(tri.ravel(),tri[:,[1,2,0]].ravel())),shape=(len(p),len(p)))
    _,label=connected_components(edges.tocsr(),directed=False)
    order=np.argsort(label)
    count=np.bincount(label)
    offsets=np.r_[0,np.cumsum(count)]
    rng=np.random.default_rng(25374)
    pos=[];normals=[];coords=[];triangles=[]
    angles=np.arange(8)*np.pi/4
    sample=np.stack((np.cos(angles),np.sin(angles)),axis=0)
    for k in np.flatnonzero((count>=37)&(rng.random(len(count))<.32)):
        ids=order[offsets[k]:offsets[k+1]]
        xyz=p[ids]
        centre=xyz.mean(axis=0)
        axes=np.linalg.svd(xyz-centre,full_matrices=False)[2]
        xy=(xyz-centre)@axes[:2].T
        xy/=np.maximum(np.ptp(xy,axis=0),.00001)
        support=np.argmax(xy@sample,axis=0)
        mid=np.argmin(np.linalg.norm(xy,axis=1))
        pick=ids[np.r_[mid,support]]
        base=len(pos)
        fan=(p[pick]-centre)*1.34+centre
        outward=np.cross(fan[1]-fan[0],fan[3]-fan[0])
        signs=np.sign(n[pick]@outward)[:,None]
        pos.extend(fan);normals.extend(n[pick]*np.where(signs==0,1,signs));coords.extend(uv[pick])
        triangles.extend((base,base+1+i,base+1+(i+1)%8) for i in range(8))
    return np.array(pos),np.array(normals),np.array(coords),np.array(triangles)


def reduce(p,n,uv,tri,fraction):
    data=struct.pack('<IIf',len(p),tri.size,fraction)+p.tobytes()+n.tobytes()+uv.tobytes()+tri.astype('<u4').tobytes()
    result=subprocess.run(['node',str(WEB/'scripts/simplify-forecourt.mjs')],input=data,stdout=subprocess.PIPE,check=True)
    flat=np.frombuffer(result.stdout,dtype='<u4')
    used,idx=np.unique(flat,return_inverse=True)
    return p[used],n[used],uv[used],idx.reshape(-1,3)


for name in ['tree_small_02','shrub_02']:
    api=json.loads(fetch(args.cache/(name+'.json'),'https://api.polyhaven.com/files/'+name))
    directory=args.cache/name
    src=api['gltf']['1k']['gltf']
    model=json.loads(fetch(directory/(name+'.gltf'),src['url'],src['md5']))
    for filename,entry in src['include'].items():
        fetch(directory/filename,entry['url'],entry['md5'])
    alpha_name='leaves_alpha' if name.startswith('tree') else 'Alpha'
    meta=api[alpha_name]['1k']['jpg']
    fetch(directory/'textures'/(alpha_name+'.jpg'),meta['url'],meta['md5'])
    data=(directory/model['buffers'][0]['uri']).read_bytes()

    def source_attr(i):
        a=model['accessors'][i];v=model['bufferViews'][a['bufferView']]
        count={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
        dtype={5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
        return np.frombuffer(data,dtype=dtype,offset=v.get('byteOffset',0)+a.get('byteOffset',0),
                             count=a['count']*count).reshape(-1,count)

    offset=len(doc['materials'])
    for sm in model['materials']:
        label=sm['name'];leaf='leaves' in label or 'shrub' in label
        def photo(entry):
            im=model['images'][model['textures'][entry['index']]['source']]
            return Image.open(directory/im['uri']).convert('RGB')
        old=sm['pbrMetallicRoughness']
        color=photo(old['baseColorTexture'])
        if leaf: color.putalpha(Image.open(directory/'textures'/(alpha_name+'.jpg')).convert('L'))
        normal=photo(sm['normalTexture']); normal.thumbnail((512,512))
        packed=photo(old['metallicRoughnessTexture']); packed.thumbnail((512,512))
        mat=dict(name=label,pbrMetallicRoughness=dict(baseColorTexture=texture(color),metallicFactor=0,
                 metallicRoughnessTexture=texture(packed)),normalTexture=texture(normal))
        if leaf: mat.update(doubleSided=True,alphaMode='MASK',alphaCutoff=.35)
        doc['materials'].append(mat)

    for node in model['nodes']:
        # Three source arrangements of the same shrub. Choose the two upright variants.
        if name=='shrub_02' and node['mesh'] not in [0,3]: continue
        mesh=model['meshes'][node['mesh']]
        out=[]
        for prim in mesh['primitives']:
            at=prim['attributes'];p=source_attr(at['POSITION']);n=source_attr(at['NORMAL'])
            sm=model['materials'][prim['material']]
            entry=sm['pbrMetallicRoughness']['baseColorTexture']
            uv=source_attr(at['TEXCOORD_'+str(entry.get('texCoord',0))])
            transform=entry.get('extensions',{}).get('KHR_texture_transform',{})
            uv=(uv*np.array(transform.get('scale',[1,1]))+transform.get('offset',[0,0])).astype('<f4')
            tri=source_attr(prim['indices']).reshape(-1,3)
            if sm['name'].endswith('leaves'): p,n,uv,tri=leaf_blades(p,n,uv,tri)
            else: p,n,uv,tri=reduce(p,n,uv,tri,.07 if sm['name'].endswith('branches') else .18 if sm['name'].endswith('trunk') else .55)
            out.append(dict(attributes=dict(POSITION=acc(p,'VEC3'),NORMAL=acc(n,'VEC3'),TEXCOORD_0=acc(uv,'VEC2')),
                            indices=acc(tri.ravel(),'SCALAR',True),material=offset+prim['material']))
            print(node['name'],sm['name'],len(tri))
        doc['scenes'][0]['nodes'].append(len(doc['nodes']))
        doc['nodes'].append(dict(name=node['name'],mesh=len(doc['meshes'])))
        doc['meshes'].append(dict(primitives=out))
doc['buffers']=[dict(byteLength=len(buf))]
raw=json.dumps(doc,separators=(',',':')).encode()
raw+=b' '*(-len(raw)%4);buf.extend(bytes(-len(buf)%4))
out=WEB/'src/campus/models/forecourt-plants.glb'
out.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(raw)+len(buf))+struct.pack('<I4s',len(raw),b'JSON')+raw+
                struct.pack('<I4s',len(buf),b'BIN\0')+buf)
print(out.name,out.stat().st_size,hashlib.sha256(out.read_bytes()).hexdigest())
