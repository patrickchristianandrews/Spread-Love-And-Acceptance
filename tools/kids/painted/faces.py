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
# Tidbit, the same way. Her muzzle is tan, not cream, so the fur the fill grows from is told by its color (fur);
# o: the round mouth (surprised, blowing out a candle) as (centre, half width, half height)
TIDBIT = {
    'sit': dict(poly=[(770, 405), (870, 410), (1000, 400), (1012, 470), (990, 545), (900, 550), (840, 505), (770, 440)], all=True,
                mouth=[((745, 395), (990, 432))], w=13,
                eyes=[((640, 200, 755, 300), -1), ((862, 170, 955, 240), 1)], o=(925, 462, 22, 28)),
    'run': dict(poly=[(1100, 385), (1200, 395), (1300, 395), (1305, 470), (1290, 505), (1200, 520), (1130, 470), (1100, 420)], all=True,
                mouth=[((1075, 372), (1290, 405))], w=13,
                eyes=[((905, 165, 1015, 265), -1), ((1160, 140, 1245, 205), 1)], o=(1262, 440, 20, 26)),
    'front': dict(poly=[(335, 410), (455, 432), (600, 408), (585, 475), (540, 570), (455, 590), (380, 585), (330, 470)], all=True,
                  mouth=[((345, 418), (455, 436)), ((598, 416), (455, 436))], w=10, dip=8,
                  eyes=[((300, 195, 400, 300), -1), ((500, 195, 600, 295), 1)], o=(455, 470, 24, 30)),
    'lie': dict(poly=[(1490, 395), (1560, 420), (1625, 450), (1640, 470), (1620, 498), (1560, 500), (1500, 470), (1480, 420)], all=True,
                cut=[(1575, 496), (1672, 490), (1672, 600), (1570, 600)], pink=True,
                mouth=[((1472, 392), (1645, 458))], w=12, dip=6,
                eyes=[((1465, 235, 1570, 320), 1)], o=(1638, 468, 14, 18)),
}
CONF = {'sugarfoot': SUGAR, 'tidbit': TIDBIT}
FUR = {'tidbit': (210, 155, 75)}
# each face: the mouth (smile, sad, o, open) and the eyelids (None, half, sad, cross)
# owner, Dec 2026: the mouths stay as painted (the happy open mouth and tongue); only the eyelids show the feeling
FACES = {'soft': (None, None), 'sleepy': (None, 'half'), 'sad': (None, 'sad'), 'cross': (None, 'cross'),
         'shout': (None, 'cross'), 'o': (None, None), 'oh': (None, None)}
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


def _lids(a, b, eyes, how):
    """the top of each eye from the shut-eye render: half closed; sad, they droop toward the outer corners; cross, they
    come down toward the nose"""
    H, W = a.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    k = np.zeros((H, W), np.float32)
    for (x0, y0, x1, y1), outer in eyes:
        frac, tilt = {'sad': (0.42, 0.28), 'cross': (0.47, -0.6)}.get(how, (0.5, 0.0))
        cut = y0 + (y1 - y0) * frac + tilt * outer * (xx - (x0 + x1) / 2)
        inside = (xx >= x0) & (xx < x1) & (yy >= y0 - 12) & (yy < y1)
        k = np.maximum(k, np.clip((cut - yy) / 6.0 + 0.5, 0, 1) * inside)
    k = cv2.GaussianBlur(k, (0, 0), 1.5)[:, :, None]
    out = a.astype(np.float32) * (1 - k) + b.astype(np.float32) * k
    return np.clip(out, 0, 255).astype(np.uint8)


def _close_mouth(a, f, shape, fur=None):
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
    if fur:
        light = ring & (np.abs(rgb[:, :, ::-1].astype(int) - np.array(fur)).sum(axis=2) < 75) & (res[:, :, 3] > 200)
    else:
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
    sad = shape == 'sad'
    for (cx, cy), (fx, fy) in (f['mouth'] if shape in ('smile', 'sad') else []):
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
    if shape in ('o', 'open'):   # a round open mouth: dark inside, a little tongue at the bottom, a soft dark rim
        ox, oy, rx, ry = f['o']
        if shape == 'open':
            rx, ry, oy = rx * 1.45, ry * 1.5, oy + ry * 0.3
        rim = Image.new('L', (W * Z, H * Z), 0)
        d2 = ImageDraw.Draw(rim)
        d2.ellipse(((ox - rx) * Z, (oy - ry) * Z, (ox + rx) * Z, (oy + ry) * Z), fill=255)
        rim = rim.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.6))
        tg = Image.new('L', (W * Z, H * Z), 0)
        ImageDraw.Draw(tg).ellipse(((ox - rx * 0.62) * Z, (oy + ry * 0.25) * Z, (ox + rx * 0.62) * Z, (oy + ry * 1.05) * Z), fill=255)
        inner = _ell_mask(W * Z, H * Z, (ox - rx * 0.86) * Z, (oy - ry * 0.86) * Z, (ox + rx * 0.86) * Z, (oy + ry * 0.86) * Z)
        tg = Image.fromarray(np.minimum(np.array(tg), np.array(inner)))   # the tongue stays inside the mouth
        tg = tg.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.6))
        o = Image.fromarray(out)
        for col, m, op in ((INK, rim, 1.0), ((92, 34, 36), _shrink(rim, rx, ry), 1.0), ((214, 112, 124), tg, 0.95)):
            l = Image.new('RGBA', (W, H), col + (255,))
            l.putalpha(m.point(lambda v, op=op: int(v * op)))
            o = Image.alpha_composite(o, l)
        out = np.array(o)
    out[:, :, 3] = alpha   # the line never paints outside her
    if f.get('cut'):   # the tongue hanging past her jaw: cleared to the background
        c = np.zeros(a.shape[:2], np.uint8)
        cv2.fillPoly(c, [np.array(f['cut'], np.int32)], 255)
        if f.get('pink'):   # only the tongue itself, told by its pink, and the soft haze round it
            t = a[:, :, :3].astype(int)
            pink = ((t[:, :, 0] - t[:, :, 1] > 45) & (t[:, :, 0] > 120)).astype(np.uint8) * 255
            c = cv2.dilate(pink & c, np.ones((25, 25), np.uint8)) & c
            fill = out.astype(np.float32).copy()   # each row across it: what is just left and right of it, blended
            for y in np.nonzero(c.any(axis=1))[0]:
                xs = np.nonzero(c[y])[0]
                x0, x1 = max(xs[0] - 1, 0), min(xs[-1] + 1, out.shape[1] - 1)
                t = (np.arange(x0, x1 + 1) - x0) / max(x1 - x0, 1)
                L, R = out[y, x0].astype(np.float32), out[y, x1].astype(np.float32)
                if L[3] < 8: L[:3] = R[:3]
                if R[3] < 8: R[:3] = L[:3]
                fill[y, x0:x1 + 1] = L * (1 - t[:, None]) + R * t[:, None]
            fill = cv2.GaussianBlur(fill, (0, 0), 4)
            k = cv2.GaussianBlur(c.astype(np.float32) / 255, (0, 0), 2)[:, :, None]
            out = np.clip(out * (1 - k) + fill * k, 0, 255).astype(np.uint8)
            return out
        k = cv2.GaussianBlur(c.astype(np.float32) / 255, (0, 0), 3)
        out[:, :, 3] = (out[:, :, 3] * (1 - k)).astype(np.uint8)
    return out


def _ell_mask(W, H, x0, y0, x1, y1):
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).ellipse((x0, y0, x1, y1), fill=255)
    return m


def _shrink(m, rx, ry):
    """the inside of a rim: the mask eroded by a few pixels"""
    k = max(3, int(min(rx, ry) * 0.18)) * 2 + 1
    return Image.fromarray(cv2.erode(np.array(m), np.ones((k, k), np.uint8)))


def face_png(name, face):
    """name: a render (who-pose-wear-eyes); face: soft, sleepy or sad. Returns (new name, its path)"""
    who, pose, wear, eyes = name.split('-')
    if who not in CONF or pose not in CONF[who] or face not in FACES or FACES[face] == (None, None) or (FACES[face][0] is None and eyes != 'open'):
        return name, os.path.join(D, 'png', name + '.png')
    new = '%s-%s' % (name, face)
    path = os.path.join(D, 'png', new + '.png')
    src = os.path.join(D, 'png', name + '.png')
    if os.path.exists(path) and os.path.getmtime(path) >= max(os.path.getmtime(src), os.path.getmtime(__file__)):
        return new, path
    f = CONF[who][pose]
    shape, lids = FACES[face]
    a = _load(name)
    if lids and eyes == 'open' and f['eyes']:
        a = _lids(a, _shut_on_open(name), f['eyes'], lids)
    if shape:
        a = _close_mouth(a, f, shape, FUR.get(who))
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
