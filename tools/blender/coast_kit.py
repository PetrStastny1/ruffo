"""Builds the coast kit for Ruffo in Blender (bpy), headless: sand-stone blocks, cap slabs, pier wood, rocks, plants
and things that stand on the quays (arch, lantern, barrel, jar). Every piece is one mesh with vertex colours and no textures; the game lays
them out per level (src/render/coast.ts).

Run:  /opt/bpy/bin/python tools/blender/coast_kit.py <out.glb>

Coordinates below are the game's: x along the track, y up, z towards the camera, metres. They are turned into
Blender's z-up on the way into the mesh and back to y-up by the glTF exporter.
"""
import math
import random
import sys

import bpy  # first: it puts Blender's own modules (bmesh, mathutils) on the path
import bmesh
from mathutils import Vector, noise

V = Vector


# ---------------------------------------------------------------- colours (sRGB hex in, linear floats out)
def lin(hexa):
    hexa = hexa.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(hexa[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return V(out)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return a * (1 - t) + b * t


def n3(p, freq=1.0, seed=0.0):
    """Perlin noise in -1..1."""
    return noise.noise(V((p[0] * freq + seed * 17.3, p[1] * freq - seed * 9.1, p[2] * freq + seed * 3.7)))


# ---------------------------------------------------------------- a piece: vertices, colours and faces in game space
class Piece:
    def __init__(self, name):
        self.name = name
        self.verts = []
        self.cols = []
        self.faces = []

    def add(self, verts, faces, cols):
        base = len(self.verts)
        self.verts += [V(v) for v in verts]
        self.cols += [V(c) for c in cols]
        self.faces += [tuple(base + i for i in f) for f in faces]
        return range(base, base + len(verts))

    def move(self, rng, offset=(0, 0, 0), scale=(1, 1, 1), rot_y=0.0, rot_z=0.0, rot_x=0.0):
        cy, sy = math.cos(rot_y), math.sin(rot_y)
        cz, sz = math.cos(rot_z), math.sin(rot_z)
        cx, sx = math.cos(rot_x), math.sin(rot_x)
        for i in rng:
            p = self.verts[i]
            x, y, z = p.x * scale[0], p.y * scale[1], p.z * scale[2]
            y, z = y * cx - z * sx, y * sx + z * cx
            x, y = x * cz - y * sz, x * sz + y * cz
            x, z = x * cy + z * sy, -x * sy + z * cy
            self.verts[i] = V((x + offset[0], y + offset[1], z + offset[2]))

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        # game (x, y, z) -> Blender (x, -z, y): a quarter turn about x, so the winding stays.
        mesh.from_pydata([(v.x, -v.z, v.y) for v in self.verts], [], self.faces)
        mesh.validate()
        mesh.shade_smooth()
        attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
        for i, c in enumerate(self.cols):
            attr.data[i].color = (max(0.0, c[0]), max(0.0, c[1]), max(0.0, c[2]), 1.0)
        mesh.color_attributes.active_color = attr
        mesh.color_attributes.render_color_index = 0
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj


# ---------------------------------------------------------------- primitives
def axis(half, r, n):
    """Grid lines across one side of a rounded box; smooth normals make one step per edge look round."""
    inner = half - r
    mid = [inner * (-1 + 2 * i / n) for i in range(1, n)] if n > 1 else []
    return [-half, -inner] + mid + [inner, half]


def rounded_box(w, h, d, r, n=(3, 2, 2)):
    """A box w x h x d centred on the origin with edges rounded to radius r. Returns verts, faces, normals."""
    r = min(r, w * 0.45, h * 0.45, d * 0.45)
    xs, ys, zs = axis(w / 2, r, n[0]), axis(h / 2, r, n[1]), axis(d / 2, r, n[2])
    index = {}
    verts, normals, faces = [], [], []
    half = V((w / 2, h / 2, d / 2))
    inner = half - V((r, r, r))

    def vert(i, j, k):
        key = (i, j, k)
        if key not in index:
            p = V((xs[i], ys[j], zs[k]))
            q = V((max(-inner.x, min(inner.x, p.x)), max(-inner.y, min(inner.y, p.y)), max(-inner.z, min(inner.z, p.z))))
            dv = p - q
            nrm = dv.normalized() if dv.length > 1e-9 else V((0, 0, 0))
            index[key] = len(verts)
            verts.append(q + nrm * r)
            normals.append(nrm)
        return index[key]

    nx, ny, nz = len(xs), len(ys), len(zs)
    for i in range(nx - 1):
        for j in range(ny - 1):
            faces.append((vert(i, j, nz - 1), vert(i + 1, j, nz - 1), vert(i + 1, j + 1, nz - 1), vert(i, j + 1, nz - 1)))
            faces.append((vert(i, j + 1, 0), vert(i + 1, j + 1, 0), vert(i + 1, j, 0), vert(i, j, 0)))
    for j in range(ny - 1):
        for k in range(nz - 1):
            faces.append((vert(nx - 1, j, k), vert(nx - 1, j + 1, k), vert(nx - 1, j + 1, k + 1), vert(nx - 1, j, k + 1)))
            faces.append((vert(0, j, k + 1), vert(0, j + 1, k + 1), vert(0, j + 1, k), vert(0, j, k)))
    for k in range(nz - 1):
        for i in range(nx - 1):
            faces.append((vert(i, ny - 1, k), vert(i, ny - 1, k + 1), vert(i + 1, ny - 1, k + 1), vert(i + 1, ny - 1, k)))
            faces.append((vert(i + 1, 0, k), vert(i + 1, 0, k + 1), vert(i, 0, k + 1), vert(i, 0, k)))
    return verts, faces, normals


def sphere(subdiv=2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    verts = [v.co.copy() for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return verts, faces


def tube(radius, y0, y1, seg=12, rings=4, cap_top=True, cap_bottom=False, dome=0.0):
    """A vertical tube. radius(t) gives the radius at t = 0 (bottom) .. 1 (top). Caps are separate so their rim stays sharp."""
    verts, faces = [], []
    for j in range(rings + 1):
        t = j / rings
        rr = radius(t)
        for i in range(seg):
            a = i / seg * math.tau
            verts.append(V((math.cos(a) * rr, y0 + (y1 - y0) * t, -math.sin(a) * rr)))
    for j in range(rings):
        for i in range(seg):
            a, b = j * seg + i, j * seg + (i + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    parts = [(verts, faces)]
    for on, y, rr, up in ((cap_top, y1, radius(1), 1), (cap_bottom, y0, radius(0), -1)):
        if not on:
            continue
        cv = [V((math.cos(i / seg * math.tau) * rr, y, -math.sin(i / seg * math.tau) * rr)) for i in range(seg)] + [V((0, y + dome * up, 0))]
        cf = [((i, (i + 1) % seg, seg) if up > 0 else ((i + 1) % seg, i, seg)) for i in range(seg)]
        parts.append((cv, cf))
    return parts


def torus(R, r, seg=14, sides=7):
    verts, faces, around = [], [], []
    for i in range(seg):
        a = i / seg * math.tau
        for j in range(sides):
            b = j / sides * math.tau
            rad = R + math.cos(b) * r
            verts.append(V((math.cos(a) * rad, math.sin(b) * r, -math.sin(a) * rad)))
            around.append((a, b))
    for i in range(seg):
        for j in range(sides):
            a, b = i * sides + j, i * sides + (j + 1) % sides
            c, d = ((i + 1) % seg) * sides + (j + 1) % sides, ((i + 1) % seg) * sides + j
            faces.append((d, c, b, a))
    return verts, faces, around


# ---------------------------------------------------------------- stone
SAND_LIGHT, SAND, SAND_DEEP = lin('#e2b878'), lin('#cf9b5c'), lin('#8a5228')


def block(w, h, d, seed, r=0.11, flat_top=False):
    """A sand-stone block: rounded, a little uneven, sun-bleached on top, darker towards the joints."""
    rnd = random.Random(seed)
    verts, faces, normals = rounded_box(w, h, d, r, n=(3 if w > 0.9 else 2, 2, 3 if d > 1.0 else 2))
    lean = rnd.uniform(-0.03, 0.03)
    out, cols = [], []
    for v, nrm in zip(verts, normals):
        q = v.copy()
        bump = n3(v, 2.3, seed) * 0.022 + n3(v, 6.0, seed + 5) * 0.008
        if not (flat_top and nrm.y > 0.9):
            q += nrm * bump
        q.x += lean * (v.y / h)
        if flat_top and v.y > h / 2 - 1e-6:
            q.y = h / 2
        out.append(q)
        tone = mix(SAND, SAND_LIGHT, 0.5 + 0.5 * n3(v, 1.7, seed + 2))
        tone = mix(tone, SAND_DEEP, max(0.0, -v.y / h) * 0.4 + max(0.0, n3(v, 4.0, seed + 9)) * 0.18)
        # Joints: the rounded rim that turns to a neighbour or down is in shade, the upper rim catches the sun.
        joint = max(abs(nrm.x), -nrm.y)
        tone = mix(tone, SAND_DEEP * 0.55, max(0.0, joint - 0.35) * 1.25)
        if nrm.y > 0.45:
            tone = mix(tone, SAND_LIGHT, 0.5)
        cols.append(tone)
    return out, faces, cols


def stone(name, w, h, d, seed, r=0.11, flat_top=False):
    p = Piece(name)
    p.add(*block(w, h, d, seed, r, flat_top))
    return p


def arch(name, seed, inner=1.2, thick=0.52, pillar=1.75, depth=0.72):
    """A round stone arch on two pillars, standing on the origin."""
    p = Piece(name)
    mid = inner + thick / 2
    for side in (-1, 1):
        y = 0.0
        for i, h in enumerate((0.34, 0.5, 0.46, pillar - 1.3 - 0.18, 0.18)):
            wide = {0: 0.24, 4: 0.18}.get(i, 0.0)
            rng = p.add(*block(thick + wide, h - 0.012, depth + wide, seed + i + side * 7, r=min(0.09, h * 0.4)))
            p.move(rng, offset=(side * mid, y + h / 2, 0))
            y += h
    count = 9
    for i in range(count):
        a = (i + 0.5) / count * math.pi
        key = i == count // 2
        chord = 2 * mid * math.sin(math.pi / count / 2)
        rng = p.add(*block(thick + (0.14 if key else 0.0), chord * 1.04, depth + (0.08 if key else 0.0), seed + 20 + i, r=0.08))
        p.move(rng, offset=(math.cos(a) * mid, pillar + math.sin(a) * mid, 0), rot_z=a)
    return p


# ---------------------------------------------------------------- wood
WOOD_LIGHT, WOOD, WOOD_DARK, ROPE, ROPE_DARK = lin('#a8713f'), lin('#87562c'), lin('#4f2f17'), lin('#c9ad72'), lin('#8f7140')


def wood_colour(v, along, seed, dark=0.0):
    grain = n3((v.x * (0.6 if along == 'x' else 7.0), v.y * (0.6 if along == 'y' else 7.0), v.z * (0.6 if along == 'z' else 7.0)), 1.0, seed)
    tone = mix(WOOD, WOOD_LIGHT, 0.5 + 0.5 * grain)
    return mix(tone, WOOD_DARK, dark)


def board(name, w, h, d, along, seed, r=0.025):
    p = Piece(name)
    n = {'x': (4, 1, 1), 'z': (1, 1, 4), 'y': (1, 4, 1)}[along]
    verts, faces, normals = rounded_box(w, h, d, r, n=n)
    length = {'x': w, 'y': h, 'z': d}[along]
    out, cols = [], []
    for v, nrm in zip(verts, normals):
        q = v + nrm * n3(v, 3.0, seed) * 0.008
        t = abs({'x': v.x, 'y': v.y, 'z': v.z}[along]) / (length / 2)
        out.append(q)
        cols.append(wood_colour(v, along, seed, dark=max(0.0, t - 0.9) * 5 * 0.5 + (0.25 if nrm.y < -0.5 else 0.0)))
    p.add(out, faces, cols)
    return p


def post(name, height, seed, radius=0.16):
    """A pier post standing on the origin, a little wider at the foot, wet and dark low down."""
    p = Piece(name)
    for verts, faces in tube(lambda t: radius * (1.08 - 0.1 * t), 0, height, seg=12, rings=4, cap_top=True, dome=0.03):
        cols = []
        for v in verts:
            a = math.atan2(v.z, v.x)
            streak = n3((math.cos(a) * 3, v.y * 0.3, math.sin(a) * 3), 1.0, seed)
            tone = mix(WOOD, WOOD_LIGHT, 0.5 + 0.5 * streak)
            cols.append(mix(tone, WOOD_DARK, max(0.0, 1 - v.y / height - 0.55) * 1.3 + (0.15 if v.y >= height - 1e-6 and abs(v.x) + abs(v.z) < 1e-6 else 0)))
        p.add(verts, faces, cols)
    return p


def rope_top(name, seed, radius=0.16, coils=4):
    """The top of a post with rope wound round it. Stands on the origin, 0.62 high."""
    p = Piece(name)
    height = 0.62
    for verts, faces in tube(lambda t: radius * 0.99, 0, height, seg=12, rings=2, cap_top=True, dome=0.035):
        cols = [mix(wood_colour(v, 'y', seed), WOOD_LIGHT, 0.25 if v.y >= height - 1e-6 else 0.0) for v in verts]
        p.add(verts, faces, cols)
    for c in range(coils):
        verts, faces, around = torus(radius + 0.03, 0.058, seg=14, sides=6)
        cols = []
        for (a, b) in around:
            twist = 0.5 + 0.5 * math.sin(a * 9 + b)
            cols.append(mix(ROPE_DARK, ROPE, twist))
        rng = p.add(verts, faces, cols)
        p.move(rng, offset=(0, 0.13 + c * 0.098, 0), rot_z=0.03 * (-1) ** c, rot_y=c * 0.9)
    return p


# ---------------------------------------------------------------- rocks
ROCK_LIGHT, ROCK, ROCK_WET, MOSS = lin('#a59480'), lin('#83725f'), lin('#473f37'), lin('#5f9440')


def rock(name, seed, size=(1.0, 0.72, 0.9), subdiv=3, moss=0.0):
    """A sea-worn boulder. Its foot sits a little under the origin, so it can stand in the water."""
    p = Piece(name)
    verts, faces = sphere(subdiv)
    out, cols = [], []
    for v in verts:
        d = 1 + n3(v, 1.1, seed) * 0.22 + n3(v, 2.6, seed + 3) * 0.08
        q = V((v.x * d * size[0] / 2, v.y * d * size[1] / 2, v.z * d * size[2] / 2))
        q.y = max(q.y, -size[1] * 0.22)
        q.y += size[1] * 0.22 - 0.18
        out.append(q)
        t = q.y / size[1]
        tone = mix(ROCK, ROCK_LIGHT, 0.5 + 0.5 * n3(v, 2.0, seed + 7))
        tone = mix(ROCK_WET, tone, min(1.0, max(0.0, (t + 0.15) * 3.0)))
        if moss and v.y > 0.55:
            tone = mix(tone, MOSS, moss * min(1.0, (v.y - 0.55) * 4))
        cols.append(tone)
    p.add(out, faces, cols)
    return p


# ---------------------------------------------------------------- plants
LEAF_DARK, LEAF, LEAF_LIGHT = lin('#1c5c14'), lin('#3d941c'), lin('#7cc62c')
PETAL, PETAL_LIGHT, POLLEN = lin('#b3126c'), lin('#dd3a98'), lin('#f0c030')


def leaf(p, length, width, yaw, pitch, droop, seed, base=(0, 0, 0), tint=0.0):
    """One broad leaf: a folded oval that bends down towards its tip."""
    rows = 5
    verts, cols, faces = [], [], []
    for i in range(rows + 1):
        t = i / rows
        half = width / 2 * math.sin(math.pi * min(1.0, t * 0.92 + 0.06)) ** 0.8
        ang = pitch - droop * t * t
        along = length * t
        cx, cy = math.cos(ang) * along, math.sin(ang) * along - droop * 0.12 * length * t * t
        for s in (-1, 0, 1):
            fold = 0.0 if s == 0 else half * 0.28
            verts.append(V((cx, cy + fold, s * half)))
            shade = mix(LEAF_DARK, LEAF, t * 1.3) if s else mix(LEAF, LEAF_LIGHT, 0.55)
            cols.append(mix(shade, LEAF_LIGHT, tint + max(0.0, t - 0.6)))
    for i in range(rows):
        a = i * 3
        faces += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
    rng = p.add(verts, faces, cols)
    p.move(rng, offset=base, rot_y=yaw)


def flower(p, at, size, yaw, tilt):
    """Five broad petals and a small yellow heart."""
    verts, cols, faces = [V((0, 0, 0))], [PETAL * 0.7], []
    petals = 5
    for i in range(petals):
        a = i / petals * math.tau
        for da, rr in ((-0.62, 0.72), (0.0, 1.0), (0.62, 0.72)):
            verts.append(V((math.cos(a + da) * size * rr, size * 0.12 * rr, math.sin(a + da) * size * rr)))
            cols.append(PETAL_LIGHT if rr > 0.9 else PETAL)
        b = 1 + i * 3
        faces += [(0, b + 1, b), (0, b + 2, b + 1)]
    rng = list(p.add(verts, faces, cols))
    heart = [V((math.cos(i / 5 * math.tau) * size * 0.17, size * 0.1, math.sin(i / 5 * math.tau) * size * 0.17)) for i in range(5)] + [V((0, size * 0.16, 0))]
    rng += list(p.add(heart, [(5, (i + 1) % 5, i) for i in range(5)], [POLLEN] * 6))
    p.move(rng, offset=at, rot_z=tilt, rot_y=yaw)


def leaves(name, seed, count=11, size=0.5, spread=math.tau, flowers=0):
    """A clump of broad leaves growing from the origin."""
    rnd = random.Random(seed)
    p = Piece(name)
    for i in range(count):
        yaw = (i / count) * spread + rnd.uniform(-0.25, 0.25) - (spread - math.tau) / 2 * 0 + (math.pi / 2 - spread / 2 if spread < math.tau else 0)
        ring = i % 3
        leaf(p, size * rnd.uniform(0.75, 1.1) * (1.0 if ring else 0.8), size * rnd.uniform(0.42, 0.55), yaw,
             pitch=[1.2, 0.8, 0.5][ring] + rnd.uniform(-0.12, 0.12), droop=[0.4, 0.6, 0.75][ring], seed=seed + i,
             base=(0, 0.02, 0), tint=rnd.uniform(0, 0.25))
    for i in range(flowers):
        a, rr = rnd.uniform(0, math.tau), rnd.uniform(0.08, 0.3) * size * 1.6
        flower(p, (math.cos(a) * rr, size * rnd.uniform(0.35, 0.7), math.sin(a) * rr), size * rnd.uniform(0.13, 0.19), rnd.uniform(0, 6), rnd.uniform(-0.5, 0.5))
    return p


def vine(name, seed, drop=0.95, count=13):
    """Leaves trailing down a wall from the origin; they hang in front of it (towards the camera)."""
    rnd = random.Random(seed)
    p = Piece(name)
    for i in range(count):
        t = i / (count - 1)
        y = -drop * t + rnd.uniform(-0.03, 0.03)
        x = math.sin(t * 5 + seed) * 0.12 + rnd.uniform(-0.13, 0.13)
        yaw = -math.pi / 2 + rnd.uniform(-0.9, 0.9)
        leaf(p, rnd.uniform(0.24, 0.36) * (1.15 - 0.4 * t), rnd.uniform(0.15, 0.2), yaw, pitch=rnd.uniform(-0.9, -0.2), droop=0.6,
             seed=seed + i, base=(x, y, 0.03 + 0.04 * math.sin(i * 2.1)), tint=rnd.uniform(-0.45, -0.1))
    # A thin stem holds them together.
    stem_v, stem_c, stem_f = [], [], []
    for i in range(7):
        t = i / 6
        x = math.sin(t * 5 + seed) * 0.12
        for s in (-1, 1):
            stem_v.append(V((x + s * 0.012, -drop * t, 0.035)))
            stem_c.append(LEAF_DARK)
        if i:
            a = (i - 1) * 2
            stem_f.append((a, a + 1, a + 3, a + 2))
    p.add(stem_v, stem_f, stem_c)
    return p


def grass(name, seed, blades=9, height=0.34):
    rnd = random.Random(seed)
    p = Piece(name)
    for i in range(blades):
        yaw = rnd.uniform(0, math.tau)
        lean = rnd.uniform(0.15, 0.6)
        hgt = height * rnd.uniform(0.6, 1.15)
        wid = rnd.uniform(0.035, 0.05)
        verts, cols, faces = [], [], []
        segs = 3
        for j in range(segs + 1):
            t = j / segs
            x = lean * hgt * t * t
            verts += [V((x, hgt * t, -wid * (1 - t * 0.85))), V((x, hgt * t, wid * (1 - t * 0.85)))]
            c = mix(LEAF_DARK, LEAF_LIGHT, t)
            cols += [c, c]
            if j:
                a = (j - 1) * 2
                faces.append((a, a + 1, a + 3, a + 2))
        rng = p.add(verts, faces, cols)
        p.move(rng, offset=(rnd.uniform(-0.1, 0.1), 0, rnd.uniform(-0.08, 0.08)), rot_y=yaw)
    return p


def blossom(name, seed, radius=0.5, flowers=40, leaves_n=20):
    """A round cushion of bougainvillea: leaves underneath, flowers on top, centred on the origin."""
    rnd = random.Random(seed)
    p = Piece(name)
    for i in range(leaves_n):
        yaw, up = rnd.uniform(0, math.tau), rnd.uniform(-0.7, 0.9)
        leaf(p, radius * rnd.uniform(0.75, 1.15), radius * rnd.uniform(0.4, 0.55), yaw, pitch=up, droop=0.6, seed=seed + i, tint=rnd.uniform(0, 0.25))
    for i in range(flowers):
        y = 1 - 1.5 * (i + 0.5) / flowers
        a = i * 2.39996 + rnd.uniform(-0.2, 0.2)
        flat = math.sqrt(max(0.0, 1 - y * y))
        k = radius * rnd.uniform(0.7, 1.12)
        n = V((math.cos(a) * flat, y, math.sin(a) * flat))
        flower(p, (n.x * k, n.y * k * 0.8, n.z * k), radius * rnd.uniform(0.2, 0.3), yaw=-math.atan2(n.z, n.x) + rnd.uniform(-0.4, 0.4), tilt=-(math.pi / 2 - math.asin(max(-1, min(1, y)))) + rnd.uniform(-0.4, 0.4))
    return p


IRON, GLOW = lin('#2c2a30'), lin('#ffe28a')


def lantern(name, seed):
    """A harbour lantern hanging from the origin."""
    p = Piece(name)
    for y0, y1, r0, r1, col in ((-0.2, 0.0, 0.014, 0.014, IRON), (-0.36, -0.2, 0.19, 0.03, IRON), (-0.72, -0.36, 0.11, 0.15, GLOW), (-0.78, -0.72, 0.15, 0.15, IRON)):
        for verts, faces in tube(lambda t: r0 + (r1 - r0) * t, y0, y1, seg=6, rings=1, cap_top=True, cap_bottom=True):
            p.add(verts, faces, [col] * len(verts))
    for i in range(6):
        a = i / 6 * math.tau
        for verts, faces in tube(lambda t: 0.014, -0.72, -0.36, seg=4, rings=1, cap_top=False):
            rng = p.add(verts, faces, [IRON] * len(verts))
            for k in rng:
                t = (p.verts[k].y + 0.72) / 0.36
                rad = 0.112 + 0.04 * t
                p.verts[k] = p.verts[k] + V((math.cos(a) * rad, 0, -math.sin(a) * rad))
    return p


def barrel(name, seed, height=0.95, radius=0.33):
    p = Piece(name)
    seg = 18
    shape = lambda t: radius * (1 + 0.24 * math.sin(math.pi * t))
    for part, (verts, faces) in enumerate(tube(shape, 0, height, seg=seg, rings=8, cap_top=True)):
        cols = []
        for v in verts:
            stave = math.floor((math.atan2(-v.z, v.x) / math.tau) * seg + 0.5) % seg
            tone = mix(WOOD, WOOD_LIGHT, (stave * 37 % 11) / 11)
            cols.append(mix(tone, WOOD_DARK, 0.45 if part else 0.12 + 0.2 * (stave % 2)))
        p.add(verts, faces, cols)
    for t in (0.1, 0.32, 0.68, 0.9):
        verts, faces, _ = torus(shape(t) + 0.004, 0.03, seg=seg, sides=5)
        rng = p.add(verts, faces, [lin('#55504e')] * len(verts))
        p.move(rng, offset=(0, t * height, 0), scale=(1, 1.15, 1))
    return p


CLAY, CLAY_LIGHT, CLAY_DARK = lin('#b0552c'), lin('#cf7440'), lin('#6e2f16')


def amphora(name, seed, height=1.0):
    """A round clay jar with a painted wave."""
    p = Piece(name)
    profile = [(0.0, 0.2), (0.08, 0.27), (0.25, 0.41), (0.45, 0.47), (0.62, 0.42), (0.76, 0.28), (0.84, 0.21), (0.9, 0.22), (0.95, 0.29), (1.0, 0.3)]

    def shape(t):
        for (t0, r0), (t1, r1) in zip(profile, profile[1:]):
            if t <= t1:
                k = (t - t0) / (t1 - t0)
                k = k * k * (3 - 2 * k)
                return (r0 + (r1 - r0) * k) * height
        return profile[-1][1] * height
    for part, (verts, faces) in enumerate(tube(shape, 0, height, seg=24, rings=20, cap_top=True, dome=-0.12)):
        cols = []
        for v in verts:
            t = v.y / height
            wave = abs(t - 0.5 - 0.035 * math.sin(math.atan2(v.z, v.x) * 6))
            tone = mix(CLAY, CLAY_LIGHT, 0.5 + 0.5 * n3(v, 2.5, seed))
            tone = mix(tone, CLAY_DARK, max(0.0, 0.25 - t) * 1.6)
            if wave < 0.035 and not part:
                tone = lin('#e8c48c')
            cols.append(CLAY_DARK * 0.4 if part else tone)
        p.add(verts, faces, cols)
    return p


def drum(name, seed):
    """A sail drum: a low barrel with striped sail cloth stretched over it. 1 wide, 0.5 high, stands on the origin."""
    p = Piece(name)
    seg = 24
    for verts, faces in tube(lambda t: 0.4 + 0.05 * math.sin(math.pi * t), 0, 0.4, seg=seg, rings=3, cap_top=False):
        p.add(verts, faces, [mix(WOOD, WOOD_DARK, 0.25 * (round(math.atan2(-v.z, v.x) / math.tau * seg) % 2)) for v in verts])
    red, white = lin('#d8392b'), lin('#efe6d2')
    verts, cols, faces = [], [], []
    rings = 5
    for i in range(seg):
        for j in range(rings + 1):
            t = j / rings
            rad = 0.49 * (1 - t)
            # Two rims per wedge keep the stripes sharp.
            for e in (0, 1):
                a = (i + e) / seg * math.tau
                verts.append(V((math.cos(a) * rad, 0.4 + 0.1 * math.sqrt(max(0.0, 1 - (1 - t) ** 2)), -math.sin(a) * rad)))
                cols.append(red if (i // 3) % 2 else white)
        base = i * (rings + 1) * 2
        for j in range(rings):
            a = base + j * 2
            faces.append((a, a + 1, a + 3, a + 2))
    p.add(verts, faces, cols)
    ring_v, ring_f, around = torus(0.47, 0.045, seg=22, sides=6)
    rng = p.add(ring_v, ring_f, [mix(ROPE_DARK, ROPE, 0.5 + 0.5 * math.sin(a * 11 + b)) for a, b in around])
    p.move(rng, offset=(0, 0.37, 0))
    return p


def urchin(name, seed):
    """A sulky sea urchin with spines all round and two eyes to the front (towards the camera)."""
    rnd = random.Random(seed)
    p = Piece(name)
    dark, mid, tip = lin('#2a1440'), lin('#5b2a86'), lin('#b57be6')
    cy, rad = 0.24, 0.22
    verts, faces = sphere(2)
    p.add([V((v.x * rad, v.y * rad * 0.9 + cy, v.z * rad)) for v in verts], faces, [mix(dark, mid, 0.5 + 0.5 * v.y) for v in verts])
    count = 46
    for i in range(count):
        y = 1 - 1.55 * (i + 0.5) / count
        a = i * 2.39996
        flat = math.sqrt(max(0.0, 1 - y * y))
        n = V((math.cos(a) * flat, y, math.sin(a) * flat))
        if n.z > 0.72 and -0.25 < n.y < 0.6 and abs(n.x) < 0.6:
            continue  # room for the eyes
        side = n.cross(V((0.3, 1, 0.2))).normalized()
        up = n.cross(side).normalized()
        base = n * rad * 0.8 + V((0, cy, 0))
        ring = [base + (side * math.cos(k * math.tau / 4) + up * math.sin(k * math.tau / 4)) * 0.034 for k in range(4)]
        end = base + n * rnd.uniform(0.2, 0.29)
        end.y = max(0.02, end.y)
        p.add(ring + [end], [(k, (k + 1) % 4, 4) for k in range(4)], [mid] * 4 + [tip])
    for sx in (-1, 1):
        for radius, z, y, col in ((0.066, 0.2, 0.0, lin('#f3efe6')), (0.03, 0.252, -0.008, lin('#120a18'))):
            v2, f2 = sphere(2)
            p.add([V((v.x * radius + sx * 0.082, v.y * radius + cy + 0.05 + y, v.z * radius * 0.6 + z)) for v in v2], f2, [col] * len(v2))
        # A heavy brow, low in the middle.
        bv, bf, _ = rounded_box(0.17, 0.045, 0.05, 0.015, n=(1, 1, 1))
        rng = p.add(bv, bf, [dark] * len(bv))
        p.move(rng, offset=(sx * 0.085, cy + 0.115, 0.245), rot_z=sx * 0.42)
    return p


# ---------------------------------------------------------------- afloat
BUOY_RED, BUOY_WHITE = lin('#c93a26'), lin('#ddd8cc')


def buoy(name, seed):
    p = Piece(name)
    verts, faces = sphere(2)
    out, cols = [], []
    for v in verts:
        out.append(V((v.x * 0.24, v.y * 0.2 + 0.05, v.z * 0.24)))
        cols.append(BUOY_WHITE if abs(v.y) < 0.28 else BUOY_RED)
    p.add(out, faces, cols)
    for verts2, faces2 in tube(lambda t: 0.022, 0.2, 0.62, seg=6, rings=1, cap_top=True):
        p.add(verts2, faces2, [BUOY_WHITE] * len(verts2))
    p.add([V((0.02, 0.6, 0)), V((0.24, 0.53, 0)), V((0.02, 0.46, 0))], [(0, 1, 2)], [BUOY_RED] * 3)
    return p


# ---------------------------------------------------------------- the kit
def kit():
    pieces = [
        # Wall blocks at their real size (w, h, d); the game stretches them a little to fit a course.
        stone('stone_a', 1.0, 0.62, 0.7, 1),
        stone('stone_b', 1.4, 0.62, 0.7, 2),
        stone('stone_c', 0.7, 0.62, 0.7, 3),
        stone('stone_d', 1.15, 0.62, 0.7, 4),
        # Flat-topped slabs that Ruffo walks on.
        stone('cap_a', 1.2, 0.3, 1.4, 11, r=0.09, flat_top=True),
        stone('cap_b', 1.6, 0.3, 1.4, 12, r=0.09, flat_top=True),
        stone('cap_c', 0.9, 0.3, 1.4, 13, r=0.09, flat_top=True),
        board('plank', 0.36, 0.12, 1.7, 'z', 21),
        board('beam', 1.0, 0.34, 0.18, 'x', 22),
        board('brace', 1.0, 0.11, 0.11, 'x', 23, r=0.02),
        post('post', 1.0, 31),
        rope_top('post_rope', 32),
        rock('rock_a', 41, (1.0, 0.72, 0.9)),
        rock('rock_b', 42, (1.5, 0.8, 1.1), moss=0.5),
        rock('rock_c', 43, (0.7, 0.5, 0.65)),
        leaves('leaves_a', 51, count=11, size=0.5),
        leaves('leaves_b', 52, count=9, size=0.62),
        leaves('leaves_flower', 53, count=10, size=0.48, flowers=7),
        vine('vine_a', 61),
        vine('vine_b', 62, drop=0.7, count=10),
        grass('grass', 71),
        arch('arch', 81),
        blossom('blossom', 91),
        lantern('lantern', 101),
        barrel('barrel', 121),
        amphora('amphora', 131),
        buoy('buoy', 111),
        drum('drum', 141),
        urchin('urchin', 151),
    ]
    return pieces


def main(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if not bpy.context.scene.collection.objects and bpy.context.collection is None:
        raise SystemExit('no collection to build in')
    total = 0
    for piece in kit():
        obj = piece.build()
        total += len(obj.data.polygons)
        print(f'{piece.name}: {len(piece.verts)} verts, {len(obj.data.polygons)} faces')
    for obj in bpy.data.objects:
        obj.select_set(True)
    wanted = dict(filepath=out, export_format='GLB', export_yup=True, export_apply=False, export_normals=True, export_texcoords=False,
                  export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_cameras=False,
                  export_lights=False, export_animations=False, export_skins=False, export_morph=False, export_extras=False)
    known = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    bpy.ops.export_scene.gltf(**{k: v for k, v in wanted.items() if k in known})
    print('faces in the kit:', total)


if __name__ == '__main__':
    main(sys.argv[-1] if len(sys.argv) > 1 and sys.argv[-1].endswith('.glb') else '/tmp/coast-kit.glb')
