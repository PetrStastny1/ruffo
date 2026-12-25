"""Builds what Ruffo can buy (hats, glasses, things for the neck) in Blender (bpy), headless, with vertex colours.

Run:  tools/blender/build.sh   (writes public/models/accessories.glb)

Units and axes are those of Ruffo's head bone: metres of the source model, y up, z where the bill points, x to the side.
Hats stand on y = 0 with the head below; glasses have the middle between the eyes at the origin; things for the neck go
round the y axis. src/render/accessories.ts places them on the bones.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import coast_kit as k  # noqa: E402  (brings bpy with it)
from coast_kit import Piece, V, lin, mix, rounded_box, sphere, torus  # noqa: E402

WHITE, CREAM, NAVY, RED, BLACK = lin('#efeae0'), lin('#dccfae'), lin('#1d2f58'), lin('#c5281f'), lin('#17151c')
GOLD, GOLD_DARK, STRAW, STRAW_DARK, PINK, YELLOW = lin('#e0a52a'), lin('#a86c12'), lin('#dcb45e'), lin('#b88a38'), lin('#e0408e'), lin('#f0bf2c')


def lathe(p, profile, seg=28, wobble=None):
    """Turn a profile [(radius, y, colour), ...] round the y axis. wobble(angle, radius, y) may move a point: returns (radius, y)."""
    verts, cols, faces = [], [], []
    for r, y, c in profile:
        for i in range(seg):
            a = i / seg * math.tau
            rr, yy = wobble(a, r, y) if wobble else (r, y)
            verts.append(V((math.sin(a) * rr, yy, math.cos(a) * rr)))
            cols.append(c)
    for j in range(len(profile) - 1):
        for i in range(seg):
            a, b = j * seg + i, j * seg + (i + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    return p.add(verts, faces, cols)


def dedup(profile):
    """A colour change needs two rims on the same spot."""
    out = []
    for i, item in enumerate(profile):
        if i and out[-1][2] is not item[2]:
            out.append((out[-1][0], out[-1][1], item[2]))
        out.append(item)
    return out


def ball(p, at, r, colour, sub=2, squash=(1, 1, 1)):
    v, f = sphere(sub)
    return p.add([V((q.x * r * squash[0] + at[0], q.y * r * squash[1] + at[1], q.z * r * squash[2] + at[2])) for q in v], f, [colour] * len(v))


def ring(p, R, r, at, colour, seg=24, sides=7, rot_x=0.0, rot_y=0.0, colours=None):
    v, f, around = torus(R, r, seg=seg, sides=sides)
    rng = p.add(v, f, [colours(a) if colours else colour for a, _ in around])
    p.move(rng, offset=at, rot_x=rot_x, rot_y=rot_y)
    return rng


def sailor(name):
    p = Piece(name)
    lathe(p, dedup([(0.15, 0.0, WHITE), (0.176, 0.0, WHITE), (0.182, 0.008, NAVY), (0.187, 0.028, NAVY), (0.19, 0.036, WHITE), (0.196, 0.075, WHITE), (0.186, 0.085, WHITE)]))
    lathe(p, [(0.186, 0.085, WHITE), (0.172, 0.078, CREAM), (0.158, 0.04, CREAM), (0.15, 0.07, CREAM), (0.142, 0.11, WHITE), (0.11, 0.142, WHITE), (0.06, 0.156, WHITE), (0.001, 0.16, WHITE)])
    ball(p, (0, 0.18, 0), 0.042, RED)
    return p


def visor(p, r0, r1, y, colour, spread=1.05, drop=0.05, thick=0.012):
    seg = 18
    for up, dy in ((True, 0.0), (False, -thick)):
        verts, faces = [], []
        for i in range(seg + 1):
            a = -spread + 2 * spread * i / seg
            edge = math.cos(a / spread * math.pi / 2) ** 0.5
            for t in (0.0, 0.5, 1.0):
                r = r0 + (r1 - r0) * t * edge
                verts.append(V((math.sin(a) * r, y - drop * t * t * edge + dy, math.cos(a) * r)))
        for i in range(seg):
            for j in range(2):
                q = (i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3)
                faces.append(q if up else q[::-1])
        p.add(verts, faces, [colour] * len(verts))


def anchor(p, at, s, colour):
    """A small raised anchor on the front of a cap."""
    x, y, z = at
    for w, h, dx, dy in ((0.2, 1.3, 0, 0), (0.75, 0.17, 0, 0.35)):
        v, f, _ = rounded_box(w * s, h * s, 0.3 * s, 0.05 * s, n=(1, 1, 1))
        rng = p.add(v, f, [colour] * len(v))
        p.move(rng, offset=(x + dx * s, y + dy * s, z))
    ring(p, 0.17 * s, 0.07 * s, (x, y + 0.78 * s, z), colour, seg=12, sides=5, rot_x=math.pi / 2)
    for i in range(9):
        a = math.pi + (i / 8) * math.pi
        ball(p, (x + math.cos(a) * 0.55 * s, y - 0.1 * s + math.sin(a) * 0.5 * s, z), 0.12 * s, colour, sub=1)


def captain(name):
    p = Piece(name)
    lathe(p, dedup([(0.158, 0.0, NAVY), (0.162, 0.05, NAVY), (0.166, 0.056, WHITE), (0.215, 0.1, WHITE), (0.222, 0.118, WHITE), (0.205, 0.136, WHITE), (0.11, 0.15, WHITE), (0.001, 0.153, WHITE)]),
          wobble=lambda a, r, y: (r, y + (0.04 * math.cos(a) * (y / 0.15) * (r / 0.2) if y > 0.057 else 0)))
    visor(p, 0.155, 0.255, 0.012, BLACK)
    ring(p, 0.166, 0.01, (0, 0.016, 0), GOLD, seg=28, sides=6)
    anchor(p, (0, 0.082, 0.2), 0.052, GOLD)
    return p


def boater(name):
    p = Piece(name)
    lathe(p, dedup([(0.15, -0.006, STRAW_DARK), (0.262, -0.006, STRAW_DARK), (0.27, 0.004, STRAW), (0.262, 0.013, STRAW), (0.152, 0.013, STRAW), (0.154, 0.014, NAVY), (0.153, 0.034, NAVY),
                    (0.1535, 0.035, RED), (0.153, 0.052, RED), (0.152, 0.053, STRAW), (0.148, 0.108, STRAW), (0.138, 0.116, STRAW), (0.001, 0.118, STRAW)]))
    for i in range(2):  # the ribbon's tails at the side
        v, f, _ = rounded_box(0.012, 0.085, 0.035, 0.005, n=(1, 1, 1))
        rng = p.add(v, f, [RED if i else NAVY] * len(v))
        p.move(rng, offset=(-0.16, -0.012, -0.055 - i * 0.035), rot_x=0.25 + i * 0.3)
    return p


def pirate(name):
    p = Piece(name)
    felt, inside = lin('#26222e'), lin('#3a3344')

    def fold(a, r, y):
        if r < 0.17:
            return r, y
        out = (r - 0.16) / 0.14
        up = 0.5 + 0.5 * math.cos(3 * a)  # three turned-up sides, one of them in front
        return 0.16 + (r - 0.16) * (1.0 - 0.72 * up), y + out * (0.185 * up + 0.01)
    lathe(p, dedup([(0.155, 0.0, felt), (0.2, 0.0, felt), (0.25, 0.0, felt), (0.292, 0.002, felt), (0.3, 0.002, GOLD), (0.302, 0.012, GOLD), (0.294, 0.016, GOLD),
                    (0.25, 0.012, inside), (0.2, 0.012, inside), (0.165, 0.012, inside), (0.15, 0.06, felt), (0.13, 0.11, felt), (0.08, 0.14, felt), (0.001, 0.148, felt)]), seg=48, wobble=fold)
    # A shell instead of a skull: nobody gets hurt on this ship.
    z = 0.214
    for i in range(7):
        a = -0.95 + i * 1.9 / 6
        rng = ball(p, (0, 0, 0), 0.034, WHITE, sub=1, squash=(0.42, 1.35, 0.4))
        p.move(rng, offset=(math.sin(a) * 0.03, 0.105 + math.cos(a) * 0.026, z), rot_z=-a)
    ball(p, (0, 0.076, z), 0.02, WHITE, sub=1, squash=(1.2, 0.7, 0.7))
    return p


def tophat(name):
    p = Piece(name)
    silk, dark = lin('#2b2438'), lin('#1c1726')
    lathe(p, dedup([(0.14, -0.004, dark), (0.225, 0.004, dark), (0.24, 0.02, silk), (0.232, 0.028, silk), (0.2, 0.016, silk), (0.142, 0.014, silk), (0.143, 0.015, RED), (0.141, 0.062, RED), (0.14, 0.063, silk),
                    (0.146, 0.16, silk), (0.158, 0.25, silk), (0.15, 0.262, silk), (0.001, 0.264, silk)]), seg=32)
    return p


def crown(name):
    p = Piece(name)
    seg = 40
    verts, cols, faces = [], [], []
    rows = 5
    for wall, r0 in ((0, 0.158), (1, 0.146)):
        for i in range(seg):
            a = i / seg * math.tau
            tooth = 0.5 + 0.5 * math.cos(a * 5)
            top = 0.075 + 0.085 * tooth ** 1.6
            for j in range(rows + 1):
                t = j / rows
                r = r0 + 0.028 * t
                verts.append(V((math.sin(a) * r, top * t, math.cos(a) * r)))
                cols.append(mix(GOLD_DARK, GOLD, 0.35 + 0.65 * t))
        base = wall * seg * (rows + 1)
        for i in range(seg):
            n = (i + 1) % seg
            for j in range(rows):
                q = (base + i * (rows + 1) + j, base + n * (rows + 1) + j, base + n * (rows + 1) + j + 1, base + i * (rows + 1) + j + 1)
                faces.append(q if wall == 0 else q[::-1])
    p.add(verts, faces, cols)
    ring(p, 0.156, 0.014, (0, 0.012, 0), GOLD, seg=32)
    for i in range(5):
        a = i / 5 * math.tau
        ball(p, (math.sin(a) * 0.182, 0.17, math.cos(a) * 0.182), 0.021, GOLD, sub=2)
        ball(p, (math.sin(a) * 0.17, 0.062, math.cos(a) * 0.17), 0.021, [RED, lin('#1f8fc0'), lin('#2a9a4c'), RED, lin('#1f8fc0')][i], sub=2, squash=(1, 1.15, 1))
    return p


# ---------------------------------------------------------------- glasses
EYE_X, TURN = 0.13, 0.82


def outline(kind, n=40):
    pts = []
    for i in range(n):
        a = i / n * math.tau
        c, s = math.cos(a), math.sin(a)
        if kind == 'star':
            r = 0.078 * (1 + 0.34 * math.cos(5 * (a - math.pi / 2)))
            pts.append((c * r, s * r))
        else:
            e = 0.62
            pts.append((math.copysign(abs(c) ** e, c) * 0.084 * (1 + 0.1 * s), math.copysign(abs(s) ** e, s) * 0.062))
    return pts


def lens(p, side, kind, frame, glass, thick):
    pts = outline(kind)
    n = len(pts)
    place = dict(offset=(side * EYE_X, 0, 0), rot_y=side * TURN)
    verts = [V((x, y, 0.004)) for x, y in pts] + [V((0, 0, 0.016))]
    p.move(p.add(verts, [(i, (i + 1) % n, n) for i in range(n)], [glass] * n + [mix(glass, WHITE, 0.25)]), **place)
    # The frame: a square bead along the outline.
    fv, ff = [], []
    for x, y in pts:
        d = math.hypot(x, y)
        ux, uy = x / d, y / d
        for out, z in ((-thick, -0.008), (thick, -0.008), (thick, 0.012), (-thick, 0.012)):
            fv.append(V((x + ux * out, y + uy * out, z)))
    for i in range(n):
        for j in range(4):
            a, b = i * 4 + j, i * 4 + (j + 1) % 4
            c, d = ((i + 1) % n) * 4 + (j + 1) % 4, ((i + 1) % n) * 4 + j
            ff.append((d, c, b, a))
    p.move(p.add(fv, ff, [frame] * len(fv)), **place)


def bar(p, a, b, r, colour):
    """A thin rod between two points."""
    a, b = V(a), V(b)
    d = (b - a).normalized()
    side = d.cross(V((0, 1, 0.01))).normalized()
    up = side.cross(d).normalized()
    verts = [q + side * math.cos(i * math.tau / 5) * r + up * math.sin(i * math.tau / 5) * r for q in (a, b) for i in range(5)]
    p.add(verts, [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)], [colour] * 10)


def glasses(name, kind, frame, glass, thick=0.009):
    p = Piece(name)
    for s in (-1, 1):
        lens(p, s, kind, frame, glass, thick)
        hinge = (s * (EYE_X + 0.08 * math.cos(TURN)), 0.02, -0.08 * math.sin(TURN))
        bar(p, hinge, (s * 0.2, 0.02, -0.16), 0.008, frame)
        bar(p, (s * 0.2, 0.02, -0.16), (s * 0.19, -0.02, -0.25), 0.008, frame)
    inner = EYE_X - 0.08 * math.cos(TURN)
    bar(p, (-inner, 0.015, 0.08 * math.sin(TURN)), (inner, 0.015, 0.08 * math.sin(TURN)), 0.009, frame)
    return p


def monocle(name):
    p = Piece(name)
    # On the side the camera sees when Ruffo runs to the right.
    rng = ring(p, 0.078, 0.011, (0, 0, 0), GOLD, seg=28, sides=7, rot_x=math.pi / 2)
    n = 24
    disc = [V((math.cos(i / n * math.tau) * 0.07, math.sin(i / n * math.tau) * 0.07, 0.0)) for i in range(n)] + [V((0, 0, 0.012))]
    rng2 = p.add(disc, [(i, (i + 1) % n, n) for i in range(n)], [lin('#a9d4ea')] * (n + 1))
    for r in (rng, rng2):
        p.move(r, offset=(-EYE_X, 0, 0.006), rot_y=-TURN)
    # A chain that sags to the back of the head.
    for i in range(15):
        t = i / 14
        ball(p, (-0.17 - 0.03 * math.sin(math.pi * t), -0.06 - 0.13 * math.sin(math.pi * t) + 0.03 * t, -0.05 - 0.2 * t), 0.0095, GOLD, sub=1)
    return p


# ---------------------------------------------------------------- round the neck
def scarf(name):
    p = Piece(name)
    red, stripe = lin('#c9301f'), lin('#f0d9a4')
    cols = lambda a: stripe if int(a / math.tau * 18) % 3 == 0 else red
    for i, (R, y) in enumerate(((0.078, 0.0), (0.086, 0.05))):
        ring(p, R, 0.036, (0, y, 0), red, seg=36, sides=9, rot_x=0.12 * (-1) ** i, colours=cols)
    ball(p, (-0.05, 0.02, -0.085), 0.042, red)
    for i, (dx, dz, ln) in enumerate(((-0.07, -0.02, 0.26), (-0.03, -0.06, 0.2))):
        verts, faces, col = [], [], []
        rows = 8
        for j in range(rows + 1):
            t = j / rows
            w = 0.034 + 0.022 * t
            cx, cy, cz = -0.05 + dx * t, 0.02 - 0.05 * t - 0.09 * t * t, -0.09 + dz - ln * t
            for s, side in ((-1, 0.008), (1, 0.008), (1, -0.008), (-1, -0.008)):
                verts.append(V((cx + side, cy + s * w, cz)))
                col.append(stripe if j in (6, 7) else red)
            if j:
                for e in range(4):
                    a, b = (j - 1) * 4 + e, (j - 1) * 4 + (e + 1) % 4
                    faces.append((a, b, b + 4, a + 4))
        n = len(verts)
        faces.append((n - 4, n - 3, n - 2, n - 1))
        p.add(verts, faces, col)
    return p


def bow(name):
    p = Piece(name)
    red, dot = lin('#b81f4a'), lin('#f3e2c0')
    ring(p, 0.062, 0.016, (0, 0, 0), red, seg=22, sides=6)
    start = len(p.verts)
    for s in (-1, 1):
        v, f = sphere(3)
        out, col = [], []
        for q in v:
            t = (q.x * s + 1) / 2
            size = 0.25 + 0.75 * t
            out.append(V((s * 0.018 + q.x * 0.075 + s * 0.062, q.y * 0.085 * size, q.z * 0.03 * (0.6 + 0.4 * t))))
            spots = math.sin(q.x * 9 + 1) * math.sin(q.y * 8)
            col.append(dot if spots > 0.55 else red)
        p.add(out, f, col)
    v, f, _ = rounded_box(0.045, 0.06, 0.05, 0.016, n=(1, 1, 1))
    p.add(v, f, [mix(red, BLACK, 0.25)] * len(v))
    # Turned half towards the camera, or the bill would hide it.
    p.move(range(start, len(p.verts)), offset=(0, 0, 0.088))
    p.move(range(start, len(p.verts)), rot_y=-0.75)
    return p


def lifering(name):
    p = Piece(name)
    cols = lambda a: RED if int(a / math.tau * 8 + 0.5) % 2 else WHITE
    ring(p, 0.165, 0.058, (0, 0, 0), RED, seg=48, sides=12, colours=cols)
    for i in range(4):
        a = (i + 0.5) / 4 * math.tau + math.pi / 8
        ring(p, 0.06, 0.009, (math.cos(a) * 0.165, 0, -math.sin(a) * 0.165), CREAM, seg=14, sides=5, rot_x=math.pi / 2, rot_y=a)
    return p


def medal(name):
    p = Piece(name)
    blue = lin('#2456b0')
    ring(p, 0.07, 0.014, (0, 0.05, 0), blue, seg=24, sides=6, rot_x=-0.35)
    start = len(p.verts)
    for s in (-1, 1):
        v, f, _ = rounded_box(0.03, 0.17, 0.008, 0.003, n=(1, 2, 1))
        rng = p.add(v, f, [blue] * len(v))
        p.move(rng, offset=(s * 0.032, -0.035, 0.108), rot_z=s * -0.33, rot_x=0.42)
    lathe_rng = lathe(p, [(0.001, 0.0, GOLD), (0.055, 0.0, GOLD), (0.06, 0.006, GOLD_DARK), (0.075, 0.008, GOLD), (0.082, 0.0, GOLD), (0.078, -0.012, GOLD_DARK), (0.001, -0.012, GOLD_DARK)], seg=28)
    p.move(lathe_rng, offset=(0, -0.17, 0.15), rot_x=math.pi / 2 - 0.12)
    # Number one, of course.
    for w, h, dx, dy in ((0.018, 0.066, 0.002, 0), (0.044, 0.014, 0.002, -0.031), (0.018, 0.012, -0.012, 0.023)):
        v, f, _ = rounded_box(w, h, 0.012, 0.003, n=(1, 1, 1))
        p.move(p.add(v, f, [GOLD_DARK] * len(v)), offset=(dx, -0.17 + dy, 0.157), rot_x=-0.12)
    p.move(range(start, len(p.verts)), rot_y=-0.75)
    return p


def kit():
    return [
        sailor('sailor'), captain('captain'), boater('boater'), pirate('pirate'), tophat('tophat'), crown('crown'),
        glasses('shades', 'round', BLACK, lin('#26303f'), thick=0.011), glasses('stars', 'star', PINK, lin('#5b3fc4'), thick=0.011), monocle('monocle'),
        scarf('scarf'), bow('bow'), lifering('ring'), medal('medal'),
    ]


if __name__ == '__main__':
    k.export(kit(), sys.argv[-1])
