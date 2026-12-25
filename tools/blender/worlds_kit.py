"""Pieces for the worlds after the coast, in the same way as coast_kit.py: vertex colours, no textures, game axes.
White Islands (windmill, wind sock, fan), Smoking Mountain (geyser mouth, basalt, palm, torch), Cold Fjord (ice, snow,
pine), Shipwreck Cove (anchor, chain, ribs, mast, chest, coral).

Run:  /opt/bpy/bin/python tools/blender/worlds_kit.py <out.glb>
"""
import math
import random
import sys
from pathlib import Path

import bpy  # noqa: F401  first: it puts Blender's own modules on the path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from coast_kit import (  # noqa: E402
    IRON, LEAF, LEAF_DARK, LEAF_LIGHT, Piece, ROPE, ROPE_DARK, V, WOOD, WOOD_DARK, WOOD_LIGHT, block, export, leaf, lin, mix, n3, rounded_box, sphere,
    torus, tube, wood_colour,
)

CLOTH, CLOTH_SHADE = lin('#f3ead6'), lin('#cdbf9f')
RED, BLUE, WHITE = lin('#d8392b'), lin('#2f6fb8'), lin('#f1ece0')


def box(p, w, h, d, at, col, r=0.02, rot_y=0.0, rot_z=0.0, rot_x=0.0, n=(1, 1, 1), shade=0.25):
    verts, faces, normals = rounded_box(w, h, d, r, n=n)
    rng = p.add(verts, faces, [mix(col, col * 0.45, shade * max(0.0, -nn.y) + shade * 0.6 * (1 - (v.y / h + 0.5))) for v, nn in zip(verts, normals)])
    p.move(rng, offset=at, rot_y=rot_y, rot_z=rot_z, rot_x=rot_x)
    return rng


def pipe(p, radius, a, b, col, seg=8, rings=1, dark=None):
    """A round bar from a to b."""
    a, b = V(a), V(b)
    d = b - a
    length = d.length
    rot_z = -math.acos(max(-1, min(1, d.y / length)))
    rot_y = math.atan2(-d.z, d.x) if abs(d.x) + abs(d.z) > 1e-9 else 0.0
    f = radius if callable(radius) else (lambda t: radius)
    for verts, faces in tube(f, 0, length, seg=seg, rings=rings, cap_top=True, cap_bottom=True):
        rng = p.add(verts, faces, [mix(col, dark if dark is not None else col * 0.55, 0.5 - 0.5 * math.cos(math.atan2(v.z, v.x) * 2 + v.y * 3)) for v in verts])
        p.move(rng, offset=(a.x, a.y, a.z), rot_z=rot_z, rot_y=rot_y)


def ball(p, radius, at, col, squash=1.0, bump=0.0, seed=0, light=None, subdiv=2):
    verts, faces = sphere(subdiv)
    out, cols = [], []
    for v in verts:
        k = radius * (1 + bump * n3(v, 2.2, seed))
        out.append(V((v.x * k + at[0], v.y * k * squash + at[1], v.z * k + at[2])))
        cols.append(mix(col * 0.6, light if light is not None else col, 0.5 + 0.5 * v.y))
    p.add(out, faces, cols)


# ---------------------------------------------------------------- White Islands
def mill(name, seed):
    """A small white windmill that stands behind the walkway; its sails turn on their own (mill_sails) at (0, 2.75, 0.95)."""
    p = Piece(name)
    white, shade = lin('#f6f1e6'), lin('#c3cad6')
    body = lambda t: 0.95 - 0.27 * t
    for verts, faces in tube(body, 0, 2.7, seg=20, rings=8, cap_top=False):
        p.add([v + V((v.x, 0, v.z)) * n3(v, 2.0, seed) * 0.03 for v in verts], faces,
              [mix(mix(white, shade, max(0.0, -v.z) * 0.5 + 0.15 + 0.15 * n3(v, 3.0, seed)), shade * 0.55, max(0.0, 0.25 - v.y) * 2) for v in verts])
    # A thatched cap with a rough edge.
    thatch, straw = lin('#8a6a3a'), lin('#c9a560')
    for verts, faces in tube(lambda t: 0.92 * (1 - t) + 0.02, 2.6, 3.65, seg=20, rings=5, cap_top=False, cap_bottom=True):
        p.add([V((v.x, v.y - (0.06 * abs(math.sin(math.atan2(v.z, v.x) * 7)) if v.y < 2.62 else 0), v.z)) for v in verts], faces,
              [mix(thatch, straw, 0.5 + 0.5 * math.sin(math.atan2(v.z, v.x) * 15) * 0.8) for v in verts])
    # Blue door and two windows to the front.
    box(p, 0.46, 0.95, 0.1, (0, 0.5, 0.9), BLUE, rot_x=-0.1)
    box(p, 0.6, 0.12, 0.2, (0, 1.02, 0.88), white)
    for y, x in ((1.75, -0.3), (1.95, 0.34)):
        box(p, 0.24, 0.32, 0.1, (x, y, body(y / 2.7) * 0.94), BLUE, rot_x=-0.1)
    pipe(p, 0.07, (0, 2.75, 0.5), (0, 2.75, 1.0), WOOD_DARK)
    return p


def mill_sails(name, seed):
    """Eight cloth sails round the origin, facing the camera."""
    p = Piece(name)
    for i in range(8):
        a = i / 8 * math.tau
        c, s = math.cos(a), math.sin(a)
        pipe(p, 0.025, (0, 0, 0), (c * 1.45, s * 1.45, 0), WOOD, seg=5, dark=WOOD_DARK)
        verts = [V((c * 0.35, s * 0.35, 0.02)), V((c * 1.38, s * 1.38, 0.02)), V((c * 1.05 - s * 0.42, s * 1.05 + c * 0.42, 0.12))]
        p.add(verts, [(0, 1, 2)], [CLOTH_SHADE, CLOTH, CLOTH])
        p.add([v - V((0, 0, 0.012)) for v in verts], [(2, 1, 0)], [CLOTH_SHADE, CLOTH, CLOTH])
    ball(p, 0.1, (0, 0, 0.04), WOOD_DARK)
    return p


def windsock(name, seed):
    """A striped wind sock pointing along +x, hung at the origin."""
    p = Piece(name)
    seg, rings = 12, 10
    verts, cols, faces = [], [], []
    for j in range(rings + 1):
        t = j / rings
        rad = 0.2 - 0.09 * t
        for i in range(seg):
            a = i / seg * math.tau
            verts.append(V((t * 1.25, math.sin(a) * rad - 0.22 * t * t, math.cos(a) * rad)))
            cols.append((RED if int(t * 4.999) % 2 == 0 else WHITE) * (0.75 + 0.25 * math.sin(a)))
    for j in range(rings):
        for i in range(seg):
            a, b = j * seg + i, j * seg + (i + 1) % seg
            faces += [(a, a + seg, b + seg, b), (b, b + seg, a + seg, a)]
    # Two skins, so it can be seen into.
    n = len(verts)
    p.add(verts + [V((v.x, v.y * 0.95 - 0.011 * v.x * v.x, v.z * 0.95)) for v in verts], [f for k, f in enumerate(faces) if k % 2 == 0] + [tuple(i + n for i in f) for k, f in enumerate(faces) if k % 2], cols + [c * 0.5 for c in cols])
    ring_v, ring_f, _ = torus(0.2, 0.022, seg=16, sides=5)
    rng = p.add(ring_v, ring_f, [IRON] * len(ring_v))
    p.move(rng, rot_z=math.pi / 2)
    return p


def fan_base(name, seed):
    """A round wooden frame, 2 wide, that carries the fan of a rising wind. Top at y = 0."""
    p = Piece(name)
    for R, y in ((0.98, -0.08), (0.98, -0.34)):
        verts, faces, around = torus(R, 0.09, seg=28, sides=6)
        rng = p.add(verts, faces, [mix(ROPE_DARK, ROPE, 0.5 + 0.5 * math.sin(a * 24 + b)) for a, b in around])
        p.move(rng, offset=(0, y, 0))
    for i in range(12):
        a = i / 12 * math.tau
        box(p, 0.3, 0.46, 0.08, (math.cos(a) * 0.98, -0.22, -math.sin(a) * 0.98), mix(WOOD, WOOD_LIGHT, (i * 5 % 7) / 7), rot_y=a + math.pi / 2)
    for i in range(3):
        a = i / 3 * math.pi
        box(p, 1.9, 0.09, 0.12, (0, -0.4, 0), WOOD_DARK, rot_y=a)
    return p


def fan_sails(name, seed):
    """Four broad tilted sails lying flat, turning about y."""
    p = Piece(name)
    for i in range(4):
        a = i / 4 * math.tau
        verts, cols = [], []
        for u in (0.12, 0.5, 0.86):
            for w in (-1, 0, 1):
                half = 0.18 + 0.14 * u
                verts.append(V((u, w * 0.09 + 0.02, w * half)))
                cols.append(mix(CLOTH_SHADE, RED if i % 2 else CLOTH, 0.7 + 0.3 * (w + 1) / 2))
        faces = []
        for r in range(2):
            for c in range(2):
                k = r * 3 + c
                faces += [(k, k + 1, k + 4, k + 3)]
        rng = list(p.add(verts, faces, cols))
        rng += list(p.add([v - V((0, 0.015, 0)) for v in verts], [tuple(reversed(f)) for f in faces], [c * 0.7 for c in cols]))
        p.move(rng, rot_y=a)
    for verts, faces in tube(lambda t: 0.13, -0.3, 0.09, seg=10, rings=1, cap_top=True, dome=0.05):
        p.add(verts, faces, [WOOD_DARK] * len(verts))
    return p


def lavender(name, seed):
    rnd = random.Random(seed)
    p = Piece(name)
    stem, bloom, tip = lin('#6f8a4a'), lin('#6a4fc0'), lin('#a98cf0')
    for i in range(22):
        yaw, lean, h = rnd.uniform(0, math.tau), rnd.uniform(0.1, 0.5), rnd.uniform(0.32, 0.55)
        c, s = math.cos(yaw), math.sin(yaw)
        base = V((c * 0.08, 0, s * 0.08))
        end = V((c * lean * h, h, s * lean * h)) + base
        w = V((-s, 0, c)) * 0.012
        p.add([base - w, base + w, end + w, end - w], [(0, 1, 2, 3), (3, 2, 1, 0)][:1], [stem * 0.6, stem * 0.6, stem, stem])
        d = (end - base).normalized()
        side = V((-s, 0, c)) * 0.035
        out = d.cross(side).normalized() * 0.035
        a, b = end - d * 0.05, end + d * 0.17
        ring = [a + side, a + out, a - side, a - out]
        p.add(ring + [b], [(k, (k + 1) % 4, 4) for k in range(4)] + [((k + 1) % 4, k, 4) for k in range(4)][:0], [bloom] * 4 + [tip])
    return p


# ---------------------------------------------------------------- the Smoking Mountain
BASALT, BASALT_LIGHT, SULPHUR = lin('#3b3a42'), lin('#6d6b75'), lin('#e0b83c')


def vent(name, seed):
    """The mouth of a geyser: a low crusted ring, 1.7 wide, 0.28 high, dark and wet inside. The middle is the origin."""
    p = Piece(name)
    seg = 24
    prof = [(0.95, -0.02), (0.82, 0.1), (0.7, 0.23), (0.6, 0.27), (0.5, 0.2), (0.45, 0.02), (0.0, -0.02)]
    verts, cols, faces = [], [], []
    for j, (rad, y) in enumerate(prof):
        for i in range(seg):
            a = i / seg * math.tau
            k = 1 + 0.07 * n3((math.cos(a) * 2, j, math.sin(a) * 2), 1.0, seed)
            verts.append(V((math.cos(a) * rad * k, y * (1 + 0.25 * n3((math.cos(a) * 3, 5, math.sin(a) * 3), 1.0, seed)), -math.sin(a) * rad * k)))
            crust = mix(BASALT_LIGHT, lin('#d9cdb4'), min(1.0, j / 2))
            cols.append(lin('#2a6f78') if j >= 5 else SULPHUR if j == 4 else crust)
    for j in range(len(prof) - 1):
        for i in range(seg):
            a, b = j * seg + i, j * seg + (i + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    p.add(verts, faces, cols)
    return p


def basalt(name, seed, count=7, high=2.4):
    """A stand of six-sided stone columns."""
    rnd = random.Random(seed)
    p = Piece(name)
    spots = [(0, 0)] + [(math.cos(i / 6 * math.tau) * 0.5, math.sin(i / 6 * math.tau) * 0.5) for i in range(6)]
    for i, (x, z) in enumerate(spots[:count]):
        h = high * rnd.uniform(0.35, 1.0) * (1.0 if i else 1.05)
        for part, (verts, faces) in enumerate(tube(lambda t: 0.285, 0, h, seg=6, rings=3, cap_top=True)):
            p.add([v + V((x, 0, z * 0.8)) for v in verts], faces,
                  [mix(mix(BASALT, BASALT_LIGHT, 0.85 if part else 0.25 + 0.3 * n3(v, 2.5, seed + i)), lin('#5f9440'), 0.55 if part and rnd.random() < 0.5 else 0) for v in verts])
    return p


def palm(name, seed, height=3.6):
    rnd = random.Random(seed)
    p = Piece(name)
    bark, bark_dark = lin('#9a744a'), lin('#5b3d22')
    lean = 0.55
    at = lambda t: V((lean * t * t, height * t, 0))
    seg, rings = 9, 14
    verts, cols, faces = [], [], []
    for j in range(rings + 1):
        t = j / rings
        rad = (0.2 - 0.09 * t) * (1.12 if j % 2 else 0.95)
        for i in range(seg):
            a = i / seg * math.tau
            verts.append(at(t) + V((math.cos(a) * rad, 0, -math.sin(a) * rad)))
            cols.append(bark if j % 2 else bark_dark)
    for j in range(rings):
        for i in range(seg):
            a, b = j * seg + i, j * seg + (i + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    p.add(verts, faces, cols)
    top = at(1.0)
    # Fronds: a bent rib with leaflets on both sides.
    for k in range(9):
        yaw = k / 9 * math.tau + rnd.uniform(-0.2, 0.2)
        length = rnd.uniform(1.5, 1.95)
        rise = rnd.uniform(0.15, 0.6)
        c, s = math.cos(yaw), math.sin(yaw)
        rib = lambda t: top + V((c * length * t, rise * math.sin(t * 2.2) * 1.2 - 1.15 * t * t, s * length * t))
        for i in range(11):
            t = 0.1 + i / 11 * 0.88
            q, fwd = rib(t), (rib(t + 0.02) - rib(t)).normalized()
            out = V((-s, 0, c))
            reach = 0.5 * math.sin(math.pi * min(1, t * 0.85 + 0.15)) + 0.08
            for sgn in (-1, 1):
                tip = q + (out * sgn * 0.9 + fwd * 0.55 + V((0, -0.35, 0))) * reach
                verts = [q - fwd * 0.075, q + fwd * 0.075, tip]
                tone = mix(LEAF_DARK, LEAF_LIGHT, 0.25 + 0.6 * t)
                p.add(verts, [(0, 1, 2) if sgn > 0 else (1, 0, 2)], [tone * 0.7, tone * 0.7, tone])
    for k in range(4):
        a = k / 4 * math.tau
        ball(p, 0.13, (top.x + math.cos(a) * 0.17, top.y - 0.12, math.sin(a) * 0.17), lin('#6b4424'), subdiv=1)
    return p


def torch(name, seed):
    """A bamboo torch 1.7 high; the flame is drawn by the game."""
    p = Piece(name)
    cane = lin('#c7a25a')
    for j in range(5):
        pipe(p, 0.045, (0, j * 0.3, 0), (0, j * 0.3 + 0.29, 0), cane, seg=7, dark=cane * 0.6)
        verts, faces, _ = torus(0.047, 0.012, seg=10, sides=4)
        rng = p.add(verts, faces, [cane * 0.45] * len(verts))
        p.move(rng, offset=(0, j * 0.3 + 0.29, 0))
    for verts, faces in tube(lambda t: 0.06 + 0.07 * t, 1.45, 1.72, seg=9, rings=2, cap_top=True, dome=0.03):
        p.add(verts, faces, [mix(WOOD_DARK, cane, 0.4 + 0.3 * math.sin(math.atan2(v.z, v.x) * 9)) for v in verts])
    return p


def fern(name, seed):
    rnd = random.Random(seed)
    p = Piece(name)
    for i in range(12):
        leaf(p, rnd.uniform(0.6, 0.85), rnd.uniform(0.14, 0.2), i / 12 * math.tau + rnd.uniform(-0.2, 0.2), pitch=rnd.uniform(0.8, 1.25), droop=rnd.uniform(1.0, 1.5), seed=seed + i, tint=rnd.uniform(-0.1, 0.35))
    return p


# ---------------------------------------------------------------- the Cold Fjord
ICE, ICE_LIGHT, ICE_DEEP, SNOW, SNOW_SHADE = lin('#63bfe6'), lin('#bdeefb'), lin('#2f86bd'), lin('#f7fbff'), lin('#b9cfe6')


def ice_slab(name, w, seed):
    """Thick clear ice on top of a quay, w wide, 1 deep (stretched by the game), 0.16 high; its top is at y = 0."""
    p = Piece(name)
    verts, faces, normals = rounded_box(w, 0.2, 1.0, 0.06, n=(6, 1, 4))
    out, cols = [], []
    for v, nn in zip(verts, normals):
        q = V((v.x, v.y - 0.1, v.z))
        if nn.y < 0.4:
            q += V((nn.x, 0, nn.z)) * n3(v, 4.0, seed) * 0.05
        crack = abs(n3((v.x * 1.7, 0, v.z * 2.3), 1.0, seed))
        out.append(q)
        cols.append(mix(ICE_DEEP, mix(ICE, ICE_LIGHT, 0.45 + 0.5 * n3(v, 1.5, seed + 3) + (0.5 if crack < 0.05 else 0)), 0.35 + 0.65 * max(0.0, nn.y)))
    p.add(out, faces, cols)
    return p


def icicles(name, seed, w=1.0):
    """A row of icicles hanging from the origin's edge."""
    rnd = random.Random(seed)
    p = Piece(name)
    x = -w / 2
    while x < w / 2:
        rad, length = rnd.uniform(0.035, 0.075), rnd.uniform(0.15, 0.62)
        ring = [V((x + math.cos(k / 6 * math.tau) * rad, 0, -math.sin(k / 6 * math.tau) * rad)) for k in range(6)]
        mid = [V((v.x * 0.55 + x * 0.45, -length * 0.55, v.z * 0.55)) for v in ring]
        p.add(ring + mid + [V((x, -length, 0))], [((k + 1) % 6, k, k + 6, (k + 1) % 6 + 6) for k in range(6)] + [((k + 1) % 6 + 6, k + 6, 12) for k in range(6)], [ICE] * 6 + [ICE_LIGHT] * 6 + [ICE_LIGHT])
        x += rad + rnd.uniform(0.05, 0.13)
    return p


def snow(name, seed, w=1.6, h=0.32, d=0.8):
    """A soft drift, its foot on the origin."""
    p = Piece(name)
    verts, faces = sphere(3)
    out, cols = [], []
    for v in verts:
        k = 1 + 0.16 * n3(v, 1.6, seed)
        out.append(V((v.x * w / 2 * k, max(-0.03, v.y * h * k), v.z * d / 2 * k)))
        cols.append(mix(SNOW_SHADE, SNOW, min(1.0, 0.35 + max(0.0, v.y) * 0.9)))
    p.add(out, faces, cols)
    return p


def pine(name, seed, height=2.6):
    """A fir with snow on its boughs."""
    p = Piece(name)
    pipe(p, 0.1, (0, 0, 0), (0, 0.6, 0), WOOD, dark=WOOD_DARK)
    green, deep = lin('#2f6b4a'), lin('#143c2c')
    tiers = 5
    for k in range(tiers):
        t = k / tiers
        y0 = 0.35 + t * (height - 0.9)
        rad, h = 0.85 * (1 - t * 0.78), 0.95 - t * 0.25
        seg = 14
        rim = []
        for i in range(seg):
            a = i / seg * math.tau + k * 0.7
            rr = rad * (1.0 if i % 2 else 0.78)
            rim.append(V((math.cos(a) * rr, y0 - (0.1 if i % 2 else 0), -math.sin(a) * rr)))
        mid = [V((v.x * 0.5, y0 + h * 0.42, v.z * 0.5)) for v in rim]
        p.add(rim + mid + [V((0, y0 + h, 0))], [(i, (i + 1) % seg, (i + 1) % seg + seg, i + seg) for i in range(seg)] + [(i + seg, (i + 1) % seg + seg, 2 * seg) for i in range(seg)],
              [deep if i % 2 == 0 else mix(green, SNOW, 0.55) for i in range(seg)] + [mix(green, SNOW, 0.12) if i % 2 else deep for i in range(seg)] + [mix(green, SNOW, 0.7 if k == tiers - 1 else 0.3)])
        p.add([v * 1.0 for v in rim] + [V((0, y0 + 0.08, 0))], [((i + 1) % seg, i, seg) for i in range(seg)], [deep * 0.6] * (seg + 1))
    return p


# ---------------------------------------------------------------- Shipwreck Cove
RUST, RUST_LIGHT = lin('#5a3426'), lin('#94583a')


def rusty(v, seed):
    return mix(lin('#33343c'), mix(RUST, RUST_LIGHT, 0.5 + 0.5 * n3(v, 6.0, seed)), 0.5 + 0.5 * n3(v, 2.6, seed + 3))


def anchor(name, seed):
    """A big iron anchor, its middle at the origin, hanging from its ring at (0, 0.72, 0)."""
    p = Piece(name)
    def add(rng):
        for i in rng:
            p.cols[i] = rusty(p.verts[i], seed)
    before = len(p.verts)
    pipe(p, lambda t: 0.085 + 0.02 * (1 - t), (0, -0.55, 0), (0, 0.55, 0), IRON, seg=8, rings=4)
    pipe(p, 0.05, (-0.38, 0.36, 0), (0.38, 0.36, 0), IRON, seg=8)
    for s in (-1, 1):
        ball(p, 0.075, (s * 0.38, 0.36, 0), IRON, subdiv=1)
    # Arms: an arc from the crown up to both flukes.
    prev = V((0, -0.55, 0))
    for s in (-1, 1):
        last = V((0, -0.55, 0))
        for i in range(1, 7):
            a = i / 6 * 1.15
            q = V((s * math.sin(a) * 0.66, -0.55 + (1 - math.cos(a)) * 0.66, 0))
            pipe(p, lambda t: 0.1 - 0.008 * i, tuple(last), tuple(q), IRON, seg=7)
            last = q
        tip = last + V((s * 0.02, 0.3, 0))
        w = V((s * -0.17, -0.02, 0))
        for z in (0.035, -0.035):
            pass
        fl = [last + V((s * 0.12, -0.1, 0)), last + w, tip]
        p.add([v + V((0, 0, 0.05)) for v in fl] + [v - V((0, 0, 0.05)) for v in fl],
              [(0, 1, 2) if s < 0 else (1, 0, 2), (4, 3, 5) if s < 0 else (3, 4, 5), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], [IRON] * 6)
    verts, faces, _ = torus(0.13, 0.035, seg=14, sides=6)
    rng = p.add(verts, faces, [IRON] * len(verts))
    p.move(rng, offset=(0, 0.66, 0), rot_x=math.pi / 2)
    add(range(before, len(p.verts)))
    # Barnacles.
    rnd = random.Random(seed)
    for i in range(9):
        a = rnd.uniform(-1.0, 1.0)
        ball(p, rnd.uniform(0.025, 0.045), (math.sin(a) * 0.66, -0.55 + (1 - math.cos(a)) * 0.66, 0.085), lin('#d8cfb8'), subdiv=1)
    return p


def link(name, seed):
    """Two crossed chain links, 0.5 high, hanging from the origin."""
    p = Piece(name)
    for k in range(2):
        verts, faces, _ = torus(0.095, 0.03, seg=12, sides=5)
        rng = p.add(verts, faces, [rusty(v, seed + k) for v in verts])
        p.move(rng, scale=(1, 1, 1.55), rot_x=math.pi / 2)
        p.move(rng, offset=(0, -0.125 - k * 0.25, 0), rot_y=k * math.pi / 2)
    return p


def ribs(name, seed):
    """What is left of a hull: five curved ribs on a keel, 4 long, 2.6 high."""
    p = Piece(name)
    old, dark = lin('#7d6a55'), lin('#3d332a')
    box(p, 4.2, 0.24, 0.3, (0, 0.05, 0), dark, r=0.05, n=(3, 1, 1))
    for i in range(5):
        x = -1.7 + i * 0.85
        high = [1.5, 2.3, 2.6, 2.1, 1.2][i]
        last = V((x, 0.1, 0.1))
        for k in range(1, 8):
            t = k / 7
            q = V((x + 0.05 * math.sin(i * 3 + t), 0.1 + high * t, -0.75 * math.sin(t * 1.9)))
            pipe(p, lambda s, t=t: 0.105 - 0.045 * t, tuple(last), tuple(q), mix(old, dark, 0.3 * (i % 2)), seg=6, dark=dark)
            last = q
    for y, z in ((0.75, -0.42), (1.2, -0.62)):
        box(p, 2.9, 0.22, 0.07, (0.1, y, z), old, rot_z=0.03, n=(4, 1, 1))
    return p


def mast(name, seed):
    """A broken mast with a torn sail, 4.4 high."""
    p = Piece(name)
    old, dark = lin('#8a7256'), lin('#43362a')
    pipe(p, lambda t: 0.16 - 0.05 * t, (0, 0, 0), (0.35, 4.4, 0), old, seg=9, rings=6, dark=dark)
    pipe(p, 0.07, (-1.1, 3.25, 0.05), (1.45, 3.5, 0.05), old, seg=7, dark=dark)
    cols_n, rows = 9, 7
    verts, cols, faces = [], [], []
    rnd = random.Random(seed)
    drop = [rnd.uniform(0.55, 1.0) for _ in range(cols_n + 1)]
    for i in range(cols_n + 1):
        for j in range(rows + 1):
            u, t = i / cols_n, j / rows
            verts.append(V((-0.95 + 2.2 * u, 3.24 + 0.22 * u - 1.9 * t * drop[i], 0.1 + 0.32 * math.sin(t * 2.6) * (0.6 + 0.4 * math.sin(u * 5)))))
            cols.append(mix(CLOTH_SHADE, CLOTH, 0.5 + 0.5 * math.sin(u * 9 + t * 2)) * (0.92 - 0.25 * t))
    for i in range(cols_n):
        for j in range(rows):
            a = i * (rows + 1) + j
            if (i, j) in ((3, 4), (3, 5), (4, 5), (7, 3)):
                continue
            faces.append((a + 1, a + rows + 2, a + rows + 1, a))
    n = len(verts)
    p.add(verts + [v - V((0, 0, 0.012)) for v in verts], faces + [tuple(reversed([i + n for i in f])) for f in faces], cols + [c * 0.7 for c in cols])
    return p


def chest(name, seed):
    """A treasure chest, shut. 0.95 wide."""
    p = Piece(name)
    box(p, 0.95, 0.42, 0.6, (0, 0.21, 0), WOOD, r=0.03, n=(3, 1, 2))
    seg = 8
    verts, cols, faces = [], [], []
    for i in range(seg + 1):
        a = i / seg * math.pi
        for x in (-0.475, 0.475):
            verts.append(V((x, 0.42 + math.sin(a) * 0.27, math.cos(a) * 0.3)))
            cols.append(mix(WOOD_DARK, WOOD_LIGHT, (i % 2) * 0.6 + 0.2))
    for i in range(seg):
        k = i * 2
        faces.append((k, k + 1, k + 3, k + 2))
    faces.append(tuple(range(0, 2 * seg + 2, 2))[::-1])
    faces.append(tuple(range(1, 2 * seg + 3, 2)))
    p.add(verts, faces, cols)
    gold = lin('#e8b23a')
    for x in (-0.36, 0.0, 0.36):
        for i in range(seg):
            a0, a1 = i / seg * math.pi, (i + 1) / seg * math.pi
            q = [V((x + dx, 0.42 + math.sin(a) * 0.29, math.cos(a) * 0.32)) for a in (a0, a1) for dx in (-0.045, 0.045)]
            p.add(q, [(0, 1, 3, 2)], [gold if i % 2 else gold * 0.8] * 4)
        box(p, 0.09, 0.42, 0.03, (x, 0.21, 0.31), gold)
    box(p, 0.16, 0.17, 0.06, (0, 0.42, 0.33), gold)
    return p


def coral(name, seed):
    """A fan of red coral and a few shells of barnacles."""
    rnd = random.Random(seed)
    p = Piece(name)
    red, pink = lin('#c8402f'), lin('#f08a6a')

    def branch(at, d, length, rad, depth):
        end = at + d * length
        pipe(p, lambda t: rad * (1 - 0.3 * t), tuple(at), tuple(end), mix(red, pink, 0.3 * (3 - depth)), seg=6, dark=red * 0.7)
        if depth == 0:
            ball(p, rad * 0.9, tuple(end), pink, subdiv=1)
            return
        for s in (-1, 1):
            q = V((d.x + s * rnd.uniform(0.45, 0.8), d.y + 0.15, d.z + rnd.uniform(-0.3, 0.3))).normalized()
            branch(end, q, length * 0.72, rad * 0.72, depth - 1)
    for k in range(3):
        branch(V((rnd.uniform(-0.12, 0.12), 0, rnd.uniform(-0.1, 0.1))), V((rnd.uniform(-0.5, 0.5), 1, rnd.uniform(-0.2, 0.2))).normalized(), 0.26, 0.05, 3)
    return p


def kit():
    return [
        mill('mill', 201), mill_sails('mill_sails', 202), windsock('windsock', 203), fan_base('fan_base', 204), fan_sails('fan_sails', 205), lavender('lavender', 206),
        vent('vent', 211), basalt('basalt_a', 212), basalt('basalt_b', 213, count=5, high=1.5), palm('palm', 214), torch('torch', 215), fern('fern', 216),
        ice_slab('ice_a', 1.6, 221), ice_slab('ice_b', 2.4, 222), icicles('icicles', 223), snow('snow_a', 224), snow('snow_b', 225, w=1.0, h=0.42, d=0.7), pine('pine_a', 226), pine('pine_b', 227, height=1.8),
        anchor('anchor', 231), link('link', 232), ribs('ribs', 233), mast('mast', 234), chest('chest', 235), coral('coral', 236),
    ]


if __name__ == '__main__':
    export(kit(), sys.argv[-1])
