"""Paints over the eyes in Ruffo's texture, so the only eyes he has are the moving ones from src/render/face.ts.

The Meshy model comes with eyes painted on. The game lays movable eyes over them; whenever an edge did not fit, the
painted ones showed next to them. This replaces the painted whites and pupils with the feather blue around them and
writes the picture back into the GLB in place. Run once on a fresh export of the model:

  npx @gltf-transform/cli@4 dequantize ruffo.glb /tmp/plain.glb
  python3 -I tools/ruffo-eyes.py /tmp/plain.glb public/models/ruffo.glb
"""
import io, json, struct, sys
import numpy as np, cv2
from PIL import Image

T = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
N = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

def read(path):
    d = open(path, 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    return json.loads(d[20:20 + n]), bytearray(d[20 + n + 8:])

def accessor(g, b, i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]
    t = np.dtype(T[a['componentType']]); k = N[a['type']]; size = t.itemsize * k
    raw = np.frombuffer(bytes(b), np.uint8, offset=v.get('byteOffset', 0) + a.get('byteOffset', 0))
    st = v.get('byteStride', size)
    return np.lib.stride_tricks.as_strided(raw, (a['count'], size), (st, 1)).copy().view(t).reshape(a['count'], k)

plain, plain_bin = read(sys.argv[1])
prim = plain['meshes'][0]['primitives'][0]
pos, uv, tri = (accessor(plain, plain_bin, i) for i in (prim['attributes']['POSITION'], prim['attributes']['TEXCOORD_0'], prim['indices']))
tri = tri.reshape(-1, 3)
skin = plain['skins'][0]
head = next(i for i, j in enumerate(skin['joints']) if plain['nodes'][j]['name'].endswith('Head'))
to_head = accessor(plain, plain_bin, skin['inverseBindMatrices']).reshape(-1, 4, 4)[head].T
p = (to_head @ np.c_[pos, np.ones(len(pos))].T).T[:, :3]

out = sys.argv[2]
g, b = read(out)
tex = g['textures'][g['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]
image = g['images'][tex.get('source', tex.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))]
view = g['bufferViews'][image['bufferView']]
start, length = view.get('byteOffset', 0), view['byteLength']
img = np.array(Image.open(io.BytesIO(bytes(b[start:start + length]))).convert('RGB'))
H = img.shape[0]

# The texels that lie on the eyes, found through the mesh (head bone space, see EYES in face.ts).
zone = np.zeros((H, H), np.uint8)
x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
inside = (x > 0.0) & (x < 0.17) & (y > -0.2) & (y < -0.06) & (z > 0.05) & (z < 0.2)
for f in tri[inside[tri].all(1)]:
    cv2.fillConvexPoly(zone, np.round(uv[f] * H - 0.5).astype(np.int32), 1)
hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)
painted = (((hsv[..., 1] < 95) & (hsv[..., 2] > 95)) | (hsv[..., 2] < 62)) & (zone > 0)
near = cv2.dilate(zone, np.ones((3, 3), np.uint8)) > 0
eye = (cv2.dilate(painted.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & near
blue = (zone > 0) & ~eye & (hsv[..., 0] > 95) & (hsv[..., 0] < 125) & (hsv[..., 1] > 110)
feather = np.median(img[blue], axis=0)
# The yellow of the bill stays; everything else that belonged to an eye turns blue.
yellow = (hsv[..., 0] > 12) & (hsv[..., 0] < 35) & (hsv[..., 1] > 110)
img[eye & ~(yellow & ~painted)] = feather
print('feather', feather, 'texels', int(eye.sum()))

for q in range(90, 40, -2):
    f = io.BytesIO(); Image.fromarray(img).save(f, 'WEBP', quality=q, method=6)
    if f.tell() <= length: break
else: sys.exit('the new picture does not fit')
b[start:start + length] = f.getvalue() + bytes(length - f.tell())
view['byteLength'] = f.tell()
j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
open(out, 'wb').write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(j) + 8 + len(b)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(b), b'BIN\0') + b)
Image.fromarray(img).save('/tmp/eye/tex.png')
print('quality', q, 'bytes', f.tell(), 'of', length)
