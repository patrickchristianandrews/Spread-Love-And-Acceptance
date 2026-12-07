#!/usr/bin/env python3
"""fur.py: the inked fur on Tidbit and Sugarfoot in the coloring books (owner, Dec 2026: the coloring books should look like a
detailed, hand-inked coloring book, with the fur drawn in strokes the way an illustrator inks a dog, not a smooth outline).

From the painted render it lays tapered ink strokes over the pup:
  - tufts all round the edge, combed inward the way the coat lies, so the outline reads as fur
  - clumps of strands inside the coat, more of them where the painting is darker (the black coat) and few on the cream
    and tan markings, so every area still has room to color
  - jagged strands across the borders between the coat's colors (black into tan, tan into cream)
The face (eyes, nose, mouth) and the outfit item stay clear. The coat flows out from the head and down the body and legs.
    strokes(bgr, alpha, sil, info, keep_out, seed) -> SVG paths (render pixels), drawn inside the pup's outline"""
import math
import numpy as np
import cv2

INK = '#111'


def _flow(x, y, hx, hy, k, rng_field):
    """the way the coat lies at (x, y): out from the head on the head, down and back on the body, straight down the legs"""
    dx, dy = x - hx, y - hy
    r = math.hypot(dx, dy) + 1e-6
    if r < 24 * k:                     # the head: out from the middle of the face, a little downward
        vx, vy = dx / r, dy / r + 0.35
    else:
        vx, vy = 0.25 * dx / r, 1.0    # the body and legs: down, and a little away from the head
    a = math.atan2(vy, vx) + rng_field(x, y)
    return math.cos(a), math.sin(a)


def _stroke(x0, y0, ux, uy, length, w, bend):
    """a tapered strand from (x0, y0) along (ux, uy): thick at the root, a point at the tip, gently curved"""
    nx, ny = -uy, ux
    x2, y2 = x0 + ux * length + nx * bend, y0 + uy * length + ny * bend
    xc, yc = x0 + ux * length * 0.5 + nx * bend * 0.7, y0 + uy * length * 0.5 + ny * bend * 0.7
    h = w / 2
    return ('M%.1f %.1f Q%.1f %.1f %.1f %.1f Q%.1f %.1f %.1f %.1fZ' % (
        x0 + nx * h, y0 + ny * h, xc + nx * h * 0.6, yc + ny * h * 0.6, x2, y2, xc - nx * h * 0.6, yc - ny * h * 0.6, x0 - nx * h, y0 - ny * h))


def _lock_path(pts, w):
    """a tapered strand along a list of points: w wide at the root, a point at the tip"""
    n = len(pts)
    if n < 3:
        return ''
    L, R = [], []
    for i, (x, y) in enumerate(pts):
        x0, y0 = pts[max(i - 1, 0)]; x1, y1 = pts[min(i + 1, n - 1)]
        tx, ty = x1 - x0, y1 - y0; tl = math.hypot(tx, ty) + 1e-6
        nx, ny = -ty / tl, tx / tl
        t = i / (n - 1)
        h = w / 2 * (1 - t) ** 0.8 * min(1.0, 0.35 + t * 4)
        L.append((x + nx * h, y + ny * h)); R.append((x - nx * h, y - ny * h))
    q = L + R[::-1]
    return 'M' + ' L'.join('%.1f %.1f' % p for p in q) + 'Z'


def _rng_field(rng, U, amp=0.45):
    ph = rng.uniform(0, 6.3, 4)
    return lambda x, y: amp * math.sin(x / (3.3 * U) + ph[0]) * math.cos(y / (2.9 * U) + ph[1]) + amp * 0.4 * math.sin((x - y) / (2.1 * U) + ph[2])


def _streamline(x, y, ln, step, hx, hy, k, fld, ok, sign=1, curl=0.0):
    pts = [(x, y)]
    d = 0.0
    while d < ln:
        fx, fy = _flow(x, y, hx, hy, k, fld)
        a = math.atan2(fy, fx) + curl * d / ln
        x, y = x + sign * math.cos(a) * step, y + sign * math.sin(a) * step
        if not ok(x, y):
            break
        pts.append((x, y)); d += step
    return pts


def coat(bgr, alpha, sil, info, keep_out, seed=7, density=1.0, lw=None):
    """the coat in flowing locks (owner, Dec 2026): (fur outline path data, the strokes as one filled path)"""
    rng = np.random.default_rng(seed)
    U = info['unit']; k = 0.52 * U
    hx, hy = info['head']
    H, W = sil.shape
    rgb = bgr[:, :, ::-1].astype(np.float32) * alpha[..., None] + 255 * (1 - alpha[..., None])
    Lm = cv2.cvtColor(rgb.clip(0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB)[:, :, 0].astype(np.float32) / 255
    Lm = cv2.GaussianBlur(Lm, (0, 0), 0.3 * U)
    fld = _rng_field(rng, U)
    dist = cv2.distanceTransform(sil, cv2.DIST_L2, 5)

    def free(x, y, pad):
        for (cx, cy, rx, ry) in keep_out:
            if ((x - cx) / (rx + pad)) ** 2 + ((y - cy) / (ry + pad)) ** 2 < 1:
                return False
        return True

    def ok(x, y, edge=0.55):
        xi, yi = int(x), int(y)
        return 0 <= xi < W and 0 <= yi < H and dist[yi, xi] > edge * U and free(x, y, 0.2 * U)

    out = []
    # the locks: seeds spread evenly, more on the dark coat; each lock 2 to 4 strands combed the same way, gently curling
    taken = np.zeros((H // 8 + 1, W // 8 + 1), bool)
    g = 2.3 * U / math.sqrt(density)
    seeds = [(gx + rng.uniform(-0.5, 0.5) * g, gy + rng.uniform(-0.5, 0.5) * g) for gy in np.arange(g / 2, H, g) for gx in np.arange(g / 2, W, g)]
    rng.shuffle(seeds)
    for (x, y) in seeds:
        if not ok(x, y, 0.9):
            continue
        v = Lm[int(y), int(x)]
        if rng.random() > (0.95 if v < 0.38 else (0.35 if v < 0.66 else 0.12)):
            continue
        ln = U * rng.uniform(2.6, 4.2) * (1.0 if v < 0.38 else 0.75)
        curl = rng.uniform(-0.9, 0.9)
        n = int(rng.integers(2, 5)) if v < 0.38 else 2
        fx, fy = _flow(x, y, hx, hy, k, fld)
        for s in range(n):
            off = (s - (n - 1) / 2) * 0.5 * U
            sx, sy = x - fy * off, y + fx * off
            sx, sy = sx + fx * rng.uniform(-0.4, 0.4) * U, sy + fy * rng.uniform(-0.4, 0.4) * U
            pts = _streamline(sx, sy, ln * rng.uniform(0.6, 1.0), 0.3 * U, hx, hy, k, fld, ok, curl=curl)
            if len(pts) >= 4:
                out.append(_lock_path(pts, lw or 0.24 * U))
    # where the coat changes color: short strands from the dark coat out across the light marking, so the border is furry
    q = (Lm < 0.42).astype(np.uint8)
    q = cv2.morphologyEx(q, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(0.7 * U) | 1,) * 2))
    cs, _ = cv2.findContours(q, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    for c in cs:
        c = c[:, 0, :].astype(np.float32); n = len(c)
        if n < 5 * U:
            continue
        m = int(cv2.arcLength(c.reshape(-1, 1, 2), True) / (0.85 * U / density))
        for i in range(m):
            j = int(i * n / m) % n; x, y = c[j]
            if not ok(x, y, 1.0):
                continue
            p0, p1 = c[(j - 5) % n], c[(j + 5) % n]
            tx, ty = p1 - p0; tl = math.hypot(tx, ty) + 1e-6; nx, ny = ty / tl, -tx / tl
            xi, yi = int(x + nx * 5), int(y + ny * 5)
            if 0 <= xi < W and 0 <= yi < H and q[yi, xi]:
                nx, ny = -nx, -ny
            fx, fy = _flow(x, y, hx, hy, k, fld)
            ux, uy = nx * 0.6 + fx * 0.5, ny * 0.6 + fy * 0.5; ul = math.hypot(ux, uy) + 1e-6; ux, uy = ux / ul, uy / ul
            ln = U * rng.uniform(1.0, 1.8)
            sx, sy = x - ux * ln * 0.5, y - uy * ln * 0.5
            pts = [(sx + ux * ln * t + (-uy) * math.sin(t * 3.1) * 0.15 * U, sy + uy * ln * t + ux * math.sin(t * 3.1) * 0.15 * U) for t in np.linspace(0, 1, 7)]
            if all(ok(px, py, 0.5) for px, py in pts[::3]):
                out.append(_lock_path(pts, (lw or 0.24 * U) * 0.85))
    # the outline as fur: little pointed locks all round, combed the way the coat lies; smooth at the face and the paws' soles
    cs, _ = cv2.findContours(sil, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    paw_y = info['paw'][1] - 1.4 * U
    d = []
    for c in cs:
        c = c[:, 0, :].astype(np.float32); n = len(c)
        if n < 20:
            continue
        sgn = 1.0
        a2 = cv2.contourArea(c.reshape(-1, 1, 2), oriented=True)
        sgn = 1.0 if a2 > 0 else -1.0
        seg = ''
        j = 0
        first = True
        while j < n:
            stepn = int(U * rng.uniform(1.5, 2.3))
            j1 = min(j + stepn, n)
            x0, y0 = c[j]; x1, y1 = c[j1 % n]
            if first:
                seg = 'M%.1f %.1f' % (x0, y0); first = False
            jm = (j + j1) // 2 % n
            xm, ym = c[jm]
            p0, p1 = c[(jm - 4) % n], c[(jm + 4) % n]
            tx, ty = p1 - p0; tl = math.hypot(tx, ty) + 1e-6; tx, ty = tx / tl, ty / tl
            nx, ny = -ty, tx
            xi, yi = int(xm - nx * 4), int(ym - ny * 4)
            if not (0 <= xi < W and 0 <= yi < H and sil[yi, xi]):
                nx, ny = -nx, -ny                       # (nx, ny) points out
            if (not free(xm, ym, 1.6 * U)) or ym > paw_y or math.hypot(x1 - x0, y1 - y0) < 0.8 * U:
                for jj in range(j + 6, j1, 6):         # smooth here: follow the shape itself
                    seg += ' L%.1f %.1f' % tuple(c[jj % n])
                seg += ' L%.1f %.1f' % (x1, y1)
            else:
                fx, fy = _flow(xm, ym, hx, hy, k, fld)
                along = fx * tx + fy * ty                 # lean the tuft the way the coat lies
                h = U * rng.uniform(0.5, 0.9) * (0.55 if ym > hy + 46 * k else 1.0) * (0.6 if lw else 1.0)   # short, neat hair on the legs
                lean = (0.6 if along >= 0 else -0.6) * h
                Tx, Ty = xm + nx * h + tx * lean, ym + ny * h + ty * lean
                # the leading side bows out, the trailing side curls back in under the tip
                c1x, c1y = (x0 + Tx) / 2 + nx * h * 0.3, (y0 + Ty) / 2 + ny * h * 0.3
                c2x, c2y = (Tx + x1) / 2 - nx * h * 0.15, (Ty + y1) / 2 - ny * h * 0.15
                if lean < 0:
                    c1x, c1y = (x0 + Tx) / 2 - nx * h * 0.15, (y0 + Ty) / 2 - ny * h * 0.15
                    c2x, c2y = (Tx + x1) / 2 + nx * h * 0.3, (Ty + y1) / 2 + ny * h * 0.3
                seg += ' Q%.1f %.1f %.1f %.1f Q%.1f %.1f %.1f %.1f' % (c1x, c1y, Tx, Ty, c2x, c2y, x1, y1)
            j = j1
        d.append(seg + 'Z')
    return ''.join(d), '<path d="%s" fill="%s"/>' % (''.join(out), INK)


def strokes(bgr, alpha, sil, info, keep_out, seed=7, density=1.0):
    rng = np.random.default_rng(seed)
    U = info['unit']; k = 0.52 * U
    hx, hy = info['head']
    H, W = sil.shape
    a = alpha
    rgb = bgr[:, :, ::-1].astype(np.float32) * a[..., None] + 255 * (1 - a[..., None])
    L = cv2.cvtColor(rgb.clip(0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB)[:, :, 0].astype(np.float32) / 255
    L = cv2.GaussianBlur(L, (0, 0), 0.25 * U)
    # a slow, smooth twist to the coat so the strands are not all parallel
    ph = rng.uniform(0, 6.3, 4)
    fld = lambda x, y: 0.28 * math.sin(x / (3.1 * U) + ph[0]) * math.cos(y / (2.7 * U) + ph[1]) + 0.12 * math.sin((x + y) / (1.9 * U) + ph[2])
    inside = cv2.erode(sil, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(0.5 * U) | 1,) * 2))
    dist = cv2.distanceTransform(sil, cv2.DIST_L2, 5)

    def clear(x, y, pad=0.0):
        xi, yi = int(x), int(y)
        if not (0 <= xi < W and 0 <= yi < H) or not inside[yi, xi]:
            return False
        for (cx, cy, rx, ry) in keep_out:
            if ((x - cx) / (rx + pad)) ** 2 + ((y - cy) / (ry + pad)) ** 2 < 1:
                return False
        return True

    out = []
    w0 = 0.30 * U
    # 1. tufts round the edge, combed inward
    cs, _ = cv2.findContours(sil, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    step = 0.95 * U / density
    for c in cs:
        c = c[:, 0, :].astype(np.float32)
        n = len(c)
        per = cv2.arcLength(c.reshape(-1, 1, 2), True)
        m = int(per / step)
        for i in range(m):
            j = int(i * n / m + rng.uniform(-0.3, 0.3) * n / m) % n
            x, y = c[j]
            p0, p1 = c[(j - 6) % n], c[(j + 6) % n]
            tx, ty = p1 - p0; tl = math.hypot(tx, ty) + 1e-6; tx, ty = tx / tl, ty / tl
            nx, ny = ty, -tx                                   # one of the normals: pick the one pointing in
            if not (0 <= int(x + nx * 4) < W and 0 <= int(y + ny * 4) < H and sil[int(y + ny * 4), int(x + nx * 4)]):
                nx, ny = -nx, -ny
            fx, fy = _flow(x, y, hx, hy, k, fld)
            # inward, leaning the way the coat lies (back against the flow, as the hair's root is further in)
            ux, uy = nx * 0.75 - fx * 0.45, ny * 0.75 - fy * 0.45
            ul = math.hypot(ux, uy) + 1e-6; ux, uy = ux / ul, uy / ul
            sx, sy = x + nx * 0.25 * U, y + ny * 0.25 * U
            if not clear(sx + ux * U, sy + uy * U, 0.6 * U):
                continue
            ln = U * rng.uniform(1.1, 2.1)
            out.append(_stroke(sx, sy, ux, uy, ln, w0 * rng.uniform(0.8, 1.05), rng.uniform(-0.35, 0.35) * U))
    # 2. clumps of strands inside the coat; dark coat gets the most
    g = 1.55 * U / math.sqrt(density)
    for gy in np.arange(g / 2, H, g):
        for gx in np.arange(g / 2, W, g):
            x, y = gx + rng.uniform(-0.45, 0.45) * g, gy + rng.uniform(-0.45, 0.45) * g
            if not clear(x, y, 0.5 * U) or dist[int(y), int(x)] < 1.1 * U:
                continue
            v = L[int(y), int(x)]
            p = 0.9 if v < 0.35 else (0.28 if v < 0.65 else 0.10)
            if rng.random() > p:
                continue
            fx, fy = _flow(x, y, hx, hy, k, fld)
            nstr = 3 if v < 0.35 else 2
            ln = U * rng.uniform(1.4, 2.3) * (1.0 if v < 0.35 else 0.8)
            for s in range(nstr):
                off = (s - (nstr - 1) / 2) * 0.42 * U
                ox, oy = x - fy * off + fx * rng.uniform(-0.3, 0.3) * U, y + fx * off + fy * rng.uniform(-0.3, 0.3) * U
                if clear(ox + fx * ln, oy + fy * ln, 0.3 * U):
                    out.append(_stroke(ox, oy, fx, fy, ln * rng.uniform(0.75, 1.0), w0 * 0.72, rng.uniform(-0.25, 0.25) * U))
    # 3. jagged strands across the borders between the coat's colors
    q = (L < 0.42).astype(np.uint8)
    q = cv2.morphologyEx(q, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(0.6 * U) | 1,) * 2))
    cs, _ = cv2.findContours(q, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    step = 0.62 * U / density
    for c in cs:
        c = c[:, 0, :].astype(np.float32)
        n = len(c)
        if n < 4 * U:
            continue
        per = cv2.arcLength(c.reshape(-1, 1, 2), True)
        m = int(per / step)
        for i in range(m):
            j = int(i * n / m) % n
            x, y = c[j]
            if not clear(x, y, 0.4 * U) or dist[int(y), int(x)] < 1.0 * U:
                continue
            fx, fy = _flow(x, y, hx, hy, k, fld)
            # from inside the dark coat out across the light marking, the way the coat lies (or against it, where it must)
            p0, p1 = c[(j - 5) % n], c[(j + 5) % n]
            tx, ty = p1 - p0; tl = math.hypot(tx, ty) + 1e-6; nx, ny = ty / tl, -tx / tl
            xi, yi = int(x + nx * 5), int(y + ny * 5)
            if 0 <= xi < W and 0 <= yi < H and q[yi, xi]:
                nx, ny = -nx, -ny                              # (nx, ny) now points out of the dark coat
            ux, uy = nx * 0.55 + fx * 0.6, ny * 0.55 + fy * 0.6
            ul = math.hypot(ux, uy) + 1e-6; ux, uy = ux / ul, uy / ul
            ln = U * rng.uniform(0.9, 1.7)
            sx, sy = x - ux * ln * 0.45, y - uy * ln * 0.45
            if clear(sx + ux * ln, sy + uy * ln, 0.3 * U) and clear(sx, sy, 0.3 * U):
                out.append(_stroke(sx, sy, ux, uy, ln, w0 * 0.8, rng.uniform(-0.2, 0.2) * U))
    return '<path d="%s" fill="%s"/>' % (''.join(out), INK)
