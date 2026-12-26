"""Paints over the cards rendered by tools/blender/backdrops.py, cuts the coast and the clouds out of the painting, and packs
them: public/backdrop-<world>.webp, public/backdrop-common.webp (clouds, boats, smoke) and src/content/backdrop.json.

python3 tools/backdrops.py <dir with the renders> <coast-strip.png>

Every island gets a light brush filter, a line of foam where it meets the water and its reflection below. Distance, haze and
the time of day are added in the game (src/render/backdrop.ts).
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
src, strip_path = Path(sys.argv[1]), sys.argv[2]
strip8 = cv2.imread(strip_path)
coast = cv2.cvtColor(strip8, cv2.COLOR_BGR2RGB).astype(np.float32) / 255
W, HORIZON = 1888, 574


# ---------------------------------------------------------------- the clear sky, from the zenith down to the horizon
def sky_rows():
    out = np.zeros((HORIZON, 3), np.float32)
    out[:235] = np.median(coast[:235, 640:800], axis=1)
    out[235:] = np.median(coast[235:HORIZON, 484:512], axis=1)
    return np.stack([cv2.GaussianBlur(np.pad(out[:, c], 60, mode='edge')[:, None], (1, 0), 22, sigmaY=22)[60:-60, 0] for c in range(3)], 1)


#: How each world tints it: at the top and at the horizon.
TINTS = {
    'coast': ((1, 1, 1), (1, 1, 1)), 'isles': ((0.98, 1.0, 1.02), (1.02, 1.0, 0.98)), 'volcano': ((0.96, 0.98, 0.98), (1.06, 0.98, 0.92)),
    'fjord': ((0.92, 0.96, 0.98), (1.02, 1.0, 1.0)), 'wreck': ((0.95, 0.95, 0.95), (1.04, 0.98, 0.93)),
}


def ramp(world):
    top, low = (np.array(c, np.float32) for c in TINTS[world])
    t = np.linspace(0, 1, HORIZON)[:, None]
    rows = np.clip(sky_rows() * (top * (1 - t) + low * t), 0, 1)
    return ['#%02x%02x%02x' % tuple(int(v) for v in (rows[round(q)] * 255).round()) for q in np.linspace(0, HORIZON - 1, 24)]


# ---------------------------------------------------------------- pictures: colour, alpha, size in metres
def bled(rgb, alpha, sigma=4):
    """The colour run out past its edge, so neither the brush nor the mipmaps pull in what was around it."""
    m = (alpha > 0.6).astype(np.float32)
    out, have = rgb * m[..., None], m
    for s in (sigma, sigma * 4, sigma * 16):
        c = cv2.GaussianBlur(rgb * m[..., None], (0, 0), s)
        k = cv2.GaussianBlur(m, (0, 0), s)
        fill = (have < 0.5) & (k > 0.01)
        out[fill] = (c / np.maximum(k, 1e-3)[..., None])[fill]
        have = np.where(fill, 1, have)
    return out


def kuwahara(img, r):
    """The flat, soft strokes of a brush: every pixel takes the calmest of the four corners around it."""
    k = (r + 1, r + 1)
    grey = img.mean(2)
    best, out = np.full(grey.shape, 1e9, np.float32), np.zeros_like(img)
    for ax in (0, r):
        for ay in (0, r):
            m = cv2.blur(img, k, anchor=(ax, ay))
            g = cv2.blur(grey, k, anchor=(ax, ay))
            v = cv2.blur(grey * grey, k, anchor=(ax, ay)) - g * g
            take = v < best
            best = np.where(take, v, best)
            out[take] = m[take]
    return out


def rendered(name, brush=3):
    raw = cv2.imread(str(src / f'{name}.png'), cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
    info = json.loads((src / f'{name}.json').read_text())
    alpha = raw[..., 3]
    rgb = bled(cv2.cvtColor(raw[..., :3], cv2.COLOR_BGR2RGB), alpha)
    if brush:
        rgb = rgb * 0.4 + kuwahara(rgb, brush) * 0.6
    grey = rgb.mean(2, keepdims=True)
    return np.clip(grey + (rgb - grey) * 1.1, 0, 1), alpha, info


#: The painted island (village, arch, piers) on the strip: a rough outline, what is surely rock, and what is surely sky or sea.
BAY = (540, 240, 1540, 668)
OUTLINE = [(552, 612), (560, 570), (575, 535), (594, 505), (618, 482), (642, 466), (668, 455), (684, 412), (700, 412), (706, 440), (716, 425), (724, 450), (742, 440), (746, 385), (762, 385), (768, 432), (800, 418), (836, 430), (860, 436), (884, 432), (896, 410), (905, 365), (930, 355), (952, 330), (984, 335), (994, 350), (1020, 338), (1052, 342), (1056, 295), (1098, 252), (1106, 252), (1146, 300), (1146, 335), (1172, 330), (1178, 305), (1210, 300), (1222, 310), (1232, 272), (1242, 272), (1250, 325), (1276, 316), (1300, 340), (1300, 360), (1314, 420), (1326, 404), (1350, 406), (1356, 450), (1364, 440), (1380, 460), (1388, 448), (1398, 470), (1398, 498), (1428, 500), (1430, 455), (1444, 434), (1462, 455), (1462, 530), (1474, 460), (1486, 450), (1502, 470), (1502, 548), (1526, 566), (1526, 578), (1400, 584), (1384, 590), (1384, 622), (1260, 628), (1246, 648), (1100, 650), (1060, 652), (900, 652), (900, 622), (800, 620), (700, 624)]
ROCK = [[(575, 560), (600, 520), (720, 500), (770, 540), (765, 605), (600, 605)], [(780, 520), (800, 490), (850, 478), (890, 500), (893, 520), (870, 515), (850, 508), (832, 512), (812, 530), (800, 560), (797, 600), (775, 590)], [(900, 500), (1080, 520), (1080, 580), (905, 585)], [(1062, 318), (1138, 318), (1138, 440), (1062, 440)], [(955, 440), (1060, 420), (1060, 490), (960, 490)], [(1090, 450), (1240, 470), (1236, 560), (1130, 540)], [(1100, 600), (1240, 606), (1236, 636), (1110, 636)], [(1225, 380), (1296, 380), (1300, 430), (1240, 420)], [(940, 590), (1090, 596), (1090, 612), (925, 610)]]
OPEN = [[(806, 600), (808, 560), (820, 532), (838, 518), (856, 516), (872, 524), (884, 545), (888, 600), (888, 634), (800, 634)], [(1262, 630), (1400, 630), (1400, 668), (1262, 668)], [(540, 628), (890, 628), (890, 668), (540, 668)]]
#: Its lit windows at night: centre and half size on the strip.
BAY_WINDOWS = [
    [1082.7, 335, 4, 8], [1116, 336, 4, 8], [1023.3, 447.3, 4, 4.5], [1044, 449.3, 4, 6], [965, 444, 2, 3], [982.7, 445, 2, 3],
    [1182.7, 490, 4.5, 8], [1217.7, 489.3, 4.5, 8], [1200, 531, 6, 11], [1199.3, 419.3, 2.5, 5], [1215.7, 419.3, 2.5, 5],
    [1275.3, 478.7, 2.5, 7], [1289.3, 479.3, 2.5, 7], [1300, 529.3, 8, 8], [1324.3, 531, 6, 9], [1154, 595, 9, 7],
]


def painted_bay():
    x0, y0, x1, y1 = BAY
    s = 2
    pic = cv2.resize(strip8[y0:y1, x0:x1], None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
    mask = np.full(pic.shape[:2], cv2.GC_BGD, np.uint8)

    def on(points):
        return np.array([((x - x0) * s, (y - y0) * s) for x, y in points], np.int32)
    cv2.fillPoly(mask, [on(OUTLINE)], cv2.GC_PR_FGD)
    b, g, r = (pic[..., i].astype(int) for i in range(3))
    warm = cv2.erode(((r - b > 18) | (g - b > 18)).astype(np.uint8), np.ones((5, 5)))
    mask[(mask == cv2.GC_PR_FGD) & (warm > 0)] = cv2.GC_FGD
    for poly in ROCK:
        cv2.fillPoly(mask, [on(poly)], cv2.GC_FGD)
    for poly in OPEN:
        cv2.fillPoly(mask, [on(poly)], cv2.GC_BGD)
    cv2.setRNGSeed(1)
    cv2.grabCut(pic, mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    solid = ((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)).astype(np.uint8)
    # A pixel in from the edge, where the blue of the sky no longer shows.
    solid = cv2.erode(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    alpha = np.clip(cv2.GaussianBlur(solid.astype(np.float32), (0, 0), 1.3), 0, 1)
    inner = cv2.erode(solid, np.ones((3, 3), np.uint8)).astype(np.float32)
    rgb = cv2.cvtColor(pic, cv2.COLOR_BGR2RGB).astype(np.float32) / 255
    rgb = np.where(inner[..., None] > 0, rgb, bled(rgb, inner, 3))
    size = (1160, round(1160 * pic.shape[0] / pic.shape[1]))
    rgb, alpha = cv2.resize(rgb, size, interpolation=cv2.INTER_AREA), cv2.resize(alpha, size, interpolation=cv2.INTER_AREA)
    w, h = x1 - x0, y1 - y0
    info = {'w': 88.0, 'h': 88.0 * h / w, 'foot': (644 - y0) / h, 'marks': {},
            'windows': [[(x - x0) / w, (y - y0) / h, a / w, b / h] for x, y, a, b in BAY_WINDOWS]}
    return np.clip(rgb, 0, 1), alpha, info


#: Clouds on the strip. Where the top of the painting cuts one off (between two columns) it gets a new round edge out of circles.
CLOUDS = {
    'cloud-big': ((800, 0, 1888, 262), ((1212, 1474), 48, [(1262, 62, 57), (1330, 65, 60), (1398, 62, 57), (1436, 76, 50)])),
    'cloud-small': ((426, 258, 720, 354), None), 'cloud-mid': ((1480, 340, 1606, 384), None), 'cloud-bit': ((320, 292, 412, 328), None),
}


def cloud(box, top):
    x0, y0, x1, y1 = box
    patch = coast[y0:y1, x0:x1].copy()
    h, w = patch.shape[:2]
    clear = np.median(np.concatenate([patch[:, :6], patch[:, -6:]], 1), axis=1)[:, None]
    clear = np.minimum(clear, np.array([0.62, 0.86, 1.0], np.float32))
    base = np.maximum(clear[..., 2] - clear[..., 0], 0.2)
    a = np.clip(1.08 - (patch[..., 2] - patch[..., 0]) / base * 1.08, 0, 1)
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    if top:
        (lo, hi), line, circles = top
        a = a * np.maximum.reduce([np.clip((r - np.hypot(xx - cx, yy - cy)) / 4, 0, 1) for cx, cy, r in circles] + [np.clip((yy - line) / 5, 0, 1), np.clip((lo - xx) / 6, 0, 1), np.clip((xx - hi) / 6, 0, 1)])
    # No veil of leftover sky, and nothing may touch the edge of its card.
    a = np.clip((a - 0.14) / 0.8, 0, 1)
    if top:
        # The seam where two paintings meet left a veil of sky beside this one: it goes, the solid parts stay.
        veil = np.clip((560 - np.arange(w)) / 160, 0, 1)[None]
        strict = np.clip((cv2.GaussianBlur(a, (0, 0), 3) - 0.42) / 0.3, 0, 1)
        a = a * (1 - veil * (1 - strict))
    ends = np.minimum(np.arange(w), w - 1 - np.arange(w))[None].clip(0, 14) / 14
    a = a * ends * (np.minimum(np.arange(h) if not top else np.arange(h) * 6, h - 1 - np.arange(h))[:, None].clip(0, 12) / 12)
    return np.clip(bled(patch, (a > 0.4).astype(np.float32), 5), 0, 1) * 0.5 + patch * 0.5, a, {'w': float(w), 'h': float(h), 'foot': 1.0, 'windows': [], 'marks': {}}


def soft(rgb, alpha, info):
    """Smoke has no hard edges."""
    k = np.clip(cv2.GaussianBlur(alpha, (0, 0), 7) * 1.9 - 0.9, 0, 1)
    return cv2.GaussianBlur(rgb, (0, 0), 4), cv2.GaussianBlur(k, (0, 0), 5), info


# ---------------------------------------------------------------- foam and reflection
def afloat(rgb, alpha, info, seed):
    h, w = alpha.shape
    solid = alpha > 0.5
    foot = np.where(solid.any(0), h - 1 - solid[::-1].argmax(0), -1)
    sea = info['foot'] * h
    deep = round(max(10, 0.3 * sea))
    pad = 6
    H, Wd = max(h, round(sea) + deep) + pad, w + 2 * pad
    land, la = np.zeros((H, Wd, 3), np.float32), np.zeros((H, Wd), np.float32)
    land[:h, pad:-pad], la[:h, pad:-pad] = rgb, alpha
    ref, ra = np.zeros_like(land), np.zeros_like(la)
    for x in range(w):
        f = foot[x]
        # Only what stands in the water throws a reflection, not the underside of a branch or a sail.
        if f < 0 or f < sea - 0.2 * h:
            continue
        ys = np.arange(f + 1, min(H, f + 1 + deep))
        ss = np.clip(f - ((ys - f) * 1.7).astype(int), 0, h - 1)
        ref[ys, x + pad] = bled_rows(rgb[ss, x], solid[ss, x])
        ra[ys, x + pad] = np.where(solid[ss, x], 0.5, 0) * (1 - (ys - f) / deep) ** 1.2
    blur = max(1.2, w / 420)
    ref = cv2.GaussianBlur(ref * ra[..., None], (0, 0), sigmaX=blur, sigmaY=blur * 1.6)
    ra = cv2.GaussianBlur(ra, (0, 0), sigmaX=blur, sigmaY=blur * 1.6)
    ref = np.clip(ref / np.maximum(ra, 1e-3)[..., None] * np.array([0.62, 0.8, 0.9], np.float32), 0, 1)
    # A white line where it meets the sea, thicker here, thinner there.
    rng = np.random.default_rng(seed)
    noise = cv2.GaussianBlur(rng.standard_normal((1, w)).astype(np.float32), (0, 0), sigmaX=w / 110, sigmaY=0.1)[0]
    noise /= noise.std()
    foam = np.zeros((H, Wd), np.float32)
    unit = max(1.0, w / info['w'] * 0.17)
    for x in range(w):
        f = foot[x]
        if f >= sea - 0.2 * h:
            thick = max(0.8, (1.3 + 0.8 * noise[x])) * unit
            foam[max(0, int(f - thick * 0.6)):min(H, int(f + thick) + 1), x + pad] = 0.95
    foam = cv2.GaussianBlur(foam, (0, 0), sigmaX=1.8 * unit, sigmaY=0.7 * unit)
    out, oa = over(land, la, ref, ra)
    out, oa = over(np.full_like(out, 0.985), foam, out, oa)
    out = np.where(oa[..., None] > 0.02, out, bled(out, np.where(oa > 0.3, 1.0, 0).astype(np.float32), 3))
    k = [w / Wd, h / H]
    return out, oa, {**info, 'w': info['w'] / k[0], 'h': info['h'] / k[1], 'foot': info['foot'] * k[1],
                     'windows': [[(x * w + pad) / Wd, y * k[1], a * k[0], b * k[1]] for x, y, a, b in info['windows']],
                     'marks': {n: [(x * w + pad) / Wd, y * k[1]] for n, (x, y) in info['marks'].items()}}


def bled_rows(col, ok):
    """Gaps in a mirrored column take the nearest colour above them."""
    last = np.maximum.accumulate(np.where(ok, np.arange(len(ok)), 0))
    return col[last]


def over(a, aa, b, ba):
    o = aa + ba * (1 - aa)
    return (a * aa[..., None] + b * (ba * (1 - aa))[..., None]) / np.maximum(o, 1e-4)[..., None], o


# ---------------------------------------------------------------- packing
def pack(name, cards):
    """Shelves, tallest first; the width that wastes least."""
    gap = 8
    order = sorted(cards, key=lambda n: -cards[n][1].shape[0])
    best = None
    for width in range(max(c[1].shape[1] for c in cards.values()) + 2 * gap, 2049, 32):
        x, y, tall, at = gap, gap, 0, {}
        for n in order:
            h, w = cards[n][1].shape
            if x + w + gap > width:
                x, y, tall = gap, y + tall + gap, 0
            at[n] = (x, y)
            x, tall = x + w + gap, max(tall, h)
        size = (width, y + tall + gap)
        if size[1] <= 2048 and (best is None or size[0] * size[1] < best[0][0] * best[0][1]):
            best = (size, at)
    (sw, sh), at = best
    sheet = np.zeros((sh, sw, 4), np.float32)
    out = {}
    for n, (rgb, alpha, info) in cards.items():
        x, y = at[n]
        h, w = alpha.shape
        sheet[y:y + h, x:x + w] = np.dstack([rgb, alpha])
        mw, mh = info['w'], info['h']
        out[n] = {
            'uv': [round(x / sw, 5), round(1 - (y + h) / sh, 5), round((x + w) / sw, 5), round(1 - y / sh, 5)],
            'w': round(mw, 2), 'h': round(mh, 2), 'below': round((1 - info['foot']) * mh, 2),
            # Metres from the middle of the foot: windows with their half sizes, and marks.
            'windows': [[round((a - 0.5) * mw, 2), round((info['foot'] - b) * mh, 2), round(c * mw, 2), round(d * mh, 2)] for a, b, c, d in info['windows']],
            'marks': {k: [round((a - 0.5) * mw, 2), round((info['foot'] - b) * mh, 2)] for k, (a, b) in info['marks'].items()},
        }
    path = ROOT / 'public' / f'backdrop-{name}.webp'
    Image.fromarray((np.clip(sheet, 0, 1) * 255).round().astype(np.uint8), 'RGBA').save(path, 'WEBP', quality=86, method=6, alpha_quality=90, exact=True)
    print(f'{name}: {sw} x {sh}, {path.stat().st_size // 1024} KB')
    return out


CARDS = {
    'coast': ['cape', 'ridge'], 'isles': ['village', 'chapel', 'ridge'], 'volcano': ['cone', 'huts', 'palms', 'ridge'],
    'fjord': ['range', 'cabins', 'forest', 'bergs'], 'wreck': ['light', 'ship', 'stacks', 'ridge'],
}
sheets = {}
for i, (world, names) in enumerate(CARDS.items()):
    cards = {n: afloat(*rendered(f'{world}-{n}'), seed=i * 10 + j) for j, n in enumerate(names)}
    if world == 'coast':
        cards['bay'] = afloat(*painted_bay(), seed=99)
    sheets[world] = pack(world, cards)
common = {n: afloat(*rendered(n, 1), seed=k) for k, n in enumerate(('boat-blue', 'boat-red', 'boat-motor'))}
common['puff'] = soft(*rendered('puff', 0))
for n, spec in CLOUDS.items():
    common[n] = cloud(*spec)
sheets['common'] = pack('common', common)
lines = [f'  "sky": {json.dumps({w: ramp(w) for w in TINTS})}', '  "sheets": {\n' + ',\n'.join(f'    {json.dumps(w)}: {{\n' + ',\n'.join(f'      {json.dumps(n)}: {json.dumps(c)}' for n, c in cards.items()) + '\n    }' for w, cards in sheets.items()) + '\n  }']
(ROOT / 'src/content/backdrop.json').write_text('{\n' + ',\n'.join(lines) + '\n}\n')
sea = np.median(coast[590:700, 1560:1600], axis=1)
print('painted sea, horizon to front:', [tuple(round(float(v), 2) for v in sea[q]) for q in (2, 30, 70, 105)])
