#!/usr/bin/env python3
"""detail.py: the inked detail that fills a richly drawn coloring page (owner, Dec 2026: "the coloring books quality needs to
look more like this", a full, hand-inked scene with texture everywhere): log walls with bark and knots, floorboards with
grain, firewood with growth rings, garlands, stockings, candles, picture frames, shading strokes. Each piece is a few plain
closed shapes to color plus fine texture lines, the way an illustrator inks a page. Units: the page's (100 an inch)."""
import math
import random
from cute import Path, circ, ell, blob, curve, rrect, heart_path, rpoly


def _wavy(x0, y0, x1, y1, amp, n, rnd):
    P = Path().M(x0, y0)
    for i in range(1, n + 1):
        t = i / n
        P.Q(x0 + (x1 - x0) * (t - 0.5 / n) + rnd.uniform(-1, 1), y0 + (y1 - y0) * (t - 0.5 / n) + amp * (1 if i % 2 else -1), x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
    return P


def grain(g, x0, x1, y, rnd, w, amp=1.6):
    """a fine, slightly wavy grain line"""
    g.line(_wavy(x0, y, x1, y + rnd.uniform(-1.5, 1.5), amp, max(2, int((x1 - x0) / 22)), rnd), w=w)


def knot(g, x, y, s, w):
    g.part(ell(x, y, 7 * s, 4 * s), w=w)
    g.line(ell(x, y, 3.2 * s, 1.8 * s), w=w * 0.8)


def log_wall(ink, box, rows=11, seed=1):
    """a wall of round logs laid one on another, each with bark grain and a knot or two"""
    rnd = random.Random(seed)
    x0, y0, x1, y1 = box
    h = (y1 - y0) / rows
    for r in range(rows):
        y = y0 + r * h
        with ink.fig(0, 0) as g:
            g.part(rrect(x0 - 20, y + 1, x1 - x0 + 40, h - 2, h / 2 - 2))
        with ink.fig(0, 0, outline=False) as g:
            for k in range(rnd.randint(4, 6)):
                gx = rnd.uniform(x0, x1 - 70)
                grain(g, gx, gx + rnd.uniform(50, 120), y + h * rnd.uniform(0.3, 0.75), rnd, ink.dw * 0.7)
            for k in range(rnd.randint(0, 2)):
                knot(g, rnd.uniform(x0 + 40, x1 - 40), y + h * 0.5, rnd.uniform(0.8, 1.1), ink.dw * 0.8)
            # the shadow under the log's belly: a few short strokes
            for k in range(int((x1 - x0) / 34)):
                sx = x0 + k * 34 + rnd.uniform(0, 14)
                g.line(Path().M(sx, y + h - 5).L(sx + 6, y + h - 2.5), w=ink.dw * 0.6)


def floorboards(ink, box, vx=425, vy=300, n=12, seed=2):
    """wide floorboards running away from us toward a vanishing point, with staggered joints, grain and knots"""
    rnd = random.Random(seed)
    x0, y0, x1, y1 = box
    with ink.fig(0, 0, outline=False) as g:
        xs = [x0 - 200 + i * (x1 - x0 + 400) / n for i in range(n + 1)]
        for xb in xs:
            # from the bottom edge toward the vanishing point, stopping at the top of the floor
            t = (y0 - y1) / (vy - y1)
            g.line(Path().M(xb, y1 + 4).L(xb + (vx - xb) * t, y0), w=ink.dw * 1.0)
        for i in range(n):
            a, b = xs[i], xs[i + 1]
            for jy in (rnd.uniform(0.25, 0.45), rnd.uniform(0.6, 0.85)):
                yy = y0 + (y1 - y0) * jy
                t = (yy - y1) / (vy - y1)
                xa, xb2 = a + (vx - a) * t, b + (vx - b) * t
                if rnd.random() < 0.6:
                    g.line(Path().M(xa, yy).L(xb2, yy), w=ink.dw * 0.9)
            for k in range(2):
                yy0 = y0 + (y1 - y0) * rnd.uniform(0.05, 0.6)
                yy1 = min(y1, yy0 + rnd.uniform(40, 90))
                f = rnd.uniform(0.3, 0.7)
                p = lambda yy: (a + (b - a) * f + (vx - (a + (b - a) * f)) * (yy - y1) / (vy - y1), yy)
                g.line(curve([p(yy0), (p((yy0 + yy1) / 2)[0] + rnd.uniform(-2, 2), (yy0 + yy1) / 2), p(yy1)]), w=ink.dw * 0.6)


def firewood(ink, x, y, s=1.0, n=3, seed=3):
    """logs lying crossed, each end showing its growth rings"""
    rnd = random.Random(seed)
    with ink.fig(x, y, s) as g:
        for i, (dx, dy, ang) in enumerate(((-30, -8, -12), (28, -8, 12), (0, -26, 0))[:n]):
            v = g.view(dx, dy, 1.0, False, ang)
            v.part(rrect(-48, -11, 96, 22, 10))
            v.part(ell(48, 0, 7, 11))
            v.line(ell(48, 0, 3.8, 6.5), w=0.8)
            v.line(ell(48, 0, 1.4, 2.4), w=0.7)
            for k in range(3):
                gx = rnd.uniform(-40, 10)
                v.line(Path().M(gx, rnd.uniform(-5, 5)).Q(gx + 14, rnd.uniform(-6, 6), gx + 28, rnd.uniform(-5, 5)), w=0.7)


def garland(ink, xa, xb, y, sag=26, seed=4, bows=True):
    """a leafy swag hung in two loops along a mantel, with berries and a bow at each hook"""
    rnd = random.Random(seed)
    xm = (xa + xb) / 2
    loops = ((xa, xm), (xm, xb))
    with ink.fig(0, 0) as g:
        for (a, b) in loops:
            for i in range(15):
                t = i / 14
                px = a + (b - a) * t
                py = y + sag * math.sin(math.pi * t)
                ang = rnd.uniform(-60, 60) + (90 if i % 2 else -90)
                lf = g.view(px, py, rnd.uniform(0.85, 1.1), False, ang)
                lf.part(Path().M(0, 0).C(5, -7, 15, -7, 20, 0).C(15, 7, 5, 7, 0, 0).Z(), w=0.9)
                lf.line(Path().M(2, 0).L(16, 0), w=0.6)
            for i in range(5):
                t = (i + 0.5) / 5
                g.part(circ(a + (b - a) * t + rnd.uniform(-4, 4), y + sag * math.sin(math.pi * t) + rnd.uniform(-3, 6), 4.5), w=0.9)
        if bows:
            for bx in (xa, xm, xb):
                for sg in (-1, 1):
                    g.part(Path().M(bx, y).C(bx + sg * 6, y - 14, bx + sg * 20, y - 12, bx + sg * 18, y).C(bx + sg * 16, y + 8, bx + sg * 6, y + 6, bx, y).Z(), w=1.0)
                    g.part(Path().M(bx, y + 2).L(bx + sg * 7, y + 22).L(bx + sg * 12, y + 18).Z(), w=0.9)
                g.part(circ(bx, y + 1, 4.5), w=1.0)


def stocking(ink, x, y, s=1.0, kind='stripes', heart=False, flip=False):
    """a hanging stocking: a cuff to color, a foot, and a pattern (stripes, dots or a heart)"""
    with ink.fig(x, y, s, flip) as g:
        g.line(Path().M(0, -10).L(0, 2), w=1.0)
        body = blob([(-14, 14, 'c'), (14, 14, 'c'), (14, 58), (30, 66), (36, 80), (24, 90), (-2, 86), (-14, 70)], k=0.8)
        g.part(body)
        if kind == 'stripes':
            for yy in (32, 46, 60):
                g.line(Path().M(-14, yy).Q(0, yy + 3, 14, yy), w=0.9)
        elif kind == 'dots':
            for (a, b) in ((-6, 30), (6, 40), (-6, 52), (6, 62), (18, 76), (4, 78)):
                g.part(circ(a, b, 2.8), w=0.8)
        if heart:
            g.part(heart_path(2, 66, 8), w=0.9)
        g.part(blob([(-16, 18, 'c'), (-17, 2, 'c'), (17, 2, 'c'), (16, 18, 'c')], k=0.6))
        for bx in range(-12, 14, 6):
            g.line(Path().M(bx, 6).Q(bx + 1.5, 10, bx, 14), w=0.6)
        g.part(Path().M(24, 90).C(30, 84, 36, 82, 36, 80).C(30, 74, 18, 78, 16, 88).Z(), w=0.8)


def candle(ink, x, y, s=1.0, h=46):
    with ink.fig(x, y, s) as g:
        g.part(rrect(-9, -h, 18, h, 3))
        g.part(Path().M(-9, -h + 4).Q(-4, -h + 12, -2, -h + 3).Z(), w=0.7)
        g.part(Path().M(0, -h - 3).C(7, -h - 12, 4, -h - 22, 0, -h - 30).C(-4, -h - 22, -7, -h - 12, 0, -h - 3).Z(), w=1.0)
        g.line(Path().M(0, -h - 7).Q(2, -h - 13, 0, -h - 19), w=0.7)
        g.part(rrect(-15, -4, 30, 8, 4))


def picture_frame(ink, x, y, w, h, motif='heart'):
    """a hanging picture: a carved frame and a small picture in it"""
    with ink.fig(0, 0) as g:
        g.line(Path().M(x + w / 2, y - 24).L(x + 8, y).M(x + w / 2, y - 24).L(x + w - 8, y), w=0.9)
        g.part(circ(x + w / 2, y - 24, 3.5), w=0.9)
        g.part(rrect(x, y, w, h, 6))
        g.part(rrect(x + 9, y + 9, w - 18, h - 18, 3), w=0.9)
        for (cx, cy) in ((x + 4.5, y + 4.5), (x + w - 4.5, y + 4.5), (x + 4.5, y + h - 4.5), (x + w - 4.5, y + h - 4.5)):
            g.part(circ(cx, cy, 3), w=0.8)
        if motif == 'heart':
            g.part(heart_path(x + w / 2, y + h / 2, min(w, h) * 0.2), w=1.0)
        elif motif == 'hills':
            g.part(Path().M(x + 9, y + h - 9).Q(x + w * 0.35, y + h * 0.35, x + w * 0.6, y + h * 0.62).Q(x + w * 0.8, y + h * 0.45, x + w - 9, y + h * 0.6).L(x + w - 9, y + h - 9).Z(), w=0.9)
            g.part(circ(x + w * 0.72, y + h * 0.32, min(w, h) * 0.09), w=0.9)
        elif motif == 'paw':
            cx, cy, s = x + w / 2, y + h / 2 + 3, min(w, h) / 60
            g.part(ell(cx, cy + 4 * s, 9 * s, 7 * s), w=0.9)
            for (a, b) in ((-10, -6), (-4, -12), (4, -12), (10, -6)):
                g.part(ell(cx + a * s, cy + b * s, 3.2 * s, 4 * s), w=0.8)


def hatch(ink, pts, ang=-45, gap=7, ln=16, seed=5, w=0.6):
    """shading: short parallel strokes along a run of points (inside a corner, under a shelf, in a doorway's shadow)"""
    rnd = random.Random(seed)
    a = math.radians(ang)
    with ink.fig(0, 0, outline=False) as g:
        for i in range(len(pts) - 1):
            (x0, y0), (x1, y1) = pts[i], pts[i + 1]
            L = math.hypot(x1 - x0, y1 - y0)
            for k in range(int(L / gap)):
                t = k * gap / L
                x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
                l = ln * rnd.uniform(0.6, 1.0)
                g.line(Path().M(x, y).L(x + math.cos(a) * l, y + math.sin(a) * l), w=ink.dw * w)


def flames(ink, cx, by, s=1.0):
    """a fire of several tongues of flame, each with an inner flame line"""
    with ink.fig(cx, by, s) as g:
        for (dx, h, wd) in ((-34, 62, 20), (32, 58, 20), (-14, 92, 26), (14, 84, 24), (0, 112, 28)):
            g.part(Path().M(dx - wd, 0).C(dx - wd, -h * 0.45, dx - wd * 0.2, -h * 0.6, dx, -h).C(dx + wd * 0.3, -h * 0.6, dx + wd, -h * 0.45, dx + wd, 0).Z())
            g.line(Path().M(dx - wd * 0.4, -4).C(dx - wd * 0.4, -h * 0.3, dx, -h * 0.4, dx + wd * 0.05, -h * 0.65), w=0.8)
