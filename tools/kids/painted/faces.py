#!/usr/bin/env python3
"""faces.py: Sugarfoot's face to match how she feels (owner, Dec 2026: "refill Sugarfoot based upon her emotions").

The painted pups (render.js) have one face: a big open grin with the tongue out. The books also need her quiet, kind,
tired and sad, so this paints new faces onto the renders:
  soft    the mouth closed in a gentle smile (calm, kind, listening, resting)
  sleepy  half-closed eyes and the soft smile (waking up slow, a slow walk home)
  sad     half-closed eyes drooping at the outer corners and a mouth that turns down (low, worried, running on empty)
With the shut-eye render (asleep, or resting with her eyes closed) the soft mouth goes on too, so she never sleeps with
her tongue out. The open mouth is filled with the muzzle's own fur (inpainted from round it) and the new mouth line is
painted soft, like the painting. The half-closed eyelids are the shut-eye render's own fur, laid over the top of each eye.

    face_png(name, face) -> path of the new picture (made once, next to the renders in png/)
"""
import json
import os

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

D = os.path.dirname(os.path.abspath(__file__))
IDX = json.load(open(os.path.join(D, 'index.json')))

# Sugarfoot, per pose, in the render's pixels. poly: a loose area round the open mouth (its fur stays, the mouth goes);
# mouth: the new mouth line, as one or two strokes, each (corner, front) with the dip of a smile; cut: the tongue hangs
# outside her outline (lying down), so it is cleared to the background instead of filled; eyes: a box round each eye
# and which side is the outer corner (-1 left, 1 right). The running render has no shut-eye picture, so no eyelids.
SUGAR = {
    'sit': dict(poly=[(846, 432), (1038, 428), (1040, 560), (1010, 606), (940, 600), (880, 566), (846, 500)],
                mouth=[((836, 446), (1012, 452))], w=13,
                eyes=[((720, 190, 845, 310), -1), ((945, 170, 1025, 232), 1)]),
    'run': dict(poly=[(1090, 424), (1266, 420), (1270, 500), (1225, 535), (1150, 532), (1084, 486), (1080, 450)], all=True,
                mouth=[((1070, 409), (1248, 434))], w=13, tuck=0, eyes=[]),
    'front': dict(poly=[(416, 452), (502, 446), (592, 452), (600, 520), (562, 590), (442, 590), (404, 520)], all=True,
                  mouth=[((420, 477), (503, 457)), ((586, 477), (503, 457))], w=10, dip=8,
                  eyes=[((315, 180, 415, 305), -1), ((545, 180, 660, 295), 1)]),
    'lie': dict(poly=[(1592, 432), (1630, 432), (1745, 540), (1748, 552), (1702, 556), (1694, 606), (1668, 600),
                      (1640, 540), (1592, 470)], all=True,
                cut=[(1716, 553), (1762, 546), (1786, 592), (1780, 660), (1690, 664), (1676, 632), (1690, 606), (1706, 584)],
                mouth=[((1598, 440), (1758, 548))], w=12, dip=6,
                eyes=[((1570, 255, 1690, 370), 1)]),
}
INK = (58, 33, 24)


def _load(name):
    return np.array(Image.open(os.path.join(D, 'png', name + '.png')).convert('RGBA'))


def _shut_on_open(name):
    """the shut-eye render moved onto this render's pixels (the two are trimmed differently; the paws line up)"""
    sname = name.rsplit('-', 1)[0] + '-shut'
    B = _load(sname)
    A = _load(name)
    dx = IDX[name]['paw'][0] - IDX[sname]['paw'][0]
    dy = IDX[name]['paw'][1] - IDX[sname]['paw'][1]
    return cv2.warpAffine(B, np.float32([[1, 0, dx], [0, 1, dy]]), (A.shape[1], A.shape[0]), flags=cv2.INTER_LINEAR,
                          borderValue=(0, 0, 0, 0))


def _lids(a, b, eyes, sad):
    """the top of each eye from the shut-eye render: half closed; sad, they droop toward the outer corners"""
    H, W = a.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    k = np.zeros((H, W), np.float32)
    for (x0, y0, x1, y1), outer in eyes:
        frac, tilt = (0.42, 0.28) if sad else (0.5, 0.0)
        cut = y0 + (y1 - y0) * frac + tilt * outer * (xx - (x0 + x1) / 2)
        inside = (xx >= x0) & (xx < x1) & (yy >= y0 - 12) & (yy < y1)
        k = np.maximum(k, np.clip((cut - yy) / 6.0 + 0.5, 0, 1) * inside)
    k = cv2.GaussianBlur(k, (0, 0), 1.5)[:, :, None]
    out = a.astype(np.float32) * (1 - k) + b.astype(np.float32) * k
    return np.clip(out, 0, 255).astype(np.uint8)


def _close_mouth(a, f, sad):
    rgb = np.ascontiguousarray(a[:, :, :3][:, :, ::-1])
    m = np.zeros(a.shape[:2], np.uint8)
    cv2.fillPoly(m, [np.array(f['poly'], np.int32)], 255)
    res = a.copy()
    cream = np.array([184, 223, 254])[None, None, :]   # the muzzle's cream, as BGR
    if f.get('all'):
        hole = m.copy()
    else:
        hole = ((m > 0) & (np.abs(rgb.astype(int) - cream).sum(axis=2) > 70)).astype(np.uint8) * 255
        hole = cv2.dilate(hole, np.ones((7, 7), np.uint8)) & m
    # what the fill grows from: the fur round the mouth, with dark bits there (the nose's shadow, a lip line) made fur
    ring = (cv2.dilate(hole, np.ones((25, 25), np.uint8)) > 0) & (hole == 0)
    lum = rgb.astype(int).sum(axis=2) / 3
    light = ring & (lum > 165) & (res[:, :, 3] > 200)
    src = rgb.copy()
    if light.any():
        src[ring & ~light] = rgb[light].mean(axis=0).astype(np.uint8)
    filled = cv2.inpaint(src, hole, 9, cv2.INPAINT_TELEA)
    soft = cv2.GaussianBlur(filled, (0, 0), 5)
    k = cv2.GaussianBlur(cv2.dilate(hole, np.ones((9, 9), np.uint8)).astype(np.float32) / 255, (0, 0), 6)[:, :, None]
    out = rgb * (1 - k) + soft * k
    res[:, :, :3] = np.clip(out, 0, 255).astype(np.uint8)[:, :, ::-1]
    # the new mouth, drawn four times large and softened like the painting
    Z = 4
    im = Image.fromarray(res)
    W, H = im.size
    lay = Image.new('L', (W * Z, H * Z), 0)
    dr = ImageDraw.Draw(lay)
    for (cx, cy), (fx, fy) in f['mouth']:
        ts = np.linspace(0, 1, 40)
        if sad:     # flatter, the corner turned down
            pts = [(cx + (fx - cx) * t, cy + (fy - cy) * t + 3 * np.sin(np.pi * t) + 12 * (1 - t) ** 4) for t in ts]
        else:       # a gentle closed smile: a little dip, the corner tucked up
            pts = [(cx + (fx - cx) * t, cy + (fy - cy) * t + f.get('dip', 14) * np.sin(np.pi * t) - f.get('tuck', 8) * (1 - t) ** 6) for t in ts]
        dr.line([(x * Z, y * Z) for x, y in pts], fill=255, width=f['w'] * Z, joint='curve')
        for x, y in (pts[0], pts[-1]):
            r = f['w'] * Z / 2
            dr.ellipse((x * Z - r, y * Z - r, x * Z + r, y * Z + r), fill=255)
    lay = lay.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(2.4))
    ink = Image.new('RGBA', (W, H), INK + (255,))
    ink.putalpha(lay.point(lambda v: int(v * 0.92)))
    alpha = res[:, :, 3].copy()
    out = np.array(Image.alpha_composite(im.convert('RGBA'), ink))
    out[:, :, 3] = alpha   # the line never paints outside her
    if f.get('cut'):   # the tongue hanging past her jaw: cleared to the background
        c = np.zeros(a.shape[:2], np.uint8)
        cv2.fillPoly(c, [np.array(f['cut'], np.int32)], 255)
        k = cv2.GaussianBlur(c.astype(np.float32) / 255, (0, 0), 3)
        out[:, :, 3] = (out[:, :, 3] * (1 - k)).astype(np.uint8)
    return out


def face_png(name, face):
    """name: a render (who-pose-wear-eyes); face: soft, sleepy or sad. Returns (new name, its path)"""
    who, pose, wear, eyes = name.split('-')
    if who != 'sugarfoot' or pose not in SUGAR or not face:
        return name, os.path.join(D, 'png', name + '.png')
    new = '%s-%s' % (name, face)
    path = os.path.join(D, 'png', new + '.png')
    src = os.path.join(D, 'png', name + '.png')
    if os.path.exists(path) and os.path.getmtime(path) >= max(os.path.getmtime(src), os.path.getmtime(__file__)):
        return new, path
    f = SUGAR[pose]
    a = _load(name)
    if face in ('sleepy', 'sad') and eyes == 'open' and f['eyes']:
        a = _lids(a, _shut_on_open(name), f['eyes'], face == 'sad')
    a = _close_mouth(a, f, face == 'sad')
    Image.fromarray(a, 'RGBA').save(path, optimize=True)
    return new, path


if __name__ == '__main__':   # a sheet of every face, for a look
    import sys
    out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/faces.png'
    tiles = []
    for pose in SUGAR:
        for eyes, face in (('open', None), ('open', 'soft'), ('open', 'sleepy'), ('open', 'sad'), ('shut', 'soft')):
            n = 'sugarfoot-%s-bow-%s' % (pose, eyes)
            n2, p = face_png(n, face)
            im = Image.open(p).convert('RGBA')
            hx, hy = IDX[n]['head']
            r = 330
            c = im.crop((int(hx - r), int(hy - r * 0.8), int(hx + r), int(hy + r * 1.2)))
            bg = Image.new('RGB', c.size, 'white')
            bg.paste(c, (0, 0), c)
            tiles.append(bg.resize((260, 260)))
    sheet = Image.new('RGB', (260 * 5, 260 * len(SUGAR)), 'white')
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % 5) * 260, (i // 5) * 260))
    sheet.save(out)
    print('wrote', out)
