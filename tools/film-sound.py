"""Puts the game's own sound under the films from tools/film.ts, and joins them into one.

python3 tools/film-sound.py /tmp/film <out dir>

Each level-NN.json says what happened when; the same files as in the game (public/audio) are mixed at the same volumes,
and the synthesised ones (jump, sail drum) are built the way src/audio.ts builds them.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

RATE = 44100
AUDIO = Path(__file__).resolve().parents[1] / 'public/audio'


def load(name):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(AUDIO / f'{name}.mp3'), '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


def tone(f0, f1, dur, kind, vol):
    t = np.arange(int(dur * RATE)) / RATE
    freq = f0 * (f1 / f0) ** (t / dur)
    phase = np.cumsum(freq) / RATE
    wave = {'square': np.sign(np.sin(2 * np.pi * phase)), 'triangle': 2 * np.abs(2 * (phase % 1) - 1) - 1, 'sine': np.sin(2 * np.pi * phase)}[kind]
    return wave * vol * (0.001 / vol) ** (t / dur)


def faster(x, rate):
    return np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x)


NAMES = ['music', 'thud', 'clack0', 'clack1', 'peck', 'flap', 'shell', 'stomp', 'splash', 'hurt0', 'laugh']
S = {n: load(n) for n in NAMES}
rng = np.random.default_rng(3)


def sounds(kind):
    """[delay, samples] for an event, as in src/audio.ts."""
    vary = rng.uniform(0.94, 1.06)
    return {
        'jump': lambda: [(0, tone(300, 620, 0.14, 'square', 0.08))],
        'flap': lambda: [(0, faster(S['flap'], vary * 1.1) * 0.55)],
        'land': lambda: [(0, faster(S['thud'], 1.3) * 0.45)],
        'shell': lambda: [(0, faster(S['shell'], vary) * 0.5)],
        'peck': lambda: [(0, faster(S['peck'], vary) * 0.6)],
        'stomp': lambda: [(0, faster(S['stomp'], vary) * 0.9)],
        'bonk': lambda: [(0, faster(S['stomp'], vary) * 0.9)],
        'crate': lambda: [(0, faster(S['clack0'], 0.7)), (0.05, faster(S['clack1'], 0.9) * 0.8)],
        'drum': lambda: [(0, tone(150, 420, 0.22, 'triangle', 0.3)), (0.05, tone(260, 520, 0.18, 'sine', 0.16))],
        'vent': lambda: [(0, steam())],
        'crack': lambda: [(0, faster(S['clack1'], 1.35) * 0.55)],
        'rot': lambda: [(0, faster(S['clack0'], 0.8) * 0.7)],
        'goal': lambda: [(0, S['laugh'] * 0.9)],
    }.get(kind, lambda: [])()


def steam(dur=0.7, vol=0.22):
    """The geyser: noise through a band that slides up, as in src/audio.ts."""
    n = int(dur * RATE)
    t = np.arange(n) / RATE
    noise = np.random.default_rng(3).uniform(-1, 1, n)
    f = 500 * (2600 / 500) ** np.minimum(1, t / (dur * 0.5))
    low = band = 0.0
    out = np.zeros(n)
    for i in range(n):
        k = 2 * np.sin(np.pi * f[i] / RATE)
        low += k * band
        band += k * (noise[i] - low - band / 0.8)
        out[i] = band
    return out / max(1e-6, np.abs(out).max()) * vol * np.minimum(1, t / 0.06) * np.exp(-4.5 * t / dur)


def mix(info, music_from):
    n = int(info['seconds'] * RATE)
    out = np.zeros(n + RATE * 4)
    for e in info['events']:
        for delay, x in sounds(e['type']):
            i = int((e['t'] + delay) * RATE)
            out[i:i + len(x)] += x[:len(out) - i]
    i = int(info.get('music', music_from) * RATE) % (len(S['music']) - n)
    out[:n] += S['music'][i:i + n] * 0.3
    out = out[:n] * 0.8
    fade = int(info.get('fade', 0.35) * RATE)
    out[-fade:] *= np.linspace(1, 0, fade)
    out[:800] *= np.linspace(0, 1, 800)
    return np.tanh(out * 1.1)


def main(src, dst):
    src, dst = Path(src), Path(dst)
    dst.mkdir(parents=True, exist_ok=True)
    at = 0.0
    done = []
    for path in sorted(src.glob('level-*.json')):
        info = json.loads(path.read_text())
        pcm = mix(info, at).astype(np.float32).tobytes()
        at += info['seconds']
        out = dst / f"ruffo-uroven-{info['level']:02d}.mp4"
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(path.with_suffix('.mp4')), '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-shortest', str(out)], input=pcm, check=True)
        done.append(out)
    listing = src / 'join.txt'
    listing.write_text(''.join(f"file '{p}'\n" for p in done))
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(listing), '-c', 'copy', '-movflags', '+faststart',
                    str(dst / f'ruffo-{len(done)}-urovni.mp4')], check=True)
    print(len(done), 'films,', round(at, 1), 's together')


main(*sys.argv[1:3])
