#!/usr/bin/env python3
"""pen.py: Tidbit and Sugarfoot as a fine pen drawing for the coloring books (owner, Dec 2026: "make the coloring books more
like this", a page drawn in thin, even pen lines: fur in light strokes, the markings as clean shapes to color, a few
dotted lines for soft forms, the eyes and nose drawn with care).

Everything is read from the painted render (the same drawing the site shows), so the pup is exactly herself:
  - her outline, in small soft tufts where the coat is long and smooth on the face and paws
  - her markings (the tan brows, cheeks, chest and socks; the cream muzzle, blaze and bib), traced from the painting's colors
  - her nose and open mouth (the tongue), traced from the painting
  - her eyes, drawn from the measured spots: a dark iris with a ring, a big shine and a small one, and the lid line above
  - the coat in thin strands flowing out from the face and down the body, more where the painting is dark
  - a few dotted whisker rows on the muzzle
    svg(name, pen) -> SVG group in render pixels; pen: page units per render pixel at the size it is drawn (so every line is
    a thin pen line, about 1 pt, on the page)"""
import json, math, os, sys
import numpy as np, cv2
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import fur
from lineart_v import _E, _F, HAND, trace, smooth_mask, drop_small, catmull, outfit_svg

IDX = json.load(open(os.path.join(D, 'index.json')))
INK = '#111'


def _labels(bgr, sil, U):
    sm = cv2.bilateralFilter(bgr, 0, 50, 0.5 * U)
    lab = cv2.cvtColor(sm, cv2.COLOR_BGR2LAB).astype(np.float32)
    L, A, B = lab[..., 0], lab[..., 1] - 128, lab[..., 2] - 128
    lbl = np.zeros(sil.shape, np.uint8)            # 0 the black coat
    lbl[(L > 95) & (B > 22)] = 1                   # tan
    lbl[(L > 165) & (B <= 40)] = 2                 # cream
    lbl[(A > 22) & (L > 90)] = 3                   # the pink tongue
    R = 0.45 * U
    stack = np.stack([cv2.GaussianBlur((lbl == v).astype(np.float32), (0, 0), R if v != 3 else 0.15 * U) * (1.7 if v == 3 else 1) for v in range(4)])
    out = stack.argmax(0).astype(np.uint8)
    out[sil == 0] = 255
    minA = 0.003 * sil.sum()
    for _ in range(2):
        for v in range(4):
            n, cc, st, _ = cv2.connectedComponentsWithStats((out == v).astype(np.uint8), connectivity=8)
            for i in range(1, n):
                if st[i, cv2.CC_STAT_AREA] < (minA * 0.2 if v == 3 else minA):
                    m = cc == i
                    ring = cv2.dilate(m.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
                    nb = out[ring & ~m]; nb = nb[(nb != 255) & (nb != v)]
                    if len(nb):
                        out[m] = np.bincount(nb).argmax()
    return out, L


def svg(name, pen, seed=7):
    who, pose, wear, eyes = name.split('-')
    info = IDX[name]; U = info['unit']
    bare = os.path.join(D, 'png', '%s-%s-none-%s.png' % (who, pose, eyes))
    im = cv2.imread(bare if os.path.exists(bare) else os.path.join(D, 'png', name + '.png'), cv2.IMREAD_UNCHANGED)
    a = im[:, :, 3].astype(np.float32) / 255; bgr = im[:, :, :3]
    raw = (a > 0.45).astype(np.uint8)
    sil = smooth_mask(raw, 0.3 * U)
    sil = drop_small(sil, 0.02 * sil.sum())
    W_LINE, W_IN, W_HAIR = 1.5 / pen, 0.95 / pen, 0.9 / pen
    dog, ang = (0 if who == 'tidbit' else 1), (2 if pose == 'lie' else 1)
    hx, hy = info['head']; k = 0.52 * U
    P = lambda q: (hx + q[0] * k, hy + q[1] * k)
    Hd = HAND[(dog, ang)]
    lbl, L = _labels(bgr, sil, U)
    # what the strands keep clear of: the eyes, the nose and the mouth
    ko = []
    for (ex, ey, er) in _E[(dog, ang)]:
        cx, cy = P((ex, ey)); ko.append((cx, cy, er * k * 1.9, er * k * 1.9))
    nx, ny, nrx, nry = Hd['nose']; cx, cy = P((nx, ny)); ko.append((cx, cy, nrx * k * 2.1, nry * k * 2.4))
    tg = (lbl == 3).astype(np.uint8)
    ys, xs = np.nonzero(tg)
    if len(xs):
        ko.append(((xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2, (xs.max() - xs.min()) / 2 + 1.2 * U, (ys.max() - ys.min()) / 2 + 1.2 * U))
    fur_out, fur_in = fur.coat(bgr, a, sil, info, ko, seed=seed, density=1.5, lw=W_HAIR)
    inner = [fur_in]
    # the markings, traced from the painting: each light area's edge
    for v in (1, 2):
        m = (lbl == v).astype(np.uint8)
        m = cv2.erode(m, np.ones((3, 3), np.uint8))
        if m.sum() > 0.002 * sil.sum():
            inner.append('<path d="%s" fill="none" stroke="%s" stroke-width="%.2f" stroke-linejoin="round"/>' % (trace(m, 1.0, 120, 1.2), INK, W_IN))
    # the open mouth: the tongue traced, with its middle line, and the dark of the mouth above it
    feat = []
    if tg.sum() > 30:
        tg = smooth_mask(tg, 0.12 * U)
        feat.append('<path d="%s" fill="#fff" stroke="%s" stroke-width="%.2f" stroke-linejoin="round"/>' % (trace(tg, 1.0, 20, 1.1), INK, W_IN))
        ys, xs = np.nonzero(tg)
        mx = (xs.min() + xs.max()) / 2
        feat.append('<path d="M%.1f %.1f L%.1f %.1f" stroke="%s" stroke-width="%.2f" stroke-linecap="round"/>' % (mx, ys.min() + 0.15 * (ys.max() - ys.min()), mx + 0.05 * U, ys.min() + 0.6 * (ys.max() - ys.min()), INK, W_IN * 0.8))
    sm = Hd['smile']
    c = catmull([P(q) for q in sm])
    feat.append('<path d="M%s" fill="none" stroke="%s" stroke-width="%.2f" stroke-linecap="round"/>' % (' L'.join('%.1f %.1f' % (p[0], p[1]) for p in c), INK, W_LINE))
    # the nose: the painting's darkest blob near the tip of the muzzle, a solid shape with a shine and two nostrils
    g = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    dark = ((g < 55) & (sil > 0)).astype(np.uint8)
    nz = P((nx, ny))
    n, cc, st, cen = cv2.connectedComponentsWithStats(cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)))
    best = None
    for i in range(1, n):
        dd = (cen[i][0] - nz[0]) ** 2 + (cen[i][1] - nz[1]) ** 2
        if dd < (7 * k) ** 2 and st[i, cv2.CC_STAT_AREA] < 0.01 * sil.sum() and (best is None or dd < best[0]):
            best = (dd, i)
    if best:
        nm = smooth_mask(cc == best[1], 0.1 * U)
        x, y, w, h = st[best[1], :4]
    else:
        w, h = nrx * k * 2, nry * k * 2; x, y = nz[0] - w / 2, nz[1] - h / 2
        nm = None
    nose_d = trace(nm, 1.0, 10, 1.1) if nm is not None else None
    if nose_d:
        feat.append('<path d="%s" fill="%s"/>' % (nose_d, INK))
    feat.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="#fff"/>' % (x + w * 0.38, y + h * 0.3, w * 0.17, h * 0.12))
    feat.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="#fff" opacity=".9"/>' % (x + w * 0.62, y + h * 0.27, w * 0.06, h * 0.05))
    # whisker dots on the muzzle, in three short rows
    mx0, my0 = P((sm[0][0] + 2, sm[0][1] - 4))
    mx1, my1 = P((sm[-1][0] - 1, sm[-1][1] - 6))
    for row in range(3):
        for j in range(5):
            t = (j + 0.5) / 5
            px = mx0 + (mx1 - mx0) * t + (row - 1) * 0.15 * U
            py = my0 + (my1 - my0) * t - row * 0.55 * U
            if all(((px - a_) / (rx + 0.4 * U)) ** 2 + ((py - b_) / (ry + 0.4 * U)) ** 2 > 1 for (a_, b_, rx, ry) in ko[-2:-1]):
                feat.append('<circle cx="%.1f" cy="%.1f" r="%.2f" fill="%s"/>' % (px, py, 0.55 / pen, INK))
    # the eyes: a dark iris with a ring of lighter color, a big shine and a small one, the lid line above
    for (ex, ey, er) in _E[(dog, ang)]:
        cx, cy = P((ex, ey)); r = er * k * 0.85
        if eyes == 'open':
            feat.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="#fff" stroke="%s" stroke-width="%.2f"/>' % (cx, cy, r, r * 1.05, INK, W_LINE))
            feat.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s"/>' % (cx + r * 0.05, cy + r * 0.04, r * 0.72, r * 0.76, INK))
            feat.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="none" stroke="#fff" stroke-width="%.2f" opacity=".85"/>' % (cx + r * 0.05, cy + r * 0.04, r * 0.5, r * 0.54, W_IN * 0.6))
            feat.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="#fff"/>' % (cx - r * 0.28, cy - r * 0.32, r * 0.27))
            feat.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="#fff"/>' % (cx + r * 0.3, cy + r * 0.32, r * 0.11))
            feat.append('<path d="M%.1f %.1f Q%.1f %.1f %.1f %.1f" fill="none" stroke="%s" stroke-width="%.2f" stroke-linecap="round"/>' % (
                cx - r * 1.25, cy - r * 0.55, cx, cy - r * 1.75, cx + r * 1.2, cy - r * 0.75, INK, W_IN))
        else:
            feat.append('<path d="M%.1f %.1f Q%.1f %.1f %.1f %.1f" fill="none" stroke="%s" stroke-width="%.2f" stroke-linecap="round"/>' % (cx - r, cy - r * 0.1, cx, cy + r * 0.75, cx + r, cy - r * 0.1, INK, W_LINE))
    # the ears' front edges
    for e in _F[(dog, ang)]['ears']:
        c = catmull([P(q) for q in e])
        inner.append('<path d="M%s" fill="none" stroke="%s" stroke-width="%.2f" stroke-linecap="round"/>' % (' L'.join('%.1f %.1f' % (p[0], p[1]) for p in c), INK, W_IN))
    # toes
    for (tx, ty) in Hd['toes']:
        for dx in (-2.2, 2.2):
            c = catmull([P((tx + dx, ty - 3.2)), P((tx + dx * 1.05, ty - 1.6)), P((tx + dx * 1.1, ty))])
            inner.append('<path d="M%s" fill="none" stroke="%s" stroke-width="%.2f" stroke-linecap="round"/>' % (' L'.join('%.1f %.1f' % (p[0], p[1]) for p in c), INK, W_IN))
    cid = 'cl-pen-' + name
    return ('<g class="pupline">'
            '<defs><clipPath id="%s"><path d="%s"/></clipPath></defs>'
            '<path d="%s" fill="#fff"/>'
            '<g clip-path="url(#%s)">%s</g>%s'
            '<path d="%s" fill="none" stroke="%s" stroke-width="%.2f" stroke-linejoin="round"/>%s</g>') % (
        cid, fur_out, fur_out, cid, ''.join(inner), ''.join(feat), fur_out, INK, W_LINE, outfit_svg(wear, info, pose, W_IN))


if __name__ == '__main__':
    name, out, pen = sys.argv[1], sys.argv[2], float(sys.argv[3])
    info = IDX[name]
    open(out, 'w').write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">%s</svg>' % (info['w'], info['h'], info['w'], info['h'], svg(name, pen)))
