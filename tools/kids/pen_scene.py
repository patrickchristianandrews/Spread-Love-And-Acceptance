#!/usr/bin/env python3
"""pen_scene.py: the coloring pages drawn as a fine pen illustration (owner, Dec 2026: "make the coloring books more like
this", a page drawn in thin, even pen lines: a big pup in front, wild roses with toothed and veined leaves close up, a
garden and a cottage behind, clouds drawn in dotted lines; no heavy frame).

Nature pieces, each a few closed shapes to color plus fine detail (veins, dotted lines), drawn with the hand-drawn Ink of
cute.py at pen widths. Units: the page's (100 an inch)."""
import math
import random
from cute import Ink, Path, circ, ell, blob, curve, rrect


def pen_ink(seed=1):
    ink = Ink(ow=1.35, iw=1.0, dw=0.85, wob=0.18, wob_lo=0.45, step=2.6, seed=seed)
    ink.min_gap = 0
    return ink


def _rot(x, y, a):
    c, s = math.cos(a), math.sin(a)
    return x * c - y * s, x * s + y * c


def leaf(ink, x, y, ln, ang, w=0.42, teeth=9, seed=0, veins=True):
    """a rose leaf: a pointed oval with fine teeth all round, a middle vein and side veins"""
    rnd = random.Random(seed)
    a = math.radians(ang)
    pts = []
    n = teeth * 2
    for side in (1, -1):
        rng = range(n + 1) if side == 1 else range(n, -1, -1)
        for i in rng:
            t = i / n
            half = ln * w * 0.5 * math.sin(math.pi * t) ** 0.85 * (1 - 0.25 * t)
            tooth = (0.11 * ln * w * 0.5) if (i % 2 == 1 and 0 < i < n) else 0
            px, py = t * ln, side * (half + tooth)
            pts.append((px, py))
    P = Path().M(*_add(x, y, _rot(*pts[0], a)))
    for p in pts[1:]:
        P.L(*_add(x, y, _rot(*p, a)))
    P.Z()
    with ink.fig(0, 0) as g:
        g.part(P, w=ink.dw)
    if veins:
        with ink.fig(0, 0, outline=False) as g:
            g.line(Path().M(*_add(x, y, _rot(0, 0, a))).Q(*_add(x, y, _rot(ln * 0.5, ln * 0.02, a)), *_add(x, y, _rot(ln * 0.9, 0, a))), w=ink.dw * 0.8)
            for i in range(1, 5):
                t = i / 5.5
                for side in (1, -1):
                    sx, sy = t * ln, 0
                    ex, ey = t * ln + ln * 0.14, side * ln * w * 0.36 * math.sin(math.pi * min(0.95, t + 0.1))
                    g.line(Path().M(*_add(x, y, _rot(sx, sy, a))).Q(*_add(x, y, _rot(sx + ln * 0.05, ey * 0.6, a)), *_add(x, y, _rot(ex, ey, a))), w=ink.dw * 0.6)


def _add(x, y, p):
    return (x + p[0], y + p[1])


def leaf_spray(ink, x, y, s, ang, seed=0):
    """a rose leaf spray: a stem with a pair or two of leaflets and one at the tip"""
    rnd = random.Random(seed)
    a = math.radians(ang)
    L = 120 * s
    with ink.fig(0, 0, outline=False) as g:
        g.line(Path().M(x, y).L(*_add(x, y, _rot(L, 0, a))), w=ink.dw * 1.1)
    for i, t in enumerate((0.35, 0.65)):
        bx, by = _add(x, y, _rot(L * t, 0, a))
        for side in (1, -1):
            leaf(ink, bx, by, 62 * s * rnd.uniform(0.85, 1.05), ang + side * rnd.uniform(48, 62), seed=seed * 7 + i * 2 + side)
    tx, ty = _add(x, y, _rot(L, 0, a))
    leaf(ink, tx, ty, 72 * s, ang + rnd.uniform(-8, 8), seed=seed * 7 + 9)


def wild_rose(ink, x, y, r, rot=0, seed=0, open_=1.0):
    """a wild rose: five broad, notched petals with dotted lines along them, a ring of stamens round a round middle"""
    rnd = random.Random(seed)
    with ink.fig(x, y, 1.0, False, rot) as g:
        for i in range(5):
            a0 = math.radians(i * 72 - 90)
            pts = []
            for t in range(0, 21):
                u = t / 20
                aa = a0 + (u - 0.5) * math.radians(80)
                rr = r * (0.28 + 0.72 * math.sin(math.pi * u) ** 0.4)
                if 0.42 < u < 0.58:        # the little notch at the tip of the petal
                    rr -= r * 0.10 * (1 - abs(u - 0.5) / 0.08)
                rr *= rnd.uniform(0.98, 1.02)
                pts.append((math.cos(aa) * rr, math.sin(aa) * rr))
            pth = Path().M(0, 0)
            for p in pts:
                pth.L(*p)
            pth.Z()
            g.part(pth, w=ink.dw * 1.05)
        for i in range(5):     # dotted lines down each petal
            a0 = math.radians(i * 72 - 90)
            for off in (-0.22, 0, 0.22):
                aa = a0 + off
                g.line(Path().M(math.cos(aa) * r * 0.36, math.sin(aa) * r * 0.36).L(math.cos(aa) * r * 0.78, math.sin(aa) * r * 0.78), w=ink.dw * 0.75, dash='0.1 4.2')
        g.part(circ(0, 0, r * 0.24), w=ink.dw)
        for i in range(16):
            aa = i * math.tau / 16 + 0.1
            g.line(Path().M(math.cos(aa) * r * 0.24, math.sin(aa) * r * 0.24).L(math.cos(aa) * r * 0.36, math.sin(aa) * r * 0.36), w=ink.dw * 0.6)
            g.part(circ(math.cos(aa) * r * 0.39, math.sin(aa) * r * 0.39, r * 0.03), w=ink.dw * 0.6)
        for i in range(7):
            aa = i * math.tau / 7
            g.line(Path().M(math.cos(aa) * r * 0.1, math.sin(aa) * r * 0.1).L(math.cos(aa) * r * 0.1 + 0.1, math.sin(aa) * r * 0.1), w=ink.dw * 1.2)


def rose_bud(ink, x, y, s, ang):
    a = math.radians(ang)
    with ink.fig(x, y, s, False, ang) as g:
        g.part(blob([(0, 0, 'c'), (10, -6), (24, -2), (30, 0, 'c'), (24, 2), (10, 6)], k=0.9), w=ink.dw)
        for sg in (1, -1):
            g.part(Path().M(0, 0).C(6, sg * 10, 16, sg * 14, 28, sg * 6).C(18, sg * 6, 10, sg * 4, 0, 0).Z(), w=ink.dw * 0.8)
        g.line(Path().M(-34, 0).L(0, 0), w=ink.dw * 1.1)


def dotted_cloud(ink, x, y, w, h, seed=0):
    """a big summer cloud drawn in dotted lines: round billows piled along the top, a gently flat base, a few inner billows
    (x, y: the middle of its base)"""
    rnd = random.Random(seed)
    n = max(3, int(w / 95))
    xs = [x - w / 2 + w * i / n for i in range(n + 1)]
    # the joins between billows sit part way up; each billow bulges well above them, taller in the middle
    jy = [y - h * (0.30 + 0.40 * math.sin(math.pi * i / n)) for i in range(n + 1)]
    P = Path().M(x - w / 2 + 8, y)
    P.C(x - w / 2 - 14, y - 2, x - w / 2 - 12, jy[0] - 4, xs[0] + 6, jy[0])
    for i in range(n):
        top = y - h * (0.55 + 0.45 * math.sin(math.pi * (i + 0.5) / n)) * rnd.uniform(0.85, 1.05)
        P.C(xs[i] - 10, top, xs[i + 1] + 10, top, xs[i + 1], jy[i + 1])
    P.C(x + w / 2 + 12, jy[n] - 4, x + w / 2 + 14, y - 2, x + w / 2 - 8, y)
    with ink.fig(0, 0, outline=False) as g:
        g.line(P, w=ink.dw * 0.95, dash='0.1 4.2')
        for k in range(n - 1):   # inner billows: short dotted arcs inside the cloud
            cx = xs[k] + (xs[k + 1] - xs[k]) * rnd.uniform(0.6, 1.4)
            cy = y - h * rnd.uniform(0.15, 0.45)
            rr = w / n * rnd.uniform(0.35, 0.55)
            g.line(Path().M(cx - rr, cy).C(cx - rr, cy - rr * 0.9, cx + rr, cy - rr * 0.9, cx + rr * 0.9, cy - rr * 0.1), w=ink.dw * 0.8, dash='0.1 4.2')


def cypress(ink, x, y, h, w=34, seed=0):
    """a tall, narrow cypress: a flame-shaped crown with short upright strokes for its foliage"""
    rnd = random.Random(seed)
    pts = []
    for i in range(25):
        t = i / 24
        half = w / 2 * (math.sin(math.pi * min(1, t * 1.15)) ** 0.6) * (1 - 0.6 * t)
        pts.append((x - half + rnd.uniform(-1.5, 1.5), y - h * t))
    right = [(2 * x - px + rnd.uniform(-1.5, 1.5), py) for (px, py) in pts[::-1]]
    P = Path().M(*pts[0])
    for p in pts[1:] + right:
        P.L(*p)
    P.Z()
    with ink.fig(0, 0) as g:
        g.part(P, w=ink.dw)
    with ink.fig(0, 0, outline=False) as g:
        for k in range(int(h / 9)):
            t = rnd.uniform(0.05, 0.85)
            half = w / 2 * (math.sin(math.pi * min(1, t * 1.15)) ** 0.6) * (1 - 0.6 * t) * 0.8
            px = x + rnd.uniform(-half, half)
            py = y - h * t
            g.line(Path().M(px, py).Q(px + 1.5, py - 5, px, py - 9), w=ink.dw * 0.6)


def round_tree(ink, x, y, r, seed=0, trunk=True):
    """a leafy tree or bush: a scalloped outline of small bumps, inner scallops for its clumps"""
    rnd = random.Random(seed)
    n = max(8, int(r / 11))
    P = Path()
    for i in range(n + 1):
        a = i * math.tau / n
        rr = r * (1 + 0.08 * math.sin(a * 3 + seed))
        px, py = x + math.cos(a) * rr, y + math.sin(a) * rr * 0.85
        if i == 0:
            P.M(px, py)
        else:
            pa = (i - 0.5) * math.tau / n
            P.Q(x + math.cos(pa) * rr * 1.2, y + math.sin(pa) * rr * 0.85 * 1.2, px, py)
    P.Z()
    if trunk:
        with ink.fig(0, 0) as g:
            g.part(Path().M(x - 6, y + r * 0.7).L(x - 7, y + r * 1.25).L(x + 7, y + r * 1.25).L(x + 6, y + r * 0.7).Z(), w=ink.dw)
    with ink.fig(0, 0) as g:
        g.part(P, w=ink.dw)
    with ink.fig(0, 0, outline=False) as g:
        for k in range(int(r / 9)):
            cx, cy = x + rnd.uniform(-0.6, 0.6) * r, y + rnd.uniform(-0.5, 0.6) * r * 0.85
            rr = rnd.uniform(5, 10)
            g.line(Path().M(cx - rr, cy).Q(cx - rr * 0.5, cy - rr, cx, cy - rr * 0.2).Q(cx + rr * 0.5, cy - rr, cx + rr, cy), w=ink.dw * 0.65)


def cottage(ink, x, y, s=1.0):
    """a small cottage far off: walls, a shingled roof, a chimney, a round window and a door"""
    with ink.fig(x, y, s) as g:
        g.part(rrect(-60, -60, 120, 60, 1))
        g.part(Path().M(-72, -58).L(-38, -110).L(60, -110).L(80, -58).Z())
        g.part(rrect(28, -128, 14, 26, 1))
        g.part(circ(-36, -36, 8))
        g.part(rrect(10, -44, 18, 44, 1))
        g.part(rrect(-18, -44, 18, 18, 1))
    with ink.fig(x, y, s, outline=False) as g:
        for k in range(1, 5):
            yy = -58 - k * 10.4
            g.line(Path().M(-72 + k * 6.8, yy).L(60 + (80 - 60) * (1 - k / 5), yy), w=ink.dw * 0.6)
        g.line(Path().M(-9, -44).L(-9, -26).M(-18, -35).L(0, -35), w=ink.dw * 0.7)
        g.line(Path().M(-36, -44).L(-36, -28).M(-44, -36).L(-28, -36), w=ink.dw * 0.7)


def field_lines(ink, x0, x1, y, n=4, seed=0):
    rnd = random.Random(seed)
    with ink.fig(0, 0, outline=False) as g:
        for k in range(n):
            yy = y + k * 14
            a = x0 + rnd.uniform(0, 80)
            b = x1 - rnd.uniform(0, 80)
            g.line(Path().M(a, yy).L(b, yy + rnd.uniform(-2, 2)), w=ink.dw * 0.6, dash='18 9' if k % 2 else None)


def grass(ink, x0, x1, y, seed=0, n=40):
    rnd = random.Random(seed)
    with ink.fig(0, 0, outline=False) as g:
        for k in range(n):
            gx = rnd.uniform(x0, x1)
            hh = rnd.uniform(10, 22)
            g.line(Path().M(gx, y).Q(gx + rnd.uniform(-3, 3), y - hh * 0.6, gx + rnd.uniform(-6, 6), y - hh), w=ink.dw * 0.6)


def butterfly(ink, x, y, s, ang=0):
    with ink.fig(x, y, s, False, ang) as g:
        for sg in (1, -1):
            g.part(blob([(0, 0, 'c'), (sg * 8, -22), (sg * 26, -26), (sg * 24, -8), (sg * 6, 0, 'c')], k=0.9), w=ink.dw)
            g.part(blob([(0, 2, 'c'), (sg * 18, 6), (sg * 18, 18), (sg * 6, 14, 'c')], k=0.9), w=ink.dw)
            g.line(Path().M(sg * 6, -6).Q(sg * 14, -16, sg * 20, -18), w=ink.dw * 0.6, dash='0.1 3.5')
            g.line(Path().M(0, -10).Q(sg * 4, -22, sg * 9, -26), w=ink.dw * 0.7)
        g.part(ell(0, 2, 2.4, 12), w=ink.dw)
