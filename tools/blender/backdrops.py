"""Renders the islands, mountains and boats behind the track, one card at a time, each alone on a transparent ground.

Run:  /opt/bpy/bin/python tools/blender/backdrops.py <card> <out dir> [share of full size] [samples]
      cards: see CARDS at the end of this file

Writes <card>.png, cut to its own size, and <card>.json: its size in metres, where its foot stands and its windows.
tools/backdrops.py paints them over and packs them; src/render/backdrop.ts stands them on the sea of the game.
The camera looks level from 7 m above the sea; the sea itself cuts everything off at z = 0. Blender axes: x right,
y away from the camera, z up, metres.
"""
import json
import math
import random
import sys

import bpy  # first: it puts Blender's own modules on the path
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise

V = Vector
W, H, HORIZON = 1888, 700, 0.82
EYE, FOV = 7.0, math.radians(58)
#: Half the picture's width at distance 1.
SPAN = math.tan(FOV / 2)

MATS = {}
WINDOWS = []
#: Named spots the game needs to find on a card: the crater, the lamp of the lighthouse.
MARKS = {}


def lin(hexa):
    hexa = hexa.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(hexa[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def mixc(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(x * (1 - t) + y * t for x, y in zip(a, b))


def n3(x, y, z, f=1.0, s=0.0):
    return noise.noise(V((x * f + s * 13.7, y * f - s * 7.3, z * f + s * 3.1)))


def fbm(x, y, z, f, s, octaves=4):
    v, a, total = 0.0, 1.0, 0.0
    for _ in range(octaves):
        v += a * n3(x, y, z, f, s)
        total += a
        a *= 0.5
        f *= 2.1
    return v / total


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- materials
def paint(name='paint', rough=0.9, grain=0.12, scale=1.2, glow=None):
    """Vertex colours with a soft hand-painted mottling."""
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.2
    col = nt.nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Col'
    noise_n = nt.nodes.new('ShaderNodeTexNoise')
    noise_n.inputs['Scale'].default_value = scale
    noise_n.inputs['Detail'].default_value = 5
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    nt.links.new(geo.outputs['Position'], noise_n.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value, ramp.inputs['From Max'].default_value = 0.3, 0.7
    ramp.inputs['To Min'].default_value, ramp.inputs['To Max'].default_value = 1 - grain, 1 + grain
    nt.links.new(noise_n.outputs['Fac'], ramp.inputs['Value'])
    mul = nt.nodes.new('ShaderNodeVectorMath')
    mul.operation = 'SCALE'
    nt.links.new(col.outputs['Color'], mul.inputs[0])
    nt.links.new(ramp.outputs['Result'], mul.inputs['Scale'])
    nt.links.new(mul.outputs['Vector'], b.inputs['Base Color'])
    if glow:
        b.inputs['Emission Strength'].default_value = glow
        nt.links.new(col.outputs['Color'], b.inputs['Emission Color'])
    MATS[name] = m
    return m


def obj(name, verts, faces, cols, mat=None, flat=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    if not flat:
        mesh.shade_smooth()
    attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    if callable(cols):
        cols = [cols(V(v)) for v in verts]
    elif len(cols) == 3 and not isinstance(cols[0], (tuple, list)):
        cols = [cols] * len(verts)
    attr.data.foreach_set('color', np.array([(*c, 1.0) for c in cols], np.float32).ravel())
    mesh.materials.append(mat or paint())
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    return o


# ---------------------------------------------------------------- shapes
def box_mesh(w, d, h, bevel=0.06):
    """A box standing on the origin."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = V((v.co.x * w, v.co.y * d, (v.co.z + 0.5) * h))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, w / 4, d / 4, h / 4), segments=2, affect='EDGES', profile=0.5)
    out = [v.co.copy() for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return out


def ball_mesh(sub=3):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    out = [v.co.copy() for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return out


def lathe(profile, seg=24):
    """(radius, height) pairs turned round the z axis."""
    verts = [V((math.cos(i / seg * math.tau) * r, math.sin(i / seg * math.tau) * r, z)) for r, z in profile for i in range(seg)]
    faces = [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(len(profile) - 1) for i in range(seg)]
    faces.append(tuple(range((len(profile) - 1) * seg, len(profile) * seg)))
    return verts, faces


class Bag:
    """Many small shapes in one object."""

    def __init__(self, name, mat=None, flat=False):
        self.name, self.mat, self.flat = name, mat, flat
        self.v, self.f, self.c = [], [], []

    def add(self, mesh, col, at=(0, 0, 0), turn=0.0, scale=1.0, tilt=0.0, roll=0.0):
        verts, faces = mesh
        s = V((scale, scale, scale)) if isinstance(scale, (int, float)) else V(scale)
        m = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(tilt, 4, 'X') @ Matrix.Rotation(roll, 4, 'Y')
        base = len(self.v)
        for v in verts:
            q = V((v.x * s.x, v.y * s.y, v.z * s.z))
            self.v.append(m @ q)
            self.c.append(col(v) if callable(col) else col)
        self.f += [tuple(base + i for i in f) for f in faces]

    def done(self):
        return obj(self.name, self.v, self.f, self.c, self.mat, self.flat) if self.v else None


BALL2, BALL3 = ball_mesh(2), ball_mesh(3)


def px(u, dist):
    """World x of a pixel column (0 … 1888) at a distance from the camera."""
    return (u / W * 2 - 1) * SPAN * dist


def high(v, dist):
    """World height of a pixel row (0 = top … 700) at a distance."""
    return EYE + (HORIZON * H - v) / (W / 2) * SPAN * dist


# ---------------------------------------------------------------- land
def land(name, u0, u1, dist, depth, top, seed, colour, nx=260, ny=90, cliff=0.12, rough=0.16, terraces=0.0, foot=1.2, steep_t=0.045):
    """An island between two pixel columns. top(s, t) is its height in pixels above the horizon (s along 0–1, t from the
    shore 0 to the back 1); colour(z, steep, s, t, noise) paints it."""
    x0, x1 = px(u0, dist), px(u1, dist)
    unit = SPAN * dist / (W / 2)
    size = (x1 - x0)
    verts, info = [], []
    for j in range(ny + 1):
        t = j / ny
        for i in range(nx + 1):
            s = i / nx
            # A wavy shore.
            sx = x0 + size * s
            shore = fbm(sx / size * 7, 0, 0, 1.0, seed, 3) * depth * 0.16
            y = dist + shore + depth * t
            rim = min(smooth(0, cliff, s), smooth(0, cliff, 1 - s))
            rise = smooth(0.0, steep_t * (1 + 0.8 * n3(sx / size * 9, 0, 0, 1.0, seed + 2)), t) * rim
            z = top(s, t) * unit * rise
            wob = fbm(sx, y, 0, 6.0 / size, seed + 3, 5)
            z *= 1 + wob * rough * 2.2
            if terraces and z > 0:
                step = terraces * unit
                k = z / step
                z = step * (math.floor(k) + smooth(0.55, 1.0, k - math.floor(k)))
            z -= foot * (1 - smooth(0, 0.04, min(rise, 1)))
            verts.append(V((sx, y, z)))
            info.append((s, t))
    faces = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    # Rocky relief along the steep parts, pushed out along the normal.
    mesh = bpy.data.meshes.new('tmp')
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.update()
    normals = [v.normal.copy() for v in mesh.vertices]
    bpy.data.meshes.remove(mesh)
    out, cols = [], []
    f = 9.0 / size
    for v, n, (s, t) in zip(verts, normals, info):
        steep = 1 - max(0.0, n.z)
        ridge = 1 - abs(fbm(v.x * 1.4, v.y * 1.4, v.z * 0.5, f * 3.2, seed + 9, 4)) * 2.4
        q = v + n * (ridge * steep * size * 0.012)
        out.append(q)
        cols.append(colour(q.z / unit, steep, s, t, fbm(v.x, v.y, v.z, f * 2.2, seed + 21, 3)))
    o = obj(name, out, faces, cols)
    o['unit'] = unit
    o.data['grid'] = 1
    ground = np.array([(v.x, v.y, v.z) for v in out], np.float64).reshape(ny + 1, nx + 1, 3)

    def at(s, t):
        """The ground at (s, t)."""
        a, b = min(nx - 1, max(0, s * nx)), min(ny - 1, max(0, t * ny))
        i, j = int(a), int(b)
        return V(ground[j, i])
    return at, unit


def rock_paint(light, mid, dark, green=None, green_dark=None, line=0.42, wet='#4a4038', strata=0.0):
    light, mid, dark, wet = lin(light), lin(mid), lin(dark), lin(wet)
    g = lin(green) if green else None
    gd = lin(green_dark) if green_dark else g

    def f(z, steep, s, t, n):
        c = mixc(mid, light, 0.5 + n * 1.3)
        c = mixc(c, dark, max(0.0, -n) * 1.2 + (0.5 + 0.5 * math.sin(z * 0.35 + n * 5)) * strata)
        if g:
            c = mixc(c, mixc(g, gd, 0.5 - n * 1.6), smooth(line + 0.12, line - 0.12, steep + n * 0.25) * smooth(5, 16, z))
        return mixc(wet, c, smooth(0.5, 9, z + n * 5))
    return f


def blob_tree(bag, trunk, at, size, seed, greens=('#3f7a2f', '#6fae3f'), slim=1.0):
    """A round, clumpy tree."""
    r = random.Random(seed)
    a, b = lin(greens[0]), lin(greens[1])
    trunk.add(lathe([(0.09, 0), (0.06, 0.6)], 7), lin('#6b4a2e'), at, scale=size)
    for i in range(7):
        ang, up = r.uniform(0, math.tau), r.uniform(0.45, 1.0)
        rad = r.uniform(0.0, 0.28) * slim
        k = r.uniform(0.24, 0.36) * size
        bag.add(BALL2, lambda v, sd=seed + i: mixc(a, b, 0.5 + 0.5 * v.z + 0.4 * n3(v.x, v.y, v.z, 2.5, sd)), V(at) + V((math.cos(ang) * rad, math.sin(ang) * rad, up)) * size, scale=(k * slim, k * slim, k))


def cypress(bag, at, size, seed):
    a, b = lin('#23512c'), lin('#4d8a3c')
    prof = [(0.02, 0), (0.13, 0.12), (0.155, 0.35), (0.13, 0.62), (0.07, 0.88), (0.0, 1.05)]
    v, f = lathe(prof, 12)
    v = [q * 1.0 + V((q.x, q.y, 0)) * n3(q.x * 9, q.y * 9, q.z * 5, 1, seed) * 0.5 for q in v]
    bag.add((v, f), lambda q: mixc(a, b, 0.45 + 0.6 * n3(q.x * 8, q.y * 8, q.z * 6, 1, seed) + 0.3 * q.z), at, scale=size)


def rocks(name, spots, light, dark, seed):
    r = random.Random(seed)
    bag = Bag(name)
    a, b = lin(light), lin(dark)
    for i, (x, y, k) in enumerate(spots):
        sd = seed + i * 3.1
        verts, faces = BALL3
        q = [v * (1 + 0.35 * n3(v.x, v.y, v.z, 1.3, sd) + 0.12 * n3(v.x, v.y, v.z, 3.5, sd)) for v in verts]
        bag.add((q, faces), lambda v, sd=sd: mixc(b, a, 0.35 + 0.5 * v.z + 0.5 * n3(v.x, v.y, v.z, 2, sd)), (x, y, -0.1 * k), turn=r.uniform(0, 6), scale=(k, k * 0.8, k * r.uniform(0.55, 0.95)))
    return bag.done()


def window(at, w, h):
    """Remember a lit window: centre and size in metres, facing the camera."""
    WINDOWS.append((V(at), w, h))


def boat(at, k, turn, hull='#f4f0e6', trim='#2f6fb8', sail=True):
    """A small sailing boat."""
    bag = Bag('boat')
    n, m = 14, 6
    verts, faces = [], []
    for i in range(n + 1):
        u = i / n * 2 - 1
        half = 0.52 * (1 - abs(u) ** 2.6) ** 0.7 if abs(u) < 1 else 0.0
        for j in range(m + 1):
            a = j / m * math.pi
            verts.append(V((u * 1.7, -math.cos(a) * half, 0.55 + 0.28 * abs(u) ** 2.2 - math.sin(a) * 0.62 * (1 - abs(u) ** 3))))
    for i in range(n):
        for j in range(m):
            p = i * (m + 1) + j
            faces.append((p, p + 1, p + m + 2, p + m + 1))
    hc, tc = lin(hull), lin(trim)
    bag.add((verts, faces), lambda v: tc if v.z > 0.5 else hc if v.z > 0.12 else lin('#a83a2c'), at, turn, k)
    bag.add(box_mesh(3.0, 0.75, 0.05), lin('#a87a48'), V(at) + V((0, 0, 0.5 * k)), turn, k)
    if sail:
        bag.add(lathe([(0.045, 0), (0.03, 3.3)], 7), lin('#8a6238'), V(at) + V((0, 0, 0.5 * k)), turn, k)
        s1 = [V((0.08, 0, 0.75)), V((0.08, 0, 3.2)), V((1.55, 0.1, 0.8)), V((0.65, 0.2, 1.5))]
        s2 = [V((-0.08, 0, 1.0)), V((-0.08, 0, 2.9)), V((-1.5, 0.1, 0.85)), V((-0.6, 0.2, 1.4))]
        for s in (s1, s2):
            bag.add((s, [(0, 1, 3), (1, 2, 3), (2, 0, 3)]), lin('#fbf5e6'), V(at) + V((0, 0, 0.5 * k)), turn, k)
    else:
        bag.add(box_mesh(0.9, 0.62, 0.6), hc, V(at) + V((0, 0, 0.5 * k)), turn, k)
        bag.add(box_mesh(1.1, 0.8, 0.1), tc, V(at) + V((0, 0, 1.1 * k)), turn, k)
    return bag.done()


def pier(x, y, length, k, turn=0.0):
    bag = Bag('pier')
    c, s = math.cos(turn), math.sin(turn)
    wood, dark = lin('#a8794c'), lin('#6b4729')
    n = int(length / (0.32 * k))
    for i in range(n):
        d = i * 0.32 * k
        bag.add(box_mesh(0.29, 1.5, 0.08, 0.02), mixc(dark, wood, 0.6 + 0.4 * math.sin(i * 7.3)), (x + c * d, y + s * d, 0.9 * k), turn, k)
    for i in range(0, n, 5):
        d = i * 0.32 * k
        for side in (-0.7, 0.7):
            bag.add(lathe([(0.11, -1), (0.1, 1.35)], 8), dark, (x + c * d - s * side * k, y + s * d + c * side * k, 0), 0, k)
    return bag.done()


# ================================================================ White Islands
def pale_rock():
    return rock_paint('#f3dcb8', '#d9b78c', '#a87c5a', '#a9b45a', '#7c9a45', line=0.34, wet='#7a5c48', strata=0.12)


def church(houses, trims, domes, g, k):
    """A white church with a blue dome and a bell wall beside it."""
    white, blue = lin('#fffdf6'), lin('#2a62b8')
    dome = lathe([(1.06, 0), (1.06, 0.12), (1.0, 0.16), (0.96, 0.4), (0.83, 0.66), (0.6, 0.86), (0.3, 0.97), (0.05, 1.0)], 28)
    g = g + V((0, 0, -1))
    houses.add(box_mesh(k * 2.1, k * 1.8, k * 1.5 + 1, 0.3), white, g)
    houses.add(lathe([(k * 0.86, 0), (k * 0.86, k * 0.5)], 28), white, g + V((0, 0, k * 1.5 + 1)))
    domes.add(dome, lin('#2f74cf'), g + V((0, 0, k * 2.0 + 1)), scale=k * 0.86)
    trims.add(box_mesh(0.18, 0.18, k * 0.3, 0.02), white, g + V((0, 0, k * 2.84 + 1)))
    trims.add(box_mesh(k * 0.17, 0.18, 0.16, 0.02), white, g + V((0, 0, k * 3.02 + 1)))
    x = g.x + k * 1.45
    houses.add(box_mesh(k * 0.62, k * 0.35, k * 2.3, 0.15), white, (x, g.y - k * 0.4, g.z))
    trims.add(box_mesh(k * 0.26, k * 0.4, k * 0.5, 0.1), lin('#7d93b5'), (x, g.y - k * 0.42, g.z + k * 1.55))
    for i in (-1, 1):
        wx = g.x + i * k * 0.55
        trims.add(box_mesh(k * 0.22, 0.25, k * 0.42, 0.05), blue, (wx, g.y - k * 0.93, g.z + k * 0.8))
        window((wx, g.y - k * 0.95, g.z + k), k * 0.2, k * 0.4)


def mill(houses, trims, g, k, spin):
    """A windmill with cloth sails."""
    straw = lin('#c79a52')
    g = g + V((0, 0, -1))
    houses.add(lathe([(k * 0.62, 0), (k * 0.5, k * 1.6)], 24), lin('#fffdf6'), g)
    trims.add(lathe([(k * 0.6, 0), (k * 0.55, k * 0.05), (0.05, k * 0.62)], 24), lambda v: mixc(straw, lin('#8d6a34'), 0.5 + 0.5 * math.sin(math.atan2(v.y, v.x) * 12)), g + V((0, 0, k * 1.6)))
    trims.add(box_mesh(k * 0.2, 0.3, k * 0.4, 0.05), lin('#2a62b8'), g + V((0, -k * 0.6, 0.6)))
    hub = g + V((0, -k * 0.72, k * 1.65))
    for i in range(8):
        a = i / 8 * math.tau + spin
        tip = V((math.cos(a), 0, math.sin(a)))
        side = V((-math.sin(a), 0, math.cos(a)))
        trims.add(([hub, hub + tip * k * 1.05, hub + tip * k * 1.05 + V((0, 0.12, 0)), hub + V((0, 0.12, 0)), hub + side * 0.12, hub + tip * k * 1.05 + side * 0.12], [(0, 1, 5, 4)]), lin('#7a5836'))
        trims.add(([hub + tip * k * 0.28, hub + tip * k * 1.0, hub + tip * k * 0.78 + side * k * 0.3 + V((0, 0.2, 0))], [(0, 1, 2)]), lin('#fffaf0'))


def chapel():
    """A small rock with one church and one mill."""
    at, _ = land('rock', 760, 1130, 150, 60, lambda s, t: (34 + 78 * math.exp(-((s - 0.4) / 0.2) ** 2) + 44 * math.exp(-((s - 0.78) / 0.13) ** 2)) * (0.3 + 0.7 * smooth(0, 0.6, t)), 19, pale_rock(), nx=180, ny=70, rough=0.12, terraces=22)
    houses, trims, domes = Bag('houses'), Bag('trims'), Bag('domes', paint('gloss', 0.45, 0.05))
    church(houses, trims, domes, at(0.4, 0.42), 4.2)
    mill(houses, trims, at(0.79, 0.42), 3.6, 0.3)
    houses.done(), trims.done(), domes.done()
    leaves, trunks = Bag('leaves'), Bag('trunks')
    r = random.Random(3)
    for i, s in enumerate((0.14, 0.2, 0.27, 0.56, 0.62, 0.66, 0.9)):
        g = at(s, r.uniform(0.25, 0.5))
        if i % 2:
            blob_tree(leaves, trunks, g - V((0, 0, 0.3)), r.uniform(3.4, 5.0), i, ('#5c7a3f', '#a3b56a'))
        else:
            cypress(leaves, g - V((0, 0, 0.4)), r.uniform(7, 11), i)
    leaves.done(), trunks.done()
    rocks('surf', [(px(r.uniform(760, 1130), 146), 146 + r.uniform(-4, 3), r.uniform(1.0, 3.0)) for _ in range(18)], '#e6c9a0', '#8f6b50', 7)


def isles():
    stone = pale_rock()

    def hill(s, t):
        a = math.exp(-((s - 0.47) / 0.2) ** 2) * 265 + math.exp(-((s - 0.72) / 0.15) ** 2) * 150 + math.exp(-((s - 0.18) / 0.13) ** 2) * 100
        return (60 + a) * (0.25 + 0.75 * smooth(0.0, 0.62, t)) * (1 - 0.35 * smooth(0.75, 1, t))
    at, unit = land('main', 640, 1560, 150, 90, hill, 5, stone, rough=0.10, terraces=26)
    white, warm, blue = lin('#fffdf6'), lin('#f1e6d6'), lin('#2a62b8')
    houses, trims, domes = Bag('houses'), Bag('trims'), Bag('domes', paint('gloss', 0.45, 0.05))
    r = random.Random(12)
    spots = []
    tries = 0
    while len(spots) < 62 and tries < 6000:
        tries += 1
        s, t = r.gauss(0.5, 0.13), r.uniform(0.13, 0.6)
        if not 0.2 < s < 0.84:
            continue
        g = at(s, t)
        size = r.uniform(4.2, 7.0)
        if g.z < 5 or any(abs(g.x - q.x) < (size + z) * 0.52 and abs(g.y - q.y) < (size + z) * 0.55 for q, z in spots):
            continue
        spots.append((g, size))
        w, d, h = size, size * r.uniform(0.7, 1.0), size * r.uniform(0.6, 1.0)
        col = mixc(white, warm, r.uniform(0, 0.8))
        base = g + V((0, 0, -3.0))
        houses.add(box_mesh(w, d, h + 3.0, 0.22), col, base)
        # A low wall round the roof and sometimes a second storey.
        for sx, sy, ww, dd in ((0, -d / 2 + 0.15, w, 0.3), (0, d / 2 - 0.15, w, 0.3), (-w / 2 + 0.15, 0, 0.3, d), (w / 2 - 0.15, 0, 0.3, d)):
            houses.add(box_mesh(ww, dd, 0.55, 0.08), col, g + V((sx, sy, h)))
        up = 0
        if r.random() < 0.45:
            up = h * r.uniform(0.55, 0.8)
            houses.add(box_mesh(w * 0.6, d * 0.7, up, 0.18), white, g + V((w * r.choice((-0.17, 0.17)), 0, h)))
        front = g.y - d / 2 - 0.05
        n = 2 if w > 5.2 else 1
        for i in range(n):
            wx = g.x + (i - (n - 1) / 2) * w * 0.46 + (0.9 if n == 1 else 0)
            trims.add(box_mesh(0.95, 0.22, 1.25, 0.03), blue, (wx, front, g.z + h * 0.48))
            window((wx, front, g.z + h * 0.48 + 0.62), 0.9, 1.2)
        if r.random() < 0.6:
            trims.add(box_mesh(1.05, 0.22, 1.9, 0.03), blue, (g.x + (0 if n == 2 else -1.1), front, g.z + 0.05))
    for s, t, k in ((0.47, 0.5, 5.6), (0.36, 0.3, 4.0), (0.67, 0.42, 4.4)):
        church(houses, trims, domes, at(s, t), k)
    for s, t, k, spin in ((0.76, 0.5, 4.6, 0.2), (0.84, 0.42, 4.0, 0.5), (0.2, 0.42, 4.4, 0.35)):
        mill(houses, trims, at(s, t), k, spin)
    houses.done(), trims.done(), domes.done()
    leaves, trunks, flowers = Bag('leaves'), Bag('trunks'), Bag('flowers')
    for i in range(46):
        s, t = r.uniform(0.08, 0.95), r.uniform(0.12, 0.6)
        g = at(s, t)
        if g.z < 3 or any((g - q).length < z * 0.75 for q, z in spots):
            continue
        if i % 3 == 0:
            cypress(leaves, g - V((0, 0, 0.4)), r.uniform(8, 13), i)
        else:
            blob_tree(leaves, trunks, g - V((0, 0, 0.3)), r.uniform(3.6, 5.6), i, ('#5c7a3f', '#a3b56a'))
    for i in range(30):
        q, z = r.choice(spots)
        at_ = q + V((r.uniform(-0.6, 0.6) * z, -z * 0.5, r.uniform(-0.5, 1.6)))
        for _ in range(5):
            k = r.uniform(0.35, 0.8)
            flowers.add(BALL2, lin(r.choice(('#d6287e', '#ef5aa8', '#c01f72'))), at_ + V((r.uniform(-0.9, 0.9), r.uniform(-0.3, 0.2), r.uniform(-0.7, 0.7))), scale=k)
    leaves.done(), trunks.done(), flowers.done()
    pier(px(1290, 142), 138, 24, 2.3, 0.06)
    boat((px(1400, 146), 134, 0), 2.6, -0.3, hull='#2f6fb8', trim='#f4f0e6', sail=False)
    rr = random.Random(3)
    rocks('surf', [(px(rr.uniform(640, 1560), 146), 146 + rr.uniform(-4, 3), rr.uniform(1.0, 3.2)) for _ in range(36)], '#e6c9a0', '#8f6b50', 7)


# ================================================================ the Smoking Mountain
def palm_tree(bag, trunk, at, k, seed):
    r = random.Random(seed)
    lean = r.uniform(-0.3, 0.3)
    top = V(at) + V((lean * k, 0, k))
    n = 7
    for i in range(n):
        a, b = i / n, (i + 1) / n
        p, q = V(at) + V((lean * a * a * k, 0, a * k)), V(at) + V((lean * b * b * k, 0, b * k))
        trunk.add(lathe([(0.045 - 0.02 * a, 0), (0.04 - 0.02 * a, 1)], 7), lin('#8a6a48') if i % 2 else lin('#6b4d32'), p, scale=(k, k, (q - p).length), roll=math.atan2(q.x - p.x, q.z - p.z))
    d, l = lin('#2e6b2a'), lin('#86bf45')
    for i in range(10):
        yaw = i / 10 * math.tau + r.uniform(-0.2, 0.2)
        length, rise = r.uniform(0.42, 0.56) * k, r.uniform(0.1, 0.32)
        c, s = math.cos(yaw), math.sin(yaw)
        verts, faces = [], []
        m = 8
        for j in range(m + 1):
            t = j / m
            q = top + V((c * length * t, s * length * t, (rise * math.sin(t * 2.2) - 0.62 * t * t) * length))
            wide = 0.16 * length * math.sin(math.pi * min(1, t * 0.86 + 0.12)) ** 0.7
            out = V((-s, c, 0)) * wide
            verts += [q + out + V((0, 0, -wide * 0.7)), q, q - out + V((0, 0, -wide * 0.7))]
            if j:
                a = (j - 1) * 3
                faces += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
        bag.add((verts, faces), mixc(d, l, r.uniform(0.2, 0.9)))


def dark_rock():
    return rock_paint('#8c7f86', '#5f5560', '#37303c', '#5a9a3c', '#2f6b34', line=0.5, wet='#2c2830', strata=0.18)


def cone():
    # The mountain itself: a cone with a crater, bare at the top.
    dist, unit = 300, SPAN * 300 / (W / 2)
    cx, cz = px(1080, dist), 0
    rings, seg = 90, 200
    verts, cols = [], []
    # Low enough that the crater shows on a phone held sideways.
    top_z = 305 * unit
    grass, grass_d, bare, burnt, hot = lin('#6fa84a'), lin('#3a7040'), lin('#8d7f8a'), lin('#4b414d'), lin('#ff7a2a')
    for j in range(rings + 1):
        t = j / rings
        for i in range(seg):
            a = i / seg * math.tau
            k = 1 - t
            rad = (58 + 430 * k ** 1.75) * unit
            z = top_z * t ** 0.98 if t < 0.97 else top_z * (0.97 - (t - 0.97) * 3.4)
            if t >= 0.97:
                rad = 58 * unit * (1 - (t - 0.97) / 0.03 * 0.75)
            gully = fbm(math.cos(a) * 3.2, math.sin(a) * 3.2, t * 0.8, 1.6, 4, 4)
            rad *= 1 + gully * 0.24 * (0.35 + k)
            z += fbm(math.cos(a) * 2, math.sin(a) * 2, t * 2, 2.0, 8, 3) * 16 * unit * (1.2 - t)
            verts.append(V((cx + math.cos(a) * rad, dist + 130 + math.sin(a) * rad * 0.8, z)))
            n = fbm(math.cos(a) * 4, math.sin(a) * 4, t * 6, 1.4, 17, 4)
            c = mixc(mixc(grass, grass_d, 0.5 - gully * 2.4 - n), mixc(bare, burnt, 0.5 - gully * 2.6 - n), smooth(0.34, 0.58, t + n * 0.5 + gully * 0.4))
            if t > 0.88 and gully < -0.06:
                c = mixc(c, hot, 0.55 * smooth(0.88, 0.97, t))
            if t > 0.975:
                c = hot
            cols.append(c)
    faces = [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(rings) for i in range(seg)]
    obj('cone', verts, faces, cols, paint('far', 0.95, 0.10, 0.12))
    MARKS['crater'] = V((cx, dist + 130, top_z * 0.97))
    # A river of lava down one gully.
    lava = Bag('lava', paint('lava', 0.7, 0.2, 0.3, glow=2.2))
    pts = []
    for j in range(34):
        t = 0.965 - j * 0.0125
        k = 1 - t
        a = -math.pi / 2 + 0.34 + 0.12 * math.sin(j * 0.45)
        gully = fbm(math.cos(a) * 3.2, math.sin(a) * 3.2, t * 0.8, 1.6, 4, 4)
        rad = (58 + 430 * k ** 1.75) * unit * (1 + gully * 0.24 * (0.35 + k))
        z = top_z * t ** 0.98 + fbm(math.cos(a) * 2, math.sin(a) * 2, t * 2, 2.0, 8, 3) * 16 * unit * (1.2 - t)
        pts.append(V((cx + math.cos(a) * rad, dist + 130 + math.sin(a) * rad * 0.8 - 1.6 * unit * 3, z)))
    for j in range(len(pts) - 1):
        w0, w1 = (9 - j * 0.16) * unit, (9 - (j + 1) * 0.16) * unit
        p, q = pts[j], pts[j + 1]
        lava.add(([p + V((-w0, 0, 0)), p + V((w0, 0, 0)), q + V((w1, 0, 0)), q + V((-w1, 0, 0))], [(3, 2, 1, 0)]), mixc(hot, lin('#ffd05a'), 0.5 + 0.5 * math.sin(j * 1.7)))
    lava.done()
    for j in range(1, len(pts) - 2, 3):
        window(pts[j] + V((0, -4, 0)), (15 - j * 0.3) * unit, 13 * unit)


def puff():
    """One ball of smoke; the game lets many of them rise from the crater."""
    smoke = Bag('smoke', paint('smoke', 1.0, 0.06, 0.05))
    r = random.Random(5)
    lit, shade = lin('#f3eaee'), lin('#b3a4b4')
    for i in range(16):
        a, up = i * 2.4, 1 - 2 * (i + 0.5) / 16
        k = r.uniform(0.42, 0.62)
        smoke.add(BALL3, lambda v: mixc(shade, lit, 0.5 + 0.5 * v.z), (px(944, 60) + math.cos(a) * math.sqrt(1 - up * up) * 2.4, 60 + math.sin(a) * 1.6, 7 + up * 1.9), scale=k * 3.2)
    smoke.done()


def huts():
    dark = dark_rock()
    # Jungle hills in front of it.
    def hills(s, t):
        a = math.exp(-((s - 0.2) / 0.14) ** 2) * 95 + math.exp(-((s - 0.7) / 0.17) ** 2) * 60 + math.exp(-((s - 0.9) / 0.09) ** 2) * 60
        return (36 + a) * (0.3 + 0.7 * smooth(0.0, 0.7, t))
    at, u1 = land('jungle', 560, 1660, 160, 80, hills, 23, dark, rough=0.15)
    leaves, trunks, palms = Bag('leaves'), Bag('trunks'), Bag('palms', paint('leafy', 0.8, 0.1))
    r = random.Random(8)
    for i in range(330):
        s, t = r.uniform(0.04, 0.96), r.uniform(0.1, 0.75)
        g = at(s, t)
        if g.z < 5:
            continue
        blob_tree(leaves, trunks, g - V((0, 0, 0.8)), r.uniform(4.6, 7.6), i, r.choice((('#2f6b34', '#6fae3f'), ('#28603a', '#57a04a'), ('#3f7a2f', '#93bd4a'))))
    for i in range(44):
        s, t = r.uniform(0.05, 0.95), r.uniform(0.05, 0.4)
        g = at(s, t)
        if g.z > 0.6:
            palm_tree(palms, trunks, g - V((0, 0, 0.5)), r.uniform(9, 15), i)
    leaves.done(), trunks.done(), palms.done()
    # Straw huts on stilts along the water.
    huts, lit = Bag('huts'), lin('#d9a55c')
    for u, k in ((800, 2.6), (905, 3.1), (1000, 2.7), (1330, 2.9), (1425, 2.5)):
        d = 146
        x, y = px(u, d), d
        for sx in (-1, 1):
            for sy in (-1, 1):
                huts.add(lathe([(0.1, -1), (0.09, 1.3)], 7), lin('#6b4a2e'), (x + sx * k * 0.95, y + sy * k * 0.7, 0), scale=k)
        huts.add(box_mesh(2.7, 2.0, 0.14, 0.03), lin('#8f6238'), (x, y, 1.2 * k), scale=k)
        huts.add(box_mesh(1.9, 1.4, 1.1, 0.05), lambda v: mixc(lin('#c69a5c'), lin('#9b7040'), 0.5 + 0.5 * math.sin(v.x * 22)), (x, y, 1.33 * k), scale=k)
        huts.add(lathe([(1.75, 0), (1.62, 0.12), (0.75, 1.0), (0.12, 1.5)], 18), lambda v: mixc(lin('#d9b265'), lin('#94702f'), 0.5 + 0.5 * math.sin(math.atan2(v.y, v.x) * 14 + v.z * 3)), (x, y, 2.3 * k), scale=(k, k * 0.8, k))
        huts.add(box_mesh(0.42, 0.1, 0.72, 0.02), lin('#4a3020'), (x - 0.4 * k, y - 0.72 * k, 1.36 * k), scale=k)
        huts.add(box_mesh(0.4, 0.1, 0.4, 0.02), lin('#5a3a22'), (x + 0.45 * k, y - 0.72 * k, 1.7 * k), scale=k)
        window((x + 0.45 * k, y - 0.8 * k, 1.9 * k), 0.38 * k, 0.38 * k)
        window((x - 0.4 * k, y - 0.8 * k, 1.75 * k), 0.4 * k, 0.65 * k)
    huts.done()
    pier(px(925, 142), 141, 10, 2.2, 0.0)
    rr = random.Random(4)
    rocks('surf', [(px(rr.uniform(560, 1660), 152), 152 + rr.uniform(-5, 3), rr.uniform(1.2, 3.8)) for _ in range(40)], '#7a6d78', '#352f3a', 9)


# ================================================================ the Cold Fjord
def fjord(part):
    snow, snow_shade = lin('#f8fcff'), lin('#bcd3ee')
    rock_l, rock_m, rock_d = lin('#97a3b8'), lin('#6d7a93'), lin('#444f69')

    def cold(line, soft=60):
        def f(z, steep, s, t, n):
            c = mixc(mixc(rock_m, rock_l, 0.5 + n * 1.8), rock_d, max(0.0, -n) * 1.6)
            cover = smooth(0.78, 0.42, steep + n * 0.55 - smooth(line, line + soft * 3, z) * 0.12) * smooth(line - soft, line + soft, z + n * 90)
            c = mixc(c, mixc(snow_shade, snow, 0.6 + n), cover)
            return mixc(lin('#2f3a4e'), c, smooth(0.5, 7, z + n * 4))
        return f

    def peaks(list_, base=30):
        def f(s, t):
            h = max(a * max(0.0, 1 - abs(s - c) / w) ** 1.12 for c, w, a in list_)
            jag = 1 - abs(fbm(s * 9, t * 2.0, 0, 1.0, 3, 4)) * 0.75
            return (base + h * jag) * (0.12 + 0.88 * smooth(0.0, 0.85, t))
        return f
    if part == 'range':
        tops = [(0.05, 0.09, 150), (0.13, 0.1, 235), (0.23, 0.09, 300), (0.32, 0.08, 210), (0.42, 0.1, 270), (0.53, 0.09, 190), (0.62, 0.1, 320), (0.72, 0.08, 225), (0.82, 0.1, 285), (0.93, 0.09, 170)]
        land('back', -500, 2388, 520, 260, peaks(tops), 41, cold(90), nx=760, ny=130, rough=0.12, cliff=0.03)
        return
    forest = part == 'forest'
    at, u1 = land('near', *((700, 1350) if forest else (620, 1640)), 170, 100, (lambda s, t: (24 + 150 * math.exp(-((s - 0.42) / 0.22) ** 2) + 70 * math.exp(-((s - 0.78) / 0.14) ** 2)) * (0.3 + 0.7 * smooth(0, 0.7, t))) if forest else lambda s, t: (26 + 120 * math.exp(-((s - 0.2) / 0.17) ** 2) + 84 * math.exp(-((s - 0.84) / 0.14) ** 2) + 36 * math.exp(-((s - 0.52) / 0.2) ** 2)) * (0.3 + 0.7 * smooth(0, 0.7, t)), 47, cold(18, 14), rough=0.14)
    pines = Bag('pines', paint('needles', 0.95, 0.14, 0.8))
    green, deep = lin('#3c7355'), lin('#173b30')
    r = random.Random(6)

    def pine(at_, k, sd):
        for i in range(4):
            t = i / 4
            rad, z0, h = 0.24 * (1 - t * 0.72), 0.12 + t * 0.68, 0.36 - t * 0.09
            seg = 11
            rim = [V((math.cos(a / seg * math.tau + sd) * rad * (1 if a % 2 else 0.8), math.sin(a / seg * math.tau + sd) * rad * (1 if a % 2 else 0.8), z0 - (0.03 if a % 2 else 0))) for a in range(seg)]
            pines.add((rim + [V((0, 0, z0 + h))], [(a, (a + 1) % seg, seg) for a in range(seg)]), lambda v, t=t: mixc(mixc(deep, green, 0.5 + v.y * -1.6), snow, 0.75 if v.z > z0 + h * 0.6 else 0.35 * (n3(v.x * 9, v.y * 9, v.z * 9, 1, sd) > 0.05)), at_, scale=k)
    for i in range(300 if forest else 420):
        s, t = r.uniform(0.03, 0.97), r.uniform(0.08, 0.85)
        g = at(s, t)
        if g.z < 2.4 or (not forest and 0.36 < s < 0.7 and t < 0.42) or (forest and 0.7 < s < 0.86 and t < 0.4):
            continue
        pine(g - V((0, 0, 0.5)), r.uniform(6.5, 12.5), i)
    pines.done()
    # Red cabins with white corners and snow on their roofs.
    cabins, white, roofs = Bag('cabins'), lin('#f4f1ea'), Bag('roofs', paint('snowy', 0.9, 0.04))
    colours = ['#b8322a', '#b8322a', '#a62b26', '#c9862c', '#b8322a', '#2f5f8a']

    def cabin(x, y, z, k, col, wide=1.35):
        c = lin(col)
        cabins.add(box_mesh(2 * wide, 1.7, 2.5, 0.03), lambda v: mixc(c, tuple(q * 0.72 for q in c), 0.5 + 0.5 * math.sin(v.x * 26)), (x, y, z - 1.2 * k), scale=k)
        w = wide
        gable = [V((-w, -0.86, 1.3)), V((w, -0.86, 1.3)), V((0, -0.86, 2.45)), V((-w, 0.86, 1.3)), V((w, 0.86, 1.3)), V((0, 0.86, 2.45))]
        cabins.add((gable, [(0, 1, 2), (4, 3, 5)]), c, (x, y, z), scale=k)
        for s in (-1, 1):
            verts = [V((s * (w + 0.28), -1.08, 1.12)), V((s * (w + 0.28), 1.08, 1.12)), V((0, 1.08, 2.62)), V((0, -1.08, 2.62))]
            up = [q + V((0, 0, 0.26)) for q in verts]
            roofs.add((verts + up, [(4, 5, 6, 7), (0, 3, 2, 1), (0, 1, 5, 4), (3, 7, 6, 2), (0, 4, 7, 3), (1, 2, 6, 5)] if s > 0 else [(7, 6, 5, 4), (1, 2, 3, 0), (4, 5, 1, 0), (2, 6, 7, 3), (3, 7, 4, 0), (5, 6, 2, 1)]), snow, (x, y, z), scale=k)
            cabins.add(box_mesh(0.14, 0.08, 1.4, 0.01), white, (x + s * w * k * 0.97, y - 0.87 * k, z), scale=k)
        for wx in (-0.62, 0.62):
            cabins.add(box_mesh(0.5, 0.08, 0.58, 0.01), white, (x + wx * w * k, y - 0.88 * k, z + 0.46 * k), scale=k)
            cabins.add(box_mesh(0.38, 0.1, 0.46, 0.01), lin('#ffd98a'), (x + wx * w * k, y - 0.89 * k, z + 0.52 * k), scale=k)
            window((x + wx * w * k, y - 0.95 * k, z + 0.75 * k), 0.38 * k, 0.46 * k)
        cabins.add(box_mesh(0.3, 0.3, 0.9, 0.02), lin('#5a4a48'), (x + w * 0.45 * k, y, z + 1.9 * k), scale=k)
    if forest:
        g = at(0.78, 0.17)
        cabin(g.x, g.y, max(g.z, 1.0) - 0.2, 3.4, '#b8322a')
        cabins.done(), roofs.done()
        rr = random.Random(5)
        rocks('surf', [(px(rr.uniform(700, 1350), 164), 164 + rr.uniform(-5, 3), rr.uniform(1.0, 3.0)) for _ in range(20)], '#8d9ab2', '#3c4760', 5)
        return
    for i, (s, t, k) in enumerate(((0.4, 0.13, 3.3), (0.47, 0.2, 3.5), (0.55, 0.12, 3.1), (0.62, 0.2, 3.4), (0.68, 0.12, 3.0), (0.5, 0.36, 3.2))):
        g = at(s, t)
        cabin(g.x, g.y, max(g.z, 1.0) - 0.2, k, colours[i])
    # A white church.
    g = at(0.575, 0.38)
    k = 3.6
    cabins.add(box_mesh(2.2, 3.2, 3.2, 0.05), white, g - V((0, 0, 4)), scale=k)
    cabins.add(box_mesh(1.2, 1.2, 5.4, 0.05), white, g + V((0, -1.6 * k, -4)), scale=k)
    roofs.add(lathe([(0.95, 0), (0.0, 2.4)], 4), lin('#3a4a5e'), g + V((0, -1.6 * k, -4 + 5.4 * k)), turn=math.pi / 4, scale=k)
    roofs.add(([V((-1.3, -1.7, 3.0)), V((0, -1.7, 4.4)), V((1.3, -1.7, 3.0)), V((-1.3, 1.7, 3.0)), V((0, 1.7, 4.4)), V((1.3, 1.7, 3.0))], [(0, 1, 4, 3), (1, 2, 5, 4), (0, 2, 1)]), snow, g - V((0, 0, 4)), scale=k)
    window(g + V((0, -2.25 * k, 5.2)), 1.2, 2.2)
    cabins.done(), roofs.done()
    pier(px(1135, 156), 156, 20, 2.3, 0.0)
    boat((px(1010, 140), 146, 0), 2.8, 0.2, hull='#c23a2c', trim='#f4f0e6', sail=False)
    rr = random.Random(9)
    rocks('surf', [(px(rr.uniform(*(620, 1640) if part == 'cabins' else (700, 1350)), 164), 164 + rr.uniform(-5, 3), rr.uniform(1.0, 3.0)) for _ in range(30)], '#8d9ab2', '#3c4760', 5)


# ================================================================ Shipwreck Cove
def grey_rock():
    return rock_paint('#b3a392', '#857868', '#4d463f', '#8a9a55', '#5f7a45', line=0.3, wet='#332f2c', strata=0.25)


def lighthouse():
    grey = grey_rock()
    at, u = land('cliff', 560, 980, 190, 90, lambda s, t: (95 + 75 * math.exp(-((s - 0.55) / 0.26) ** 2)) * (0.72 + 0.28 * smooth(0, 0.6, t)), 61, grey, nx=200, cliff=0.09, rough=0.12)
    # The lighthouse.
    g = at(0.55, 0.38) - V((0, 0, 1.5))
    k = 4.0
    tower = Bag('tower')
    red, white = lin('#c9382c'), lin('#f5efe2')
    for i in range(6):
        r0, r1 = 1.0 - i * 0.075, 1.0 - (i + 1) * 0.075
        tower.add(lathe([(r0, 0), (r1, 1.02)], 28), red if i % 2 else white, g + V((0, 0, i * 1.0 * k)), scale=k)
    z = 6.0 * k
    tower.add(lathe([(0.85, 0), (0.85, 0.12)], 28), lin('#3b3a44'), g + V((0, 0, z)), scale=k)
    tower.add(lathe([(0.46, 0), (0.46, 0.75)], 16), lin('#ffdf8a'), g + V((0, 0, z + 0.12 * k)), scale=k)
    tower.add(lathe([(0.62, 0), (0.3, 0.42), (0.05, 0.6)], 20), red, g + V((0, 0, z + 0.87 * k)), scale=k)
    for i in range(12):
        a = i / 12 * math.tau
        tower.add(lathe([(0.02, 0), (0.02, 0.32)], 5), lin('#3b3a44'), g + V((math.cos(a) * 0.8 * k, math.sin(a) * 0.8 * k, z + 0.1 * k)), scale=k)
    window(g + V((0, -0.5 * k, z + 0.5 * k)), 0.9 * k, 0.75 * k)
    MARKS['lamp'] = g + V((0, 0, z + 0.5 * k))
    tower.add(box_mesh(2.6, 1.6, 1.2, 0.05), white, g + V((2.0 * k, 0, -0.3 * k)), scale=k)
    tower.add(([V((-1.45, -0.95, 0)), V((1.45, -0.95, 0)), V((1.45, 0, 0.8)), V((-1.45, 0, 0.8)), V((-1.45, 0.95, 0)), V((1.45, 0.95, 0))], [(0, 1, 2, 3), (3, 2, 5, 4), (0, 3, 4), (1, 5, 2)]), lin('#b5502f'), g + V((2.0 * k, 0, 0.9 * k)), scale=k)
    for wx in (1.4, 2.6):
        tower.add(box_mesh(0.36, 0.1, 0.42, 0.02), lin('#4f6a86'), g + V((wx * k, -0.82 * k, 0.15 * k)), scale=k)
        window(g + V((wx * k, -0.9 * k, 0.36 * k)), 0.36 * k, 0.42 * k)
    tower.done()
    rr = random.Random(2)
    rocks('surf', [(px(rr.uniform(560, 980), 184), 184 + rr.uniform(-5, 3), rr.uniform(1.5, 4.5)) for _ in range(24)], '#94877a', '#3a3430', 3)
    tufts, trunks = Bag('tufts'), Bag('trunks')
    r = random.Random(4)
    for i in range(26):
        g = at(r.uniform(0.12, 0.9), r.uniform(0.2, 0.6))
        blob_tree(tufts, trunks, g - V((0, 0, 1)), r.uniform(4, 7.5), i, ('#4a6a3a', '#93a85a'), slim=1.3)
    tufts.done(), trunks.done()


def ship():
    # The wreck: a big hull, broken in two, lying on the rocks.
    old, dark, pale = lin('#8a6a4c'), lin('#463425'), lin('#b59a78')

    def hull(origin, k, x_from, x_to, turn, roll, seed):
        n, m = 60, 44
        verts, faces, cols = [], [], []
        for i in range(n + 1):
            u_ = x_from + (x_to - x_from) * i / n
            half = 1.25 * max(0.02, 1 - max(0.0, u_ - 0.15) ** 2.4 * 1.15) * (1 - 0.16 * max(0.0, -u_))
            deck = 1.65 + 0.75 * abs(u_) ** 2.2
            jag = 0.0
            for j in range(m + 1):
                a = j / m * math.pi
                y = -math.cos(a) * half
                zz = deck - math.sin(a) ** 0.75 * (deck + 0.55)
                edge = min(i, n - i)
                off = (0.5 - abs(n3(j * 0.9, seed, 0, 1.0, seed))) * 0.5 if (edge == 0 and abs(u_) < 0.8) else 0
                verts.append(V((u_ * 4.2 + off, y, zz)))
                # Planks run along the hull with dark seams; an ochre band under the rail, weed below the water line.
                row = j // 3
                c = mixc(old, pale, (row * 7 % 5) / 5 * 0.6 + 0.35 * n3(u_ * 7, row * 1.7, 0, 1, seed) + 0.2)
                if row in (1, 13):
                    c = mixc(c, lin('#d8a23c'), 0.75)
                c = mixc(c, dark, 0.85 if j % 3 == 0 else 0.0)
                if row in (3, 11) and (i % 9) in (3, 4, 5) and j % 3:
                    c = lin('#1d1815')
                cols.append(mixc(c, lin('#4c5a3a'), 0.7 * smooth(0.55, 0.15, zz)))
        r = random.Random(seed)
        for i in range(n):
            for j in range(m):
                if 5 < i < n - 5 and ((i // 5) * 7 + (j // 3) * 3 + seed) % 23 == 0 and 5 < j < 39 and r.random() < 0.9:
                    continue
                p = i * (m + 1) + j
                faces.append((p, p + 1, p + m + 2, p + m + 1))
        bag = Bag('hull')
        verts2 = verts
        bag.v, bag.f, bag.c = [], [], []
        mtx = Matrix.Translation(origin) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(roll, 4, 'Y') @ Matrix.Scale(k, 4)
        bag.v = [mtx @ v for v in verts2]
        bag.f, bag.c = faces, cols
        # Deck and ribs show in the break.
        o = bag.done()
        return mtx
    timber = Bag('timber')
    cloth = Bag('cloth', paint('cloth', 0.95, 0.06))
    d = 150
    k = 5.0
    m1 = hull(V((px(1210, d), d, -1.2)), k, -1.0, 0.12, 0.12, -0.10, 3)
    m2 = hull(V((px(1400, d), d + 2, -2.2)), k, 0.18, 1.0, -0.10, 0.22, 7)

    def spar(m, a, b, r0, r1, col=None):
        a, b = m @ V(a), m @ V(b)
        q = b - a
        timber.add(lathe([(r0, 0), (r1, 1)], 9), col or mixc(old, dark, 0.3), (0, 0, 0))
        n = 9 * 2
        base = len(timber.v) - n
        rot = q.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        mt = Matrix.Translation(a) @ rot @ Matrix.Diagonal((1, 1, q.length, 1))
        for i in range(base, base + n):
            timber.v[i] = mt @ timber.v[i]
    # Castle at the stern, masts and yards.
    for x, w, h0, h1 in ((-3.5, 1.3, 1.9, 3.4), (-3.75, 0.8, 3.4, 4.3)):
        mesh = box_mesh(w, 2.0, h1 - h0, 0.05)
        base = len(timber.v)
        timber.add(mesh, lambda v: mixc(old, dark, 0.4 + 0.4 * math.sin(v.z * 24)), (0, 0, 0))
        for i in range(base, len(timber.v)):
            timber.v[i] = m1 @ (timber.v[i] + V((x, 0, h0)))
    for i in range(3):
        c = m1 @ V((-3.95 + i * 0.42, -1.04, 2.55))
        timber.add(box_mesh(1.6, 0.4, 1.7, 0.1), lin('#e8c46a'), c)
        window(c + V((0, -0.3, 0.85)), 1.5, 1.6)
    spar(m1, (-2.1, 0, 1.4), (-2.35, 0, 7.4), 0.95, 0.5)
    spar(m1, (-0.4, 0, 1.4), (-0.15, 0, 5.4), 1.0, 0.75)
    spar(m1, (-3.5, 0, 5.5), (-0.9, 0, 5.9), 0.42, 0.42)
    spar(m1, (-1.2, 0.1, 4.2), (1.3, 0.1, 4.9), 0.42, 0.42)
    spar(m2, (2.4, 0, 1.7), (3.4, 0, 5.6), 0.9, 0.5)
    spar(m2, (4.1, 0, 2.2), (6.4, 0, 3.6), 0.5, 0.25)

    def torn(m, a, b, drop, seed, col='#efe3c8'):
        r = random.Random(seed)
        n, rows = 16, 8
        lens = [r.uniform(0.55, 1) for _ in range(n + 1)]
        verts = []
        for i in range(n + 1):
            for j in range(rows + 1):
                uu, t = i / n, j / rows
                p = V(a).lerp(V(b), uu)
                verts.append(m @ (p + V((0.12 * math.sin(uu * 7), -0.35 * math.sin(t * 2.5), -drop * t * lens[i]))))
        faces = [(i * (rows + 1) + j, i * (rows + 1) + j + 1, (i + 1) * (rows + 1) + j + 1, (i + 1) * (rows + 1) + j) for i in range(n) for j in range(rows) if r.random() > 0.06]
        c = lin(col)
        cloth.add((verts, faces), lambda v: mixc(c, tuple(q * 0.7 for q in c), 0.5 + 0.5 * n3(v.x, v.y, v.z, 0.25, seed)))
    torn(m1, (-3.4, -0.1, 5.5), (-1.0, -0.1, 5.85), 2.6, 2)
    torn(m1, (-1.1, 0.0, 4.2), (1.2, 0.0, 4.85), 1.9, 5, '#d9b9a0')
    timber.done(), cloth.done()
    reef()


def stacks():
    # Stacks of rock and dark reefs.
    stack = Bag('stacks')
    a, b = lin('#a89a8a'), lin('#4a433e')

    def pillar(u_, dist_, w, h, sd):
        prof = [(1.25, -0.2), (1.12, 0.06), (0.8, 0.28), (0.72, 0.5), (0.82, 0.72), (0.86, 0.9), (0.6, 1.0), (0.05, 1.02)]
        fine = []
        for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
            for q in range(6):
                t = q / 6
                fine.append((r0 + (r1 - r0) * t, z0 + (z1 - z0) * t))
        v, f = lathe(fine + [prof[-1]], 40)
        v = [V((q.x * (1 + 0.42 * fbm(q.x, q.y, q.z * 2.2, 1.3, sd, 4)), q.y * (1 + 0.42 * fbm(q.x, q.y, q.z * 2.2, 1.3, sd, 4)), q.z)) for q in v]
        un = SPAN * dist_ / (W / 2)
        stack.add((v, f), lambda q: mixc(mixc(b, a, 0.45 + 0.5 * fbm(q.x, q.y, q.z * 5, 1.6, sd, 3) + 0.25 * math.sin(q.z * 30)), lin('#7f9450'), 0.8 * smooth(0.93, 1.0, q.z)), (px(u_, dist_), dist_, 0), scale=(w * un, w * un, h * un))
    for spec in ((760, 185, 44, 190, 3), (838, 200, 30, 130, 5), (960, 200, 40, 235, 8), (1060, 190, 34, 160, 11), (1125, 205, 24, 95, 13), (680, 215, 26, 85, 17)):
        pillar(*spec)
    stack.done()
    land('reef', 640, 1170, 178, 40, lambda s, t: (9 + 16 * abs(fbm(s * 8, t * 3, 0, 1.0, 5, 3)) * 2.4) * smooth(0, 0.3, t) * (1 - smooth(0.7, 1, t)), 77, rock_paint('#8a7d70', '#5c534b', '#332e2b', wet='#25221f'), nx=200, ny=40, rough=0.4)
    rr = random.Random(6)
    rocks('surf', [(px(rr.uniform(650, 1160), 172), 172 + rr.uniform(-8, 4), rr.uniform(1.4, 4.0)) for _ in range(30)], '#94877a', '#3a3430', 6)


def reef():
    land('reef', 1000, 1560, 162, 40, lambda s, t: (13 + 20 * abs(fbm(s * 8, t * 3, 0, 1.0, 5, 3)) * 2.4) * smooth(0, 0.3, t) * (1 - smooth(0.7, 1, t)), 71, rock_paint('#8a7d70', '#5c534b', '#332e2b', wet='#25221f'), nx=200, ny=40, rough=0.4)
    rr = random.Random(2)
    rocks('surf', [(px(rr.uniform(1020, 1560), 146), 146 + rr.uniform(-10, 4), rr.uniform(1.4, 4.2)) for _ in range(34)], '#94877a', '#3a3430', 3)


# ================================================================ the painted coast's neighbours, and shapes for all worlds
def rosy_rock():
    return rock_paint('#f0cdb2', '#cfa58d', '#93726a', '#97b548', '#5f8c36', line=0.36, wet='#6f5a54', strata=0.1)


def cape():
    """A green cape with cypresses, to go with the painted coast."""
    at, _ = land('cape', 640, 1240, 160, 90, lambda s, t: (40 + 118 * math.exp(-((s - 0.36) / 0.17) ** 2) + 74 * math.exp(-((s - 0.68) / 0.16) ** 2)) * (0.35 + 0.65 * smooth(0, 0.55, t)), 31, rosy_rock(), nx=240, rough=0.13)
    leaves, trunks = Bag('leaves'), Bag('trunks')
    r = random.Random(14)
    for i in range(120):
        s, t = r.uniform(0.07, 0.95), r.uniform(0.2, 0.62)
        g = at(s, t)
        # Room for the house and for bare green slopes.
        if g.z < 3 or (0.6 < s < 0.8 and t < 0.42) or fbm(s * 5, t * 3, 0, 1.0, 88, 2) < -0.03:
            continue
        if i % 4 == 0:
            cypress(leaves, g - V((0, 0, 0.4)), r.uniform(5.5, 9.5), i)
        else:
            blob_tree(leaves, trunks, g - V((0, 0, 0.5)), r.uniform(2.3, 4.0), i, r.choice((('#4f7f33', '#9cc054'), ('#3f6f35', '#7fab48'))))
    # One house with a tiled roof.
    g = at(0.7, 0.3)
    house, k = Bag('house'), 2.7
    house.add(box_mesh(2.6, 1.8, 2.8, 0.05), lin('#fbeedb'), g - V((0, 0, 1.2 * k)), scale=k)
    house.add(([V((-1.5, -1.1, 1.5)), V((1.5, -1.1, 1.5)), V((1.5, 0, 2.3)), V((-1.5, 0, 2.3)), V((-1.5, 1.1, 1.5)), V((1.5, 1.1, 1.5)), V((-1.3, -0.9, 1.5)), V((-1.3, 0.9, 1.5))], [(0, 1, 2, 3), (3, 2, 5, 4), (0, 3, 4), (1, 5, 2)]), lambda v: mixc(lin('#e0703a'), lin('#b04e28'), 0.5 + 0.5 * math.sin(v.x * 18)), g, scale=k)
    for wx in (-0.6, 0.6):
        house.add(box_mesh(0.4, 0.1, 0.5, 0.02), lin('#6d8295'), g + V((wx * k, -0.92 * k, 0.5 * k)), scale=k)
        window(g + V((wx * k, -1.0 * k, 0.75 * k)), 0.4 * k, 0.5 * k)
    house.done(), leaves.done(), trunks.done()
    rocks('surf', [(px(r.uniform(640, 1240), 155), 155 + r.uniform(-5, 3), r.uniform(1.2, 3.8)) for _ in range(30)], '#e2bfa6', '#7d6259', 11)


def palms():
    """A flat sandy island with leaning palms."""
    at, _ = land('sand', 740, 1150, 140, 46, lambda s, t: (13 + 9 * math.exp(-((s - 0.5) / 0.3) ** 2)) * (0.25 + 0.75 * smooth(0, 0.6, t)), 27, rock_paint('#f6dfa8', '#e6c88a', '#c19a63', '#8fb84a', '#5a8f3a', line=0.86, wet='#c9a873'), nx=180, ny=60, cliff=0.3, rough=0.05, foot=0.8, steep_t=0.5)
    leaves, trunks, crowns = Bag('leaves'), Bag('trunks'), Bag('palms', paint('leafy', 0.8, 0.1))
    r = random.Random(21)
    for i in range(15):
        g = at(r.gauss(0.48, 0.17), r.uniform(0.3, 0.8))
        palm_tree(crowns, trunks, g - V((0, 0, 0.5)), r.uniform(10, 17), i + 60)
    for i in range(16):
        blob_tree(leaves, trunks, at(r.gauss(0.48, 0.16), r.uniform(0.4, 0.8)) - V((0, 0, 1.6)), r.uniform(3.2, 5.2), i, ('#2f6b34', '#7fb84a'))
    leaves.done(), trunks.done(), crowns.done()
    rocks('surf', [(px(r.uniform(760, 1130), 137), 137 + r.uniform(-2, 3), r.uniform(0.7, 1.9)) for _ in range(12)], '#7a6d78', '#352f3a', 13)


def bergs():
    """Three pieces of ice afloat."""
    ice = Bag('bergs', paint('ice', 0.5, 0.03), True)
    r = random.Random(17)
    for u_, k, tall in ((860, 9, 1.0), (985, 14, 1.25), (1090, 7, 0.8)):
        v, f = BALL2
        pts = []
        for q in v:
            q = V((q.x * 1.25, q.y, max(q.z, -0.2) * tall))
            pts.append(q * (1 + 0.5 * n3(q.x, q.y, q.z, 1.5, u_)))
        ice.add((pts, f), lambda q: mixc(lin('#7fc4e4'), lin('#f9fdff'), smooth(-0.05, 0.45, q.z)), (px(u_, 150), 150 + r.uniform(-3, 6), 0), r.uniform(0, 3), k)
    ice.done()


def ridge(kind):
    """Low land far away, in the colours of its world."""
    rock, seed = {'coast': (rosy_rock, 51), 'isles': (pale_rock, 57), 'volcano': (dark_rock, 63), 'wreck': (grey_rock, 69)}[kind]
    r = random.Random(seed)
    tops = [(r.uniform(0.1, 0.9), r.uniform(0.07, 0.16), r.uniform(40, 120)) for _ in range(7)]
    land('ridge', 200, 1688, 420, 200, lambda s, t: (16 + max(a * math.exp(-((s - c) / w) ** 2) for c, w, a in tops)) * (0.3 + 0.7 * smooth(0, 0.6, t)), seed, rock(), nx=460, ny=90, cliff=0.1, rough=0.2)


def sail(hull, trim, turn, sail=True):
    return lambda: boat((px(944, 140), 140, -0.95), 4.0, turn, hull=hull, trim=trim, sail=sail)


# ---------------------------------------------------------------- light, camera, render
#: What there is to render: the model, the distance of its front shore, and how wide the picture gets (pixels).
CARDS = {
    'isles-village': (isles, 150, 1150), 'isles-chapel': (chapel, 150, 520), 'isles-ridge': (lambda: ridge('isles'), 420, 760),
    'volcano-cone': (cone, 360, 900), 'volcano-huts': (huts, 146, 1150), 'volcano-palms': (palms, 140, 520), 'volcano-ridge': (lambda: ridge('volcano'), 420, 640),
    'fjord-range': (lambda: fjord('range'), 520, 1500), 'fjord-cabins': (lambda: fjord('cabins'), 160, 1150), 'fjord-forest': (lambda: fjord('forest'), 165, 760), 'fjord-bergs': (bergs, 145, 460),
    'wreck-light': (lighthouse, 184, 700), 'wreck-ship': (ship, 144, 900), 'wreck-stacks': (stacks, 172, 760), 'wreck-ridge': (lambda: ridge('wreck'), 420, 640),
    'coast-cape': (cape, 155, 900), 'coast-ridge': (lambda: ridge('coast'), 420, 640),
    'boat-blue': (sail('#f4f0e6', '#2f6fb8', 0.25), 140, 170), 'boat-red': (sail('#f7f1e4', '#d8392b', -0.35), 140, 170), 'boat-motor': (sail('#2f6fb8', '#f4f0e6', 0.3, False), 140, 130),
    'puff': (puff, 60, 220),
}


def main():
    card, out = sys.argv[1], sys.argv[2]
    share = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
    samples = int(sys.argv[4]) if len(sys.argv) > 4 else 64
    build, ref, wide = CARDS[card]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    build()
    sc = bpy.context.scene

    def spot(p):
        """Where a point lands in the plane of the picture, in pixels of a picture W wide (rows from the top, horizon at HORIZON * H)."""
        return (p.x / (SPAN * p.y) + 1) * W / 2, HORIZON * H + (EYE - p.z) / (SPAN * p.y) * W / 2
    seen = [spot(o.matrix_world @ v.co) for o in sc.objects if o.type == 'MESH' for v in o.data.vertices if v.co.z > -0.3 or card == 'puff']
    pad = 8 * (max(q[0] for q in seen) - min(q[0] for q in seen)) / wide
    u0, u1 = min(q[0] for q in seen) - pad, max(q[0] for q in seen) + pad
    v0, v1 = min(q[1] for q in seen) - pad, max(q[1] for q in seen) + pad
    cam = bpy.data.cameras.new('cam')
    cam.sensor_fit = 'HORIZONTAL'
    cam.angle = 2 * math.atan(SPAN * (u1 - u0) / W)
    cam.clip_end = 3000
    cam.shift_x = ((u0 + u1) / 2 - W / 2) / (u1 - u0)
    cam.shift_y = (HORIZON * H - (v0 + v1) / 2) / (u1 - u0)
    co = bpy.data.objects.new('cam', cam)
    co.location, co.rotation_euler = (0, 0, EYE), (math.pi / 2, 0, 0)
    sc.collection.objects.link(co)
    sc.camera = co
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy, sun.angle, sun.color = 3.1, math.radians(4), (1.0, 0.89, 0.70)
    so = bpy.data.objects.new('sun', sun)
    # From the upper left, over the camera's shoulder, like the painted coast.
    so.rotation_euler = (math.radians(50), 0, math.radians(-38))
    sc.collection.objects.link(so)
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.46, 0.66, 1.0, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.72
    if card != 'puff':
        # The sea throws light back up under the cliffs; in the picture it cuts off what is under water.
        sea = obj('sea', [V((-3000, -200, 0)), V((3000, -200, 0)), V((3000, 3000, 0)), V((-3000, 3000, 0))], [(0, 1, 2, 3)], lin('#3aa9cf'))
        sea.is_holdout = True
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    wpx, hpx = round(wide * share), round(wide * share * (v1 - v0) / (u1 - u0))
    sc.render.resolution_x, sc.render.resolution_y = wpx, hpx
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.filepath = f'{out}/{card}.png'
    bpy.ops.render.render(write_still=True)

    # Which windows can be seen, and where in the picture (shares of its width and height).
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()

    def share_of(p):
        u, v = spot(p)
        return (u - u0) / (u1 - u0), (v - v0) / (v1 - v0)
    lit = []
    for p, ww, hh in WINDOWS:
        q = p + V((0, -0.35, 0))
        d = co.location - q
        if sc.ray_cast(dg, q, d.normalized(), distance=d.length - 1)[0]:
            continue
        x, y = share_of(p)
        k = W / 2 / (SPAN * p.y)
        lit.append([round(x, 4), round(y, 4), round(ww * k / 2 / (u1 - u0), 4), round(hh * k / 2 / (v1 - v0), 4)])
    metre = SPAN * ref / (W / 2)
    json.dump({
        'w': round((u1 - u0) * metre, 2), 'h': round((v1 - v0) * metre, 2),
        # Where the surface of the sea at the front shore is, as a share of the height from the top.
        'foot': round((spot(V((0, ref, 0)))[1] - v0) / (v1 - v0), 4),
        'windows': lit, 'marks': {k: [round(q, 4) for q in share_of(p)] for k, p in MARKS.items()},
    }, open(f'{out}/{card}.json', 'w'))
    print(f'{card}: {wpx} x {hpx}, {len(lit)} windows of {len(WINDOWS)} seen')


main()
