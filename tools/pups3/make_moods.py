#!/usr/bin/env python3
"""make_moods.py: the painted pups' faces for how they feel, for the episodes, the trailer, the teaser, the music video
and the pal cams (owner, Dec 2026: the faces in the books "also included in all of the videos").

The painted sheets have one face, a big open grin with the tongue out. For each mood this makes a copy of each sheet with
the face changed, the same way as the books (tools/kids/painted/faces.py): the open mouth is filled in with the fur round
it and her painted lower jaw lifted to close it; for some moods the top of each eye is covered by its eyelid (the eye filled in with
the fur round it, as in make_shut.py), with a soft dark lash line along its edge.
    soft    the mouth closed, her own jaw lifted                (calm, asleep)
    sleepy  the mouth closed, the eyes half closed               (sleepy)
    sad     the mouth closed, the lids drooping outward          (sad, worried)
    cross   the mouth closed, the lids coming in toward the nose (grumpy)
assets/js/pups.js shows the sheet for a pup's mood (opts.mood); while she talks, the talking sheets show her mouth and the
mood sheet her eyes.

    python3 tools/pups3/make_moods.py [preview.png]

Writes assets/img/pups-sprites/poses-<mood>.webp, walk12-<mood>.webp and lie-<mood>.webp."""
import json
import math
import os
import re
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = os.path.join(ROOT, 'assets', 'img', 'pups-sprites')
JS = open(os.path.join(ROOT, 'assets', 'js', 'pups.js')).read()
META = json.loads(re.search(r'var META = (\{.*?\}), BASE', JS).group(1))
WALK12 = json.loads(re.search(r'var WALK12 = (\[.*?\]), WN', JS).group(1))
LIE = json.loads(re.search(r'var LIE = (\[.*?\]), LW', JS).group(1))
LW, LH = 176, 96
# the open mouth of each drawing (sprite pixels from the head centre, as JAW in pups.js): the mouth line from the corner
# to the front of the lips, then round the chin; and for the lying drawings (measured on lie.webp)
JAW = {
    0: {'a1': [[-1, 8], [16, 12], [20, 16], [18, 22], [8, 22], [1, 16]], 'a2': [[9, 6], [27, 9], [26, 14], [22, 19], [15, 17], [11, 11]],
        'w': [[-1, 8], [17, 13], [18, 18], [15, 22], [6, 20], [1, 14]], 'lie': [[8, 11], [25, 16.5], [26, 19], [22, 21], [15, 19], [10, 15]]},
    1: {'a1': [[-1, 6], [18, 8], [18, 14], [14, 19], [5, 18], [1, 12]], 'a2': [[11, 2], [29, 4], [27, 10], [22, 16], [16, 14], [13, 8]],
        'w': [[-3, 9], [17, 9], [17, 15], [13, 19], [4, 19], [-1, 14]], 'lie': [[14, 9.5], [28, 15], [28, 18], [24, 19.5], [19, 18], [15, 13]]},
}
# the eyes (x, y, radius), as EYES in pups.js; the walk drawings are the three-quarter view
EYES = {'0:1': [(-2.5, -4, 3.1), (12, -6, 2.6)], '0:2': [(10, -5.5, 3.1)], '1:1': [(-3, -6, 3.3), (12, -7, 2.7)], '1:2': [(11, -7, 3.1)],
        '0:lie': [(12.9, 2.6, 2.8)], '1:lie': [(16.7, 1.3, 3.0)]}
# owner, Dec 2026 ("their mouths should be moving like real pups and make expressions based on the context"): a calm,
# sleepy, sad or cross pup has her mouth closed, the way a real pup's is: the open mouth and tongue filled in from the fur
# round them and her own painted lower jaw lifted to meet the top lip (no line drawn on); happy pups keep the painted open
# mouth and pant (pups.js), a surprised pup's jaw drops (pups.js, from the talking sheets)
MOODS = {'soft': ('closed', None), 'sleepy': ('closed', 'half'), 'sad': ('closed', 'sad'), 'cross': ('closed', 'cross')}
Z = 4
INK = (40, 22, 16)


def cells():
    """every drawing with a face: (sheet, x, y of its head centre in the sheet, dog, jaw kind, eyes key, eyes shut)"""
    out = []
    for p in META['poses']:
        if p['ang'] in (1, 2):
            out.append(('poses', p['c'] * META['fw'] + p['hx'], p['r'] * META['fh'] + p['hy'], p['dog'], 'a%d' % p['ang'], '%d:%d' % (p['dog'], p['ang']), False))
    for f in WALK12:
        out.append(('walk12', f['c'] * 128 + f['hx'], f['r'] * 128 + f['hy'], f['dog'], 'w', '%d:1' % f['dog'], False))
    for f in LIE:
        out.append(('lie', f['c'] * LW + f['hx'], f['r'] * LH + f['hy'], f['dog'], 'lie', '%d:lie' % f['dog'], f['eyes'] == 'shut'))
    return out


def ss(v):
    v = np.clip(v, 0, 1); return v * v * (3 - 2 * v)

def jaw_warp(rgb, a, hx, hy, J, d):
    """move the lower jaw by d sprite pixels (negative: up, closing the mouth); at Z scale"""
    H, W = a.shape
    gx, gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    x, y = gx / Z - hx, gy / Z - hy
    xs, ys = [p[0] for p in J], [p[1] for p in J]
    x0, x1, chin = min(xs) - 4, max(xs) + 3, max(ys)
    y1 = chin + 8
    (ax, ay), (bx, by) = J[0], J[1]
    u = np.clip((x - ax) / ((bx - ax) or 1), 0, 1)
    top = ay + (by - ay) * u
    wy = np.where(y <= top, 0, np.where(y <= chin, ss((y - top) / np.maximum(2, chin - top)), 1 - ss((y - chin) / (y1 - chin))))
    wx = ss((x - x0) / 5) * ss((x1 - x) / 5)
    dy = (d * Z * wy * wx).astype(np.float32)
    pm = np.dstack([rgb.astype(np.float32) * a[..., None] / 255.0, a.astype(np.float32)])
    o = cv2.remap(pm, gx, gy - dy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    o = np.clip(o, 0, 255); al = np.maximum(o[..., 3:4], 1e-3)
    rgb2 = np.where(o[..., 3:4] > 0.5, o[..., :3] * 255.0 / al, 0)
    return np.clip(rgb2, 0, 255).astype(np.uint8), o[..., 3].astype(np.uint8)

def closed(rgb, a, hx, hy, J, d=-2.2, line=0.55):
    H, W = a.shape
    pts = np.array([[(hx + x) * Z, (hy + y) * Z] for x, y in J], np.int32)
    m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [pts], 255)
    xs, ys = pts[:, 0], pts[:, 1]
    box = np.zeros((H, W), np.uint8)
    box[max(0, ys.min()):min(H, ys.max() + 10 * Z), max(0, xs.min() - 2 * Z):min(W, xs.max() + 3 * Z)] = 255
    t = rgb.astype(int)
    pink = ((t[:, :, 2] - t[:, :, 1] > 40) & (t[:, :, 2] > 130) & (a > 40)).astype(np.uint8) * 255
    dark = ((t.sum(axis=2) < 200) & (t[:, :, 2] > t[:, :, 1] + 12)).astype(np.uint8) * 255   # the red-dark inside of the mouth
    hole = (m & (pink | dark)) | (pink & box)
    hole = cv2.dilate(hole, np.ones((Z + 1, Z + 1), np.uint8))
    ring = (cv2.dilate(hole, np.ones((5 * Z + 1, 5 * Z + 1), np.uint8)) > 0) & (hole == 0)
    src = rgb.copy()
    fur = ring & (a > 200)
    if fur.any():
        src[ring & (a <= 200)] = rgb[fur].mean(axis=0).astype(np.uint8)
    rgb2 = cv2.inpaint(src, hole, 3 * Z, cv2.INPAINT_TELEA); a2 = cv2.inpaint(a, hole, 3 * Z, cv2.INPAINT_TELEA)
    k = cv2.GaussianBlur(hole.astype(np.float32) / 255, (0, 0), Z * 0.5)
    rgb = (rgb * (1 - k[:, :, None]) + rgb2 * k[:, :, None]).astype(np.uint8); a = (a * (1 - k) + a2 * k).astype(np.uint8)
    rgb, a = jaw_warp(rgb, a, hx, hy, J, d)
    if line:   # the lips meeting: a soft crease along the drawing's own mouth line, fading at each end
        lay = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(lay)
        (cx, cy), (fx, fy) = J[0], J[1]
        for i in range(24):
            u0, u1 = i / 24, (i + 1) / 24
            p = lambda u: ((hx + cx + (fx - cx) * u) * Z, (hy + cy + (fy - cy) * u + 0.7 * math.sin(math.pi * u)) * Z)
            dr.line([p(u0), p(u1)], fill=int(255 * line * math.sin(math.pi * (u0 + u1) / 2) ** 0.6), width=int(0.9 * Z))
        lay = lay.filter(ImageFilter.GaussianBlur(Z * 0.35))
        L = np.array(lay).astype(np.float32)[..., None] / 255 * (a[..., None] / 255.0)
        rgb = (rgb * (1 - L) + np.array(INK[::-1]) * L).astype(np.uint8)
    return rgb, a


def close_mouth(rgb, a, hx, hy, J, shape):
    """rgb (BGR) and alpha at Z times the sheet: the open mouth filled from the fur round it, the new mouth painted on"""
    H, W = a.shape
    pts = np.array([[(hx + x) * Z, (hy + y) * Z] for x, y in J], np.int32)
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [pts], 255)
    m = cv2.dilate(m, np.ones((Z + 1, Z + 1), np.uint8))
    # the tongue where it hangs below the chin: its pink, under the mouth
    xs, ys = pts[:, 0], pts[:, 1]
    box = np.zeros((H, W), np.uint8)
    box[max(0, ys.min()):min(H, ys.max() + 10 * Z), max(0, xs.min() - 2 * Z):min(W, xs.max() + 3 * Z)] = 255
    t = rgb.astype(int)
    pink = ((t[:, :, 2] - t[:, :, 1] > 40) & (t[:, :, 2] > 130) & (a > 40)).astype(np.uint8) * 255
    m = m | cv2.dilate(pink & box, np.ones((2 * Z + 1, 2 * Z + 1), np.uint8))
    # what the fill grows from: the fur round the hole (where it is clear of her, the fur's own color, so no dark rim)
    ring = (cv2.dilate(m, np.ones((6 * Z + 1, 6 * Z + 1), np.uint8)) > 0) & (m == 0)
    fur = ring & (a > 200)
    src = rgb.copy()
    if fur.any():
        src[ring & (a <= 200)] = rgb[fur].mean(axis=0).astype(np.uint8)
    rgb2 = cv2.inpaint(src, m, 3 * Z, cv2.INPAINT_TELEA)
    a2 = cv2.inpaint(a, m, 3 * Z, cv2.INPAINT_TELEA)
    k = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), Z * 0.6)
    rgb = (rgb * (1 - k[:, :, None]) + rgb2 * k[:, :, None]).astype(np.uint8)
    a = (a * (1 - k) + a2 * k).astype(np.uint8)
    # the new mouth
    im = Image.fromarray(np.dstack([rgb[:, :, ::-1], a]), 'RGBA')
    lay = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(lay)
    (cx, cy), (fx, fy) = J[0], J[1]
    if shape == 'o':
        ox, oy = cx + (fx - cx) * 0.72, cy + (fy - cy) * 0.72 + 1.6
        d.ellipse(((hx + ox - 2.0) * Z, (hy + oy - 2.4) * Z, (hx + ox + 2.0) * Z, (hy + oy + 2.4) * Z), fill=255)
    else:
        ts = np.linspace(0, 1, 30)
        if shape == 'sad':
            line = [(cx + (fx - cx) * u, cy + (fy - cy) * u + 0.4 * math.sin(math.pi * u) + 1.8 * (1 - u) ** 4) for u in ts]
        else:
            line = [(cx + (fx - cx) * u, cy + (fy - cy) * u + 1.3 * math.sin(math.pi * u) - 0.6 * (1 - u) ** 6) for u in ts]
        w = 1.25 * Z
        d.line([((hx + x) * Z, (hy + y) * Z) for x, y in line], fill=255, width=int(w), joint='curve')
        for x, y in (line[0], line[-1]):
            d.ellipse(((hx + x) * Z - w / 2, (hy + y) * Z - w / 2, (hx + x) * Z + w / 2, (hy + y) * Z + w / 2), fill=255)
    ink = Image.new('RGBA', (W, H), INK + (255,))
    ink.putalpha(lay.point(lambda v: int(v * 0.95)))
    out = np.array(Image.alpha_composite(im, ink))
    if shape == 'o':   # the inside of the round mouth, a warm dark red
        inner = Image.new('L', (W, H), 0)
        ImageDraw.Draw(inner).ellipse(((hx + ox - 1.2) * Z, (hy + oy - 1.6) * Z, (hx + ox + 1.2) * Z, (hy + oy + 1.6) * Z), fill=255)
        red = Image.new('RGBA', (W, H), (120, 40, 44, 255))
        red.putalpha(inner)
        out = np.array(Image.alpha_composite(Image.fromarray(out), red))
    out[:, :, 3] = a   # the line never paints outside her
    return np.ascontiguousarray(out[:, :, :3][:, :, ::-1]), out[:, :, 3]


def lids(rgb, a, shut, hx, hy, eyes, how):
    """the top of each eye covered by its lid (from the shut copy), with a lash line along the lid's edge"""
    H, W = a.shape
    mid = sum(e[0] for e in eyes) / len(eyes)
    lines = []
    for (ex, ey, r) in eyes:
        outer = (1 if ex > mid else -1) if len(eyes) > 1 else -1
        frac, tilt = {'sad': (0.46, 0.3), 'cross': (0.42, -0.38)}.get(how, (0.52, 0.0))
        cx, cy, R = (hx + ex) * Z, (hy + ey) * Z, (r + 0.6) * Z
        yy, xx = np.mgrid[0:H, 0:W]
        cut = cy - R + 2 * R * frac + tilt * outer * (xx - cx)
        inside = ((xx - cx) ** 2 + (yy - cy) ** 2) <= (R + Z) ** 2
        k = (np.clip((cut - yy) / Z + 0.5, 0, 1) * inside).astype(np.float32)
        rgb = (rgb * (1 - k[:, :, None]) + shut * k[:, :, None]).astype(np.uint8)
        x0, x1 = cx - R * 0.95, cx + R * 0.95
        f = lambda x: cy - R + 2 * R * frac + tilt * outer * (x - cx)
        lines.append([(x, f(x) + 0.15 * R * math.sin(math.pi * (x - x0) / (x1 - x0))) for x in np.linspace(x0, x1, 12)])
    im = Image.fromarray(np.dstack([rgb[:, :, ::-1], a]), 'RGBA')
    lay = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(lay)
    for ln in lines:
        d.line(ln, fill=235, width=int(0.9 * Z), joint='curve')
    ink = Image.new('RGBA', (W, H), (18, 12, 10, 255))
    ink.putalpha(lay)
    out = np.array(Image.alpha_composite(im, ink))
    return np.ascontiguousarray(out[:, :, :3][:, :, ::-1])


def shut_copy(rgb, a, cl):
    """the sheet with every open eye filled in with the fur round it (as make_shut.py)"""
    m = np.zeros(a.shape, np.uint8)
    for (sheet, hx, hy, dog, jk, ek, shut) in cl:
        if not shut:
            for (ex, ey, r) in EYES[ek]:
                cv2.circle(m, (int((hx + ex) * Z), int((hy + ey) * Z)), int((r + 0.7) * Z), 255, -1)
    return cv2.inpaint(rgb, m, 2 * Z, cv2.INPAINT_TELEA)


def make(sheet, mood):
    src = Image.open(os.path.join(D, sheet + '.webp')).convert('RGBA')
    big = src.resize((src.width * Z, src.height * Z), Image.LANCZOS)
    arr = np.array(big)
    rgb, a = np.ascontiguousarray(arr[:, :, :3][:, :, ::-1]), arr[:, :, 3].copy()
    cl = [c for c in cells() if c[0] == sheet]
    shape, lid = MOODS[mood]
    sh = shut_copy(rgb, a, cl) if lid else None
    for (_, hx, hy, dog, jk, ek, shut) in cl:
        if lid and not shut:
            rgb = lids(rgb, a, sh, hx, hy, EYES[ek], lid)
        if shape == 'closed':
            rgb, a = closed(rgb, a, hx, hy, JAW[dog][jk])
        elif shape:
            rgb, a = close_mouth(rgb, a, hx, hy, JAW[dog][jk], shape)
    out = Image.fromarray(np.dstack([rgb[:, :, ::-1], a]), 'RGBA').resize(src.size, Image.LANCZOS)
    out.save(os.path.join(D, '%s-%s.webp' % (sheet, mood)), lossless=False, quality=92)
    return out


if __name__ == '__main__':
    made = {}
    for mood in MOODS:
        for sheet in ('poses', 'walk12', 'lie'):
            made[(sheet, mood)] = make(sheet, mood)
    print('wrote', len(made), 'sheets')
    if len(sys.argv) > 1:   # a preview: each face, large
        tiles = []
        for (sheet, hx, hy, dog, jk, ek, shut) in [c for c in cells() if c[0] == 'poses' or c[0] == 'lie' or c[1] in (WALK12[0]['hx'], WALK12[12]['hx'] + 128 * 12 * 0)][:12]:
            row = []
            for mood in [None] + list(MOODS):
                im = Image.open(os.path.join(D, sheet + '.webp')).convert('RGBA') if mood is None else made[(sheet, mood)]
                c = im.crop((int(hx - 26), int(hy - 22), int(hx + 30), int(hy + 30))).resize((168, 156), Image.LANCZOS)
                bg = Image.new('RGB', c.size, (226, 238, 214))
                bg.paste(c, (0, 0), c)
                row.append(bg)
            tiles.append(row)
        sheetim = Image.new('RGB', (168 * 6, 156 * len(tiles)), 'white')
        for i, row in enumerate(tiles):
            for j, t in enumerate(row):
                sheetim.paste(t, (j * 168, i * 156))
        sheetim.save(sys.argv[1])
