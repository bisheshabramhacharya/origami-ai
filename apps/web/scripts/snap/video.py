"""Screen recording, the Python half (see video.sh). Two passes:

    python3 video.py chrome <work>
        Lays out every screen state from video.tsx with WeasyPrint at phone size (390 x 844, at 2x),
        through snap.py's own CSS handling. A screen with a stage is laid out three ways: the stage
        slot black (B), white (W) and clear with the chip and goal hidden (L). From B and W comes,
        per pixel, how much of the stage shows through (W - B), so the chip and the goal picture sit
        on the live paper as they do on the canvas: frame = B + (W - B) / 255 * (paper over L).
        The ruler is laid out empty and full, the knob lifted once; tap targets are found by painting
        them magenta. Writes chrome/*.png and geometry.json.

    python3 video.py encode <work> <out.mp4> <poster.png>
        Rasterises the stage frames (cairosvg), composites each video frame and pipes it to ffmpeg
        (H.264, yuv420p, +faststart).
"""
import io
import json
import os
import subprocess
import sys
import time
from multiprocessing import Pool

import cairosvg
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True  # snap.py's cached bytecode is checked in; leave it be
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import snap  # noqa: E402  (the picture checks' CSS handling and WeasyPrint render)

W_CSS, H_CSS = 390, 844
SCALE = snap.SCALE
MAGENTA = '#FF00FF'
WORKERS = int(os.environ.get('VIDEO_WORKERS', os.cpu_count() or 4))

VARIANT_CSS = {
    'P': '',
    'B': '.vslot { background: #000 !important; } .ruler .knob { visibility: hidden; }',
    'W': '.vslot { background: #fff !important; } .ruler .knob { visibility: hidden; }',
    'L': '.vslot { background: transparent !important; } .fold-chip, .goal, .ruler .knob { visibility: hidden; }',
    'K': '.vslot { background: #000 !important; }',
}


def mark_css(sel):
    return f'{sel} {{ background: {MAGENTA} !important; background-image: none !important; }}' if sel else ''


# ---------------------------------------------------------------- pass 1

_css = None


def _init_chrome(web):
    global _css
    _css = snap.css_for(snap.read_css(web), W_CSS, H_CSS)


def _render(task):
    work, key, variant, html, extra, full = task
    dst = os.path.join(work, 'chrome', f'{key}-{variant}.png')
    # A long screen is laid out whole (WeasyPrint would push a section to a second page) and cut to the phone's height.
    img = snap.render(os.path.join(work, html), _css + '\n' + extra, W_CSS, H_CSS, full).crop((0, 0, W_CSS * SCALE, H_CSS * SCALE))
    img.save(dst, compress_level=1)
    return key, variant


def bbox(mask):
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return None
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


def load(work, key, variant):
    return np.asarray(Image.open(os.path.join(work, 'chrome', f'{key}-{variant}.png')).convert('RGB')).astype(np.int16)


def chrome(work):
    man = json.load(open(os.path.join(work, 'manifest.json')))
    os.makedirs(os.path.join(work, 'chrome'), exist_ok=True)
    snap.svg_to_png(work, man['assets'])
    grounds = {p['ground'] for p in man['pages'] if p['kind'] == 'stage'}
    tasks = []
    for p in man['pages']:
        k, h = p['key'], p['html']
        if p['kind'] == 'plain':
            tasks.append((work, k, 'P', h, '', bool(p.get('full'))))
            if p.get('mark'):
                tasks.append((work, k, 'M', h, mark_css(p['mark']), bool(p.get('full'))))
        elif p['kind'] == 'stage':
            tasks.append((work, k, 'B', h, VARIANT_CSS['B'], False))
            tasks.append((work, k, 'W', h, VARIANT_CSS['W'], False))
            if k in grounds:
                tasks.append((work, k, 'L', h, VARIANT_CSS['L'] + mark_css(p.get('mark')), False))
            if p.get('full'):
                tasks.append((work, k, 'F', p['full'], VARIANT_CSS['B'], False))
        elif p['kind'] == 'knob':
            tasks.append((work, k, 'B', h, VARIANT_CSS['B'], False))
            tasks.append((work, k, 'K', h, VARIANT_CSS['K'], False))
    t0 = time.time()
    with Pool(WORKERS, initializer=_init_chrome, initargs=(man['web'],)) as pool:
        for i, _ in enumerate(pool.imap_unordered(_render, tasks), 1):
            if i % 25 == 0 or i == len(tasks):
                print(f'  laid out {i}/{len(tasks)} screens ({time.time() - t0:.0f} s)', flush=True)

    geo = {'scale': SCALE, 'rects': {}, 'marks': {}, 'rulers': {}, 'knob': None}
    for p in man['pages']:
        k = p['key']
        if p['kind'] == 'plain' and p.get('mark'):
            m = load(work, k, 'M')
            geo['marks'][k] = bbox((m[..., 0] > 245) & (m[..., 1] < 12) & (m[..., 2] > 245))
        elif p['kind'] == 'stage':
            b, w = load(work, k, 'B'), load(work, k, 'W')
            r = bbox(np.abs(w - b).max(axis=2) > 6)
            if not r:
                raise SystemExit(f'no stage found on {k}')
            geo['rects'][k] = [r[0], r[1], r[2] - r[0], r[3] - r[1]]
            if k in grounds and p.get('mark'):
                m = load(work, k, 'L')
                geo['marks'][k] = bbox((m[..., 0] > 245) & (m[..., 1] < 12) & (m[..., 2] > 245))
            if p.get('full'):
                f = load(work, k, 'F')
                geo['rulers'][k] = bbox(np.abs(f - b).max(axis=2) > 6)
        elif p['kind'] == 'knob':
            b, kk = load(work, k, 'B'), load(work, k, 'K')
            r = bbox(np.abs(kk - b).max(axis=2) > 6)
            pad = 3
            x0, y0, x1, y1 = r[0] - pad, r[1] - pad, r[2] + pad, r[3] + pad
            Image.fromarray(kk[y0:y1, x0:x1].astype(np.uint8)).save(os.path.join(work, 'chrome', 'knob-sprite.png'))
            # The knob is round; its shadow (a hairline in these pictures) hangs 1 px below it.
            radius = (r[2] - r[0]) / 2
            geo['knob'] = {'cx': (r[0] + r[2]) / 2 - x0, 'cy': r[1] + radius - y0, 'r': radius}
    json.dump(geo, open(os.path.join(work, 'geometry.json'), 'w'), indent=1)
    print(f"{len(tasks)} layouts, {len(geo['rects'])} stages, {len(geo['marks'])} tap targets")


# ---------------------------------------------------------------- pass 2

class Ctx:
    pass


C = Ctx()


def _init_encode(work):
    C.work = work
    C.man = {p['key']: p for p in json.load(open(os.path.join(work, 'manifest.json')))['pages']}
    C.geo = json.load(open(os.path.join(work, 'geometry.json')))
    C.cache = {}
    C.order = []
    C.svg = (None, None)
    k = C.geo['knob']
    sprite = np.asarray(Image.open(os.path.join(work, 'chrome', 'knob-sprite.png')).convert('RGB')).astype(np.float32)
    yy, xx = np.mgrid[0:sprite.shape[0], 0:sprite.shape[1]]
    d = np.sqrt((xx + 0.5 - k['cx']) ** 2 + (yy + 0.5 - k['cy']) ** 2)
    C.knob = (sprite, np.clip(k['r'] + 2.5 - d, 0, 1)[..., None], k)


def img(key, variant):
    ck = (key, variant)
    if ck not in C.cache:
        C.cache[ck] = np.asarray(Image.open(os.path.join(C.work, 'chrome', f'{key}-{variant}.png')).convert('RGB')).astype(np.float32)
        C.order.append(ck)
        if len(C.order) > 16:
            C.cache.pop(C.order.pop(0), None)
    return C.cache[ck]


def paper(n, w, h):
    if C.svg[0] != (n, w, h):
        png = cairosvg.svg2png(url=os.path.join(C.work, 'frames', f'{n:05d}.svg'), output_width=w, output_height=h)
        a = np.asarray(Image.open(io.BytesIO(png)).convert('RGBA')).astype(np.float32) / 255
        C.svg = ((n, w, h), a)
    return C.svg[1]


def shot_image(s):
    key = s['c']
    page = C.man[key]
    if page['kind'] == 'plain':
        out = img(key, 'P').copy()
    else:
        b, w = img(key, 'B'), img(key, 'W')
        ground = img(page['ground'], 'L')
        x, y, rw, rh = C.geo['rects'][key]
        under = ground[y:y + rh, x:x + rw]
        if s.get('s') is not None:
            pa = paper(s['s'], rw, rh)
            under = pa[..., :3] * 255 * pa[..., 3:] + under * (1 - pa[..., 3:])
        out = b.copy()
        bb = b[y:y + rh, x:x + rw]
        out[y:y + rh, x:x + rw] = bb + (w[y:y + rh, x:x + rw] - bb) / 255 * under
        p = s.get('p')
        if p is not None and page.get('ruler'):
            x0, y0, x1, y1 = C.geo['rulers'][page['ruler']]
            xp = x0 + p * (x1 - x0)
            if page.get('full'):
                cut = int(round(xp))
                full = img(key, 'F')
                out[y0 - 2:y1 + 2, x0:cut] = full[y0 - 2:y1 + 2, x0:cut]
            sprite, alpha, k = C.knob
            kx = int(round(xp - k['cx']))
            ky = int(round((y0 + y1) / 2 - k['cy']))
            sh, sw = sprite.shape[:2]
            region = out[ky:ky + sh, kx:kx + sw]
            out[ky:ky + sh, kx:kx + sw] = sprite * alpha + region * (1 - alpha)
    tap = s.get('tap')
    if tap:
        m = C.geo['marks'][tap['on']]
        cx, cy = (m[0] + m[2]) / 2, (m[1] + m[3]) / 2
        k = tap['k']
        r = (15 + 9 * k) * SCALE
        a = 0.26 * (1 - 0.55 * k)
        x0, y0 = int(max(0, cx - r - 2)), int(max(0, cy - r - 2))
        x1, y1 = int(min(out.shape[1], cx + r + 2)), int(min(out.shape[0], cy + r + 2))
        yy, xx = np.mgrid[y0:y1, x0:x1]
        cov = np.clip(r - np.sqrt((xx + 0.5 - cx) ** 2 + (yy + 0.5 - cy) ** 2) + 0.5, 0, 1)[..., None] * a
        out[y0:y1, x0:x1] = np.array([30, 29, 26], np.float32) * cov + out[y0:y1, x0:x1] * (1 - cov)
    return out


def _frame(i):
    f = C.frames[i]
    a = shot_image(f['a'])
    if 'b' in f:
        a = a * (1 - f['t']) + shot_image(f['b']) * f['t']
    return np.clip(a + 0.5, 0, 255).astype(np.uint8).tobytes()


def _init_frames(work, frames):
    _init_encode(work)
    C.frames = frames


def encode(work, out, poster):
    tl = json.load(open(os.path.join(work, 'timeline.json')))
    frames, fps = tl['frames'], tl['fps']
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    w, h = W_CSS * SCALE, H_CSS * SCALE
    ff = subprocess.Popen(
        ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(fps), '-i', '-',
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
        stdin=subprocess.PIPE)
    # The poster: the finished crane, two seconds into its Done screen.
    first_done = next((i for i, f in enumerate(frames) if f['a']['c'] == 'done-crane' and 'b' not in f), len(frames) // 2)
    poster_at = min(len(frames) - 1, first_done + 2 * fps)
    t0 = time.time()
    with Pool(WORKERS, initializer=_init_frames, initargs=(work, frames)) as pool:
        for i, buf in enumerate(pool.imap(_frame, range(len(frames)), chunksize=6)):
            ff.stdin.write(buf)
            if i == poster_at:
                Image.frombytes('RGB', (w, h), buf).save(poster, optimize=True)
            if (i + 1) % 300 == 0:
                print(f'  {i + 1}/{len(frames)} frames ({time.time() - t0:.0f} s)', flush=True)
    ff.stdin.close()
    if ff.wait():
        raise SystemExit('ffmpeg failed')
    print(f'{len(frames)} frames -> {out}')


if __name__ == '__main__':
    if sys.argv[1] == 'chrome':
        chrome(os.path.abspath(sys.argv[2]))
    elif sys.argv[1] == 'encode':
        encode(os.path.abspath(sys.argv[2]), sys.argv[3], sys.argv[4])
    else:
        raise SystemExit('usage: video.py chrome <work> | encode <work> <out.mp4> <poster.png>')
