"""Puts sky and sea behind the land rendered by tools/blender/backdrops.py and writes public/backdrop-<world>.webp and the
places of the lit windows (src/content/windows.json).

python3 tools/backdrops.py <dir with the renders> <coast-strip.png> [world …]

Sky and clouds are cut out of the painted coast, so all worlds look painted by the same hand. The land gets a light brush
filter, haze by distance, a line of foam and a reflection. The alpha channel tells the shader what is what:
255 sky, 190 sea, 128 land.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

W, H = 1888, 700
HORIZON = round(0.82 * H)
ROOT = Path(__file__).resolve().parents[1]

src, strip_path, *only = sys.argv[1:]
src = Path(src)
coast = cv2.cvtColor(cv2.imread(strip_path), cv2.COLOR_BGR2RGB).astype(np.float32) / 255


def rows(a, b, x0, x1):
    return np.median(coast[a:b, x0:x1], axis=1)


# The clear sky, row by row, and the open sea, from places in the painting where there is nothing else.
sky_row = np.zeros((HORIZON, 3), np.float32)
sky_row[:235] = rows(0, 235, 640, 800)
sky_row[235:HORIZON] = rows(235, HORIZON, 484, 512)
for c in range(3):
    sky_row[:, c] = cv2.GaussianBlur(np.pad(sky_row[:, c], 60, mode='edge')[:, None], (1, 0), 22, sigmaY=22)[60:-60, 0]
sea_row = np.zeros((H - HORIZON, 3), np.float32)
have = rows(590, H, 1560, 1600)
sea_row[:] = have[np.clip(np.arange(H - HORIZON) * (len(have) - 1) // (H - HORIZON - 1), 0, len(have) - 1)]
for c in range(3):
    sea_row[:, c] = cv2.GaussianBlur(sea_row[:, c][:, None], (1, 0), 8, sigmaY=8)[:, 0]


def cloud(x0, y0, x1, y1, feather=26):
    """A painted cloud with its own alpha: what is less blue than the clear sky beside it."""
    patch = coast[y0:y1, x0:x1]
    clear = np.median(np.concatenate([patch[:, :6], patch[:, -6:]], 1), axis=1)[:, None]
    clear = np.minimum(clear, np.array([0.62, 0.86, 1.0], np.float32))
    base = np.maximum(clear[..., 2] - clear[..., 0], 0.2)
    a = np.clip(1.08 - (patch[..., 2] - patch[..., 0]) / base * 1.08, 0, 1)
    h, w = a.shape
    edge = np.minimum.outer(np.minimum(np.arange(h) + (0 if y0 else 999), h - 1 - np.arange(h)), np.full(w, 1e9)).clip(0, feather) / feather
    side = np.minimum(np.arange(w) + (0 if x0 else 999), (w - 1 - np.arange(w)) + (0 if x1 < W else 999)).clip(0, feather) / feather
    a = a * edge * side
    return patch, a[..., None]


CLOUDS = {
    'big': (812, 0, W, 262), 'left': (0, 0, 606, 224), 'small': (430, 262, 716, 352), 'far': (822, 306, 960, 366),
    'right': (1634, 306, W, 410), 'low': (62, 372, 270, 446), 'bit': (324, 296, 408, 326),
}
CUT = {k: cloud(*v) for k, v in CLOUDS.items()}

# Clouds cut off by the edge of the painting ('big' and 'left' at the top, 'left' and 'right' at one side) have to lie on the
# same edge here.
SKIES = {
    'isles': dict(top=(0.98, 1.0, 1.02), low=(1.02, 1.0, 0.98), clouds=[('left', 1191, 0, 1.15, True), ('small', 120, 250, 1.3, False), ('far', 480, 330, 1.5, True), ('right', 1634, 330, 1.0, False), ('bit', 900, 60, 1.6, False), ('low', 300, 430, 1.4, False)]),
    'volcano': dict(top=(0.96, 0.98, 0.98), low=(1.06, 0.98, 0.92), clouds=[('big', -240, -20, 1.0, True), ('small', 560, 330, 1.2, True), ('low', 60, 440, 1.6, False), ('far', 1640, 350, 1.6, False), ('right', 1685, 90, 0.8, False)]),
    'fjord': dict(top=(0.92, 0.96, 0.98), low=(1.02, 1.0, 1.0), clouds=[('left', 0, 0, 1.0, False), ('right', 1532, 60, 1.4, False), ('low', 1500, 400, 1.6, True), ('small', 640, 90, 1.1, False), ('far', 300, 420, 1.4, False)]),
    'wreck': dict(top=(0.95, 0.95, 0.95), low=(1.04, 0.98, 0.93), clouds=[('big', 620, 0, 1.05, True), ('left', 0, -10, 0.95, False), ('low', 200, 420, 1.8, False), ('right', 1583, 290, 1.2, False), ('far', 520, 340, 1.8, False)]),
}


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


def compose(world):
    spec = SKIES[world]
    t = np.linspace(0, 1, HORIZON)[:, None]
    sky = sky_row * (np.array(spec['top']) * (1 - t) + np.array(spec['low']) * t)
    img = np.zeros((H, W, 3), np.float32)
    img[:HORIZON] = np.clip(sky, 0, 1)[:, None]
    for name, x, y, k, flip in spec['clouds']:
        patch, a = CUT[name]
        if flip:
            patch, a = patch[:, ::-1], a[:, ::-1]
        size = (round(patch.shape[1] * k), round(patch.shape[0] * k))
        patch, a = cv2.resize(patch, size, interpolation=cv2.INTER_CUBIC), cv2.resize(a, size, interpolation=cv2.INTER_LINEAR)[..., None]
        x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + size[0]), min(HORIZON, y + size[1])
        p, q = patch[y0 - y:y1 - y, x0 - x:x1 - x], a[y0 - y:y1 - y, x0 - x:x1 - x]
        img[y0:y1, x0:x1] = img[y0:y1, x0:x1] * (1 - q) + np.clip(p, 0, 1) * q
    # The sea: rows of the painting with long soft strokes of light.
    rng = np.random.default_rng(7)
    sea = np.repeat(sea_row[:, None], W, 1)
    grain = rng.standard_normal((H - HORIZON, W)).astype(np.float32)
    strokes = cv2.GaussianBlur(grain, (0, 0), sigmaX=26, sigmaY=1.1)
    strokes /= strokes.std()
    depth_y = np.linspace(0.25, 1, H - HORIZON)[:, None]
    sea = sea * (1 + 0.035 * strokes * depth_y)[..., None]

    raw = cv2.imread(str(src / f'{world}-land.png'), cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
    if raw.shape[1] != W:
        raw = cv2.resize(raw, (W, H), interpolation=cv2.INTER_CUBIC).clip(0, 1)
    alpha = raw[..., 3:]
    land = cv2.cvtColor(raw[..., :3], cv2.COLOR_BGR2RGB)
    # Fill the colour out past its edge, so the brush does not pull the black in.
    m = (alpha[..., 0] > 0.6).astype(np.float32)
    spread = cv2.GaussianBlur(land * m[..., None], (0, 0), 4) / np.maximum(cv2.GaussianBlur(m, (0, 0), 4), 1e-3)[..., None]
    land = land * m[..., None] + spread * (1 - m[..., None])
    soft = kuwahara(land, 4)
    land = land * 0.4 + soft * 0.6
    # Warmer lights and a little more colour, like the paint.
    grey = land.mean(2, keepdims=True)
    land = np.clip(grey + (land - grey) * 1.1, 0, 1)
    dist = cv2.resize(np.load(src / f'{world}-depth.npy'), (W, H), interpolation=cv2.INTER_NEAREST)
    haze = np.clip(1 - np.exp(-(np.minimum(dist, 900) - 150) / 1000), 0, 0.42)[..., None]
    haze = cv2.GaussianBlur(haze, (0, 0), 2)[..., None] if haze.ndim == 3 else haze
    air = np.clip(sky[-60], 0, 1) * np.array([0.98, 0.99, 1.0])
    land = land * (1 - haze) + air * haze

    # Land stops where it meets the water; below that only its reflection.
    solid = alpha[..., 0] > 0.5
    foot = np.where(solid.any(0), H - 1 - solid[::-1].argmax(0), 0)
    mirror = np.zeros((H - HORIZON, W, 3), np.float32)
    weight = np.zeros((H - HORIZON, W), np.float32)
    for x in range(W):
        f = foot[x]
        if f <= HORIZON:
            continue
        for y in range(f + 1, H):
            s = f - (y - f) * 2
            if s > 0 and solid[s, x]:
                mirror[y - HORIZON, x] = land[s, x]
                weight[y - HORIZON, x] = 0.42 * (1 - (y - f) / (H - f + 1))
    mirror = cv2.GaussianBlur(mirror * weight[..., None], (0, 0), sigmaX=3.5, sigmaY=5)
    weight = cv2.GaussianBlur(weight, (0, 0), sigmaX=3.5, sigmaY=5)
    sea = sea * (1 - weight[..., None]) + mirror * np.array([0.8, 0.95, 1.05])
    img[HORIZON:] = np.clip(sea, 0, 1)
    out = img * (1 - alpha) + land * alpha
    # Foam along the foot of everything that stands in the water.
    foam = np.zeros((H, W), np.float32)
    noise = cv2.GaussianBlur(rng.standard_normal((1, W)).astype(np.float32), (0, 0), sigmaX=7, sigmaY=0.1)[0]
    noise /= noise.std()
    for x in range(W):
        if foot[x] > HORIZON + 2:
            near = (foot[x] - HORIZON) / (H - HORIZON)
            thick = max(0.8, (1.1 + 0.8 * noise[x]) * (0.8 + 2.6 * near))
            y0 = int(foot[x] - thick * 0.5)
            foam[max(0, y0):min(H, int(foot[x] + thick) + 1), x] = 0.95
    foam = cv2.GaussianBlur(foam, (0, 0), sigmaX=2.0, sigmaY=0.9)[..., None]
    out = out * (1 - foam) + np.array([0.97, 0.99, 1.0]) * foam

    mask = np.full((H, W), 255, np.float32)
    mask[HORIZON:] = 190
    keep = alpha[..., 0] * (1 - foam[..., 0] * 0.0)
    mask = mask * (1 - keep) + 128 * keep
    rgba = np.dstack([np.clip(out, 0, 1) * 255, mask]).round().astype(np.uint8)
    path = ROOT / 'public' / f'backdrop-{world}.webp'
    Image.fromarray(rgba, 'RGBA').save(path, 'WEBP', quality=84, method=6, alpha_quality=70, exact=True)
    print(world, path.stat().st_size // 1024, 'KB')
    banner(world, rgba)
    seen = json.loads((src / f'{world}-windows.json').read_text())
    # The shader has room for 24: the biggest ones.
    seen.sort(key=lambda w: -w[2] * w[3])
    return seen[:24]


#: What the level map shows of each world: left edge, top edge, width (4.6 : 1).
BANNERS = {'coast': (700, 300, 1150), 'isles': (640, 330, 1180), 'volcano': (620, 330, 1240), 'fjord': (560, 330, 1180), 'wreck': (560, 330, 1180)}


def banner(world, img):
    x, y, w = BANNERS[world]
    h = round(w / 4.6)
    y = min(y, H - h)
    small = Image.fromarray(img[y:y + h, x:x + w, :3]).resize((736, 160), Image.LANCZOS)
    small.save(ROOT / 'public' / f'world-{world}.webp', 'WEBP', quality=80, method=6)


target = ROOT / 'src/content/windows.json'
windows = json.loads(target.read_text()) if target.exists() else {}
for world in only or SKIES:
    windows[world] = compose(world)
banner('coast', (coast * 255).round().astype(np.uint8))
target.write_text('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in windows.items()) + '\n}\n')
