#!/usr/bin/env python3
"""pat.py: zentangle-style pattern fills and ornamental borders for the older coloring book (kids29).

fill(ink, region, kind, ...) clips to a closed Path (in page units) and draws a fine, regular pattern in the detail pen,
leaving every cell open to color. border(ink, style) draws the decorative frame. Patterns never carry a color of their own."""
import math
from cute import *

FR = (62, 58, 726, 884)


def _bbox(path):
    xs, ys = [], []
    for pts, _c in path.flatten(12.0):
        for p in pts:
            xs.append(p[0])
            ys.append(p[1])
    return min(xs), min(ys), max(xs), max(ys)


def fill(ink, region, kind='dots', gap=18.0, w=None, ang=0.0, seed=0, box=None):
    """draw a pattern inside region (a closed Path in page coordinates); box limits where the pattern runs"""
    gap = max(gap, getattr(ink, 'min_gap', 0))   # review (Dec 2026): the older book's cells at least 1/4 inch (25 units)
    x0, y0, x1, y1 = _bbox(region)
    if box:
        x0, y0, x1, y1 = max(x0, box[0]), max(y0, box[1]), min(x1, box[2]), min(y1, box[3])
    if kind == 'dots' and w is None:
        w = ink.dw * 2.6
    P = Path()
    n = 0
    if kind == 'hatch':
        a = math.radians(ang)
        ca, sa = math.cos(a), math.sin(a)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        R = math.hypot(x1 - x0, y1 - y0) / 2 + 4
        k = -R
        while k <= R:
            P.M(cx + ca * (-R) - sa * k, cy + sa * (-R) + ca * k).L(cx + ca * R - sa * k, cy + sa * R + ca * k)
            k += gap
    elif kind == 'dots':
        row = 0
        y = y0 + gap / 2
        while y < y1:
            x = x0 + (gap / 2 if row % 2 else 0) + gap / 2
            while x < x1:
                P.M(x - 0.1, y).L(x + 0.1, y)
                x += gap
            y += gap * 0.9
            row += 1
    elif kind == 'rings':
        row = 0
        y = y0 + gap / 2
        while y < y1:
            x = x0 + (gap / 2 if row % 2 else 0) + gap / 2
            while x < x1:
                P = P + ell(x, y, gap * 0.28, gap * 0.28)
                x += gap
            y += gap * 0.9
            row += 1
    elif kind == 'scales':
        r = gap / 2
        row = 0
        y = y0
        while y < y1 + r:
            x = x0 - (r if row % 2 else 0)
            while x < x1 + r:
                P.M(x - r, y).C(x - r, y + r * 1.3, x + r, y + r * 1.3, x + r, y)
                x += gap
            y += r * 0.9
            row += 1
    elif kind == 'waves':
        y = y0
        while y < y1 + gap:
            P.M(x0 - gap, y)
            x = x0 - gap
            while x < x1 + gap:
                P.C(x + gap * 0.25, y - gap * 0.3, x + gap * 0.75, y - gap * 0.3, x + gap, y)
                x += gap
                if x < x1 + gap:
                    P.C(x + gap * 0.25, y + gap * 0.3, x + gap * 0.75, y + gap * 0.3, x + gap, y)
                    x += gap
            y += gap * 0.8
    elif kind == 'lattice':
        a = 45
        for sgn in (1, -1):
            R = max(x1 - x0, y1 - y0)
            k = -R
            while k <= R * 2:
                P.M(x0 + k, y0).L(x0 + k + sgn * R * 1.0, y0 + R) if sgn == 1 else P.M(x0 + k, y0).L(x0 + k - R, y0 + R)
                k += gap
    elif kind == 'bricks':
        row = 0
        y = y0
        while y < y1:
            P.M(x0, y).L(x1, y)
            x = x0 + (gap if row % 2 else gap / 2)
            while x < x1:
                P.M(x, y).L(x, y + gap * 0.55)
                x += gap
            y += gap * 0.55
            row += 1
    elif kind == 'zigzag':
        y = y0
        while y < y1 + gap:
            P.M(x0 - gap, y)
            x = x0 - gap
            up = True
            while x < x1 + gap:
                x += gap * 0.5
                P.L(x, y - gap * 0.3 if up else y + gap * 0.3)
                up = not up
            y += gap * 0.9
    elif kind == 'stars':
        row = 0
        y = y0 + gap / 2
        while y < y1:
            x = x0 + (gap / 2 if row % 2 else 0) + gap / 2
            while x < x1:
                r = gap * 0.22
                P.M(x - r, y).L(x + r, y).M(x, y - r).L(x, y + r)
                x += gap
            y += gap
            row += 1
    elif kind == 'leaves':
        row = 0
        y = y0
        while y < y1 + gap:
            x = x0 + (gap * 0.5 if row % 2 else 0)
            while x < x1 + gap:
                P.M(x, y + gap * 0.3).C(x - gap * 0.22, y, x - gap * 0.1, y - gap * 0.3, x, y - gap * 0.4).C(x + gap * 0.1, y - gap * 0.3, x + gap * 0.22, y, x, y + gap * 0.3)
                x += gap
            y += gap * 0.7
            row += 1
    elif kind == 'swirls':
        row = 0
        y = y0 + gap / 2
        while y < y1:
            x = x0 + (gap / 2 if row % 2 else 0) + gap / 2
            while x < x1:
                pts = spiral_pts(x, y, 0.5, gap * 0.36, 1.5, a0=0.4 * row, n=14)
                P = P + curve(pts)
                x += gap
            y += gap * 0.95
            row += 1
    elif kind == 'diamonds':
        row = 0
        y = y0
        while y < y1 + gap:
            x = x0 + (gap / 2 if row % 2 else 0)
            while x < x1 + gap:
                r = gap * 0.36
                P.M(x, y - r).L(x + r, y).L(x, y + r).L(x - r, y).Z()
                x += gap
            y += gap * 0.5
            row += 1
    elif kind == 'petals':
        row = 0
        y = y0
        while y < y1 + gap:
            x = x0 + (gap / 2 if row % 2 else 0)
            while x < x1 + gap:
                P.M(x - gap * 0.4, y).C(x - gap * 0.4, y - gap * 0.5, x + gap * 0.4, y - gap * 0.5, x + gap * 0.4, y)
                P.M(x, y - gap * 0.3).L(x, y - gap * 0.05)
                x += gap
            y += gap * 0.55
            row += 1
    else:
        raise ValueError(kind)
    ink.clip_begin(region)
    with ink.fig(0, 0, 1.0, outline=False) as g:
        g.line(P, w=w or ink.dw * 1.0)
    ink.clip_end()


def shape_fill(ink, path, kind, gap=18, c='#fff', ang=0, w=None, outline=True, box=None):
    """draw path as a white shape and fill it with a pattern (one call for the usual case)"""
    with ink.fig(0, 0, 1.0, outline=outline) as g:
        g.part(path, c=c)
    fill(ink, path, kind, gap, w, ang, box=box)
    with ink.fig(0, 0, 1.0, outline=False) as g:
        g.line(path, w=ink.iw)


# ------------------------------------------------------------------ borders
def _rr_points(x, y, w, h, r, step):
    """points along a rounded rectangle, clockwise from the top middle, with the direction angle"""
    pts = []
    per = []
    segs = [('L', (x + w / 2, y), (x + w - r, y)), ('A', (x + w - r, y + r), -90, 0), ('L', (x + w, y + r), (x + w, y + h - r)), ('A', (x + w - r, y + h - r), 0, 90),
            ('L', (x + w - r, y + h), (x + r, y + h)), ('A', (x + r, y + h - r), 90, 180), ('L', (x, y + h - r), (x, y + r)), ('A', (x + r, y + r), 180, 270),
            ('L', (x + r, y), (x + w / 2, y))]
    out = []
    for s in segs:
        if s[0] == 'L':
            (ax, ay), (bx, by) = s[1], s[2]
            L = math.hypot(bx - ax, by - ay)
            ang = math.degrees(math.atan2(by - ay, bx - ax))
            out.append(('L', ax, ay, bx, by, L, ang))
        else:
            (cx, cy), a0, a1 = s[1], s[2], s[3]
            out.append(('A', cx, cy, r, a0, a1, r * math.radians(a1 - a0)))
    total = sum(o[5] if o[0] == 'L' else o[6] for o in out)
    n = max(8, int(round(total / step)))
    d = total / n
    res = []
    for i in range(n):
        t = i * d
        acc = 0
        for o in out:
            ln = o[5] if o[0] == 'L' else o[6]
            if t <= acc + ln + 1e-6:
                u = (t - acc) / ln if ln else 0
                if o[0] == 'L':
                    res.append((o[1] + (o[3] - o[1]) * u, o[2] + (o[4] - o[2]) * u, o[6]))
                else:
                    a = math.radians(o[4] + (o[5 - 1 + 0] if False else (o[5] if False else 0)))
                    a = math.radians(o[4] + (o[5] - o[4]) * u)
                    res.append((o[1] + math.cos(a) * o[3], o[2] + math.sin(a) * o[3], math.degrees(a) + 90))
                break
            acc += ln
    return res


def _motif(kind, s):
    """a small motif centered at the origin, pointing along +x (returns a Path)"""
    if kind == 'leaf':
        return Path().M(-s, 0).C(-s * 0.4, -s * 0.8, s * 0.4, -s * 0.8, s, 0).C(s * 0.4, s * 0.8, -s * 0.4, s * 0.8, -s, 0).Z()
    if kind == 'dot':
        return circ(0, 0, s * 0.45)
    if kind == 'scallop':
        return Path().M(-s, s * 0.3).C(-s, -s * 0.9, s, -s * 0.9, s, s * 0.3)
    if kind == 'star':
        return sparkle4_path(s)
    if kind == 'diamond':
        return rpoly([(-s, 0), (0, -s * 0.7), (s, 0), (0, s * 0.7)], s * 0.12)
    if kind == 'heart':
        return heart_path(0, 0, s * 0.7)
    if kind == 'wave':
        return Path().M(-s, 0).C(-s * 0.5, -s * 0.9, 0, -s * 0.9, 0, 0).C(0, s * 0.9, s * 0.5, s * 0.9, s, 0)
    if kind == 'petal':
        return Path().M(-s * 0.6, 0).C(-s * 0.2, -s, s * 0.6, -s * 0.6, s * 0.9, 0).C(s * 0.6, s * 0.6, -s * 0.2, s, -s * 0.6, 0).Z()
    if kind == 'ring':
        return circ(0, 0, s * 0.6)
    raise ValueError(kind)


def sparkle4_path(r, w=0.3):
    k = r * w
    P = Path().M(0, -r)
    P.C(k * 0.3, -k, k, -k * 0.3, r, 0).C(k, k * 0.3, k * 0.3, k, 0, r).C(-k * 0.3, k, -k, k * 0.3, -r, 0).C(-k, -k * 0.3, -k * 0.3, -k, 0, -r).Z()
    return P


def border(ink, style='leaf', band=30, step=26, r=44, closed=True, rect=None):
    """an ornamental frame: an outer and an inner line with a band of repeated motifs between them. Returns the inner box."""
    x, y, w, h = rect or FR
    ow = ink.ow
    with ink.fig(0, 0, outline=False) as g:
        g.line(rrect(x, y, w, h, r), w=ink.ow * 1.0)
        g.line(rrect(x + band, y + band, w - 2 * band, h - 2 * band, max(r - band, 8)), w=ink.ow * 0.8)
    pts = _rr_points(x + band / 2, y + band / 2, w - band, h - band, max(r - band / 2, 10), step)
    kinds = style if isinstance(style, (list, tuple)) else (style,)
    for i, (px, py, ang) in enumerate(pts):
        k = kinds[i % len(kinds)]
        m = _motif(k, band * 0.30)
        with ink.fig(px, py, 1.0, False, ang, outline=False) as g:
            g.part(m, w=ink.dw * 0.8) if k in ('leaf', 'diamond', 'heart', 'petal', 'ring', 'star', 'dot') else g.line(m, w=ink.dw * 0.85)
    # corner rosettes
    for (cx, cy) in ((x + band / 2 + 10, y + band / 2 + 10), (x + w - band / 2 - 10, y + band / 2 + 10), (x + band / 2 + 10, y + h - band / 2 - 10), (x + w - band / 2 - 10, y + h - band / 2 - 10)):
        pass
    return (x + band, y + band, x + w - band, y + h - band)


def mandala(ink, cx, cy, r, rings=4, petals=12, seed=0, lvl=1):
    """a round mandala: concentric rings of petals, scallops, dots and a flower middle, all open cells"""
    with ink.fig(cx, cy, 1.0, outline=False) as g:
        g.line(circ(0, 0, r), w=ink.ow * 0.7)
        rad = r
        for k in range(rings):
            n = petals + k * 2
            ro = rad
            ri = rad - r * 0.2
            kind = k % 4
            for i in range(n):
                a = i * TAU / n
                ca, sa = math.cos(a), math.sin(a)
                da = TAU / n
                if kind == 0:   # pointed petals
                    P = Path().M(math.cos(a - da * 0.5) * ri, math.sin(a - da * 0.5) * ri)
                    P.C(math.cos(a - da * 0.55) * (ri + ro) / 2, math.sin(a - da * 0.55) * (ri + ro) / 2, ca * ro * 0.98, sa * ro * 0.98, ca * ro, sa * ro)
                    P.C(ca * ro * 0.98, sa * ro * 0.98, math.cos(a + da * 0.55) * (ri + ro) / 2, math.sin(a + da * 0.55) * (ri + ro) / 2, math.cos(a + da * 0.5) * ri, math.sin(a + da * 0.5) * ri)
                    g.line(P, w=ink.dw * 0.85)
                elif kind == 1:  # scallops
                    P = Path().M(math.cos(a - da * 0.5) * ro, math.sin(a - da * 0.5) * ro)
                    mid = (ro + ri) / 2
                    P.C(math.cos(a - da * 0.5) * ri, math.sin(a - da * 0.5) * ri, math.cos(a + da * 0.5) * ri, math.sin(a + da * 0.5) * ri, math.cos(a + da * 0.5) * ro, math.sin(a + da * 0.5) * ro)
                    g.line(P, w=ink.dw * 0.85)
                elif kind == 2:  # dots
                    g.part(circ(ca * (ro + ri) / 2, sa * (ro + ri) / 2, r * 0.025 + 1), w=ink.dw * 0.8)
                else:            # spokes
                    g.line(Path().M(ca * ri, sa * ri).L(ca * ro, sa * ro), w=ink.dw * 0.8)
            g.line(circ(0, 0, ri), w=ink.dw * 0.9)
            rad = ri
        # the flower in the middle
        for i in range(8):
            a = i * TAU / 8
            g.part(ell(math.cos(a) * rad * 0.5, math.sin(a) * rad * 0.5, rad * 0.35, rad * 0.16, math.degrees(a)), w=ink.dw * 0.9)
        g.part(circ(0, 0, rad * 0.22), w=ink.dw * 0.9)


# ---------------------------------------------------------------- the ornate frame (owner, Dec 2026: "the coloring books quality
# needs to look more like this", a richly inked page in a bold frame with scrolled corners and medallions)
def _spiral(x, y, ang, r0, turns=1.15, sgn=1, n=28):
    """a scroll: a line that sweeps out from (x, y) along 'ang' and curls into a spiral of radius r0 (a Path, open)"""
    P = Path()
    pts = []
    for i in range(n + 1):
        t = i / n
        a = ang + sgn * t * turns * math.tau
        r = r0 * (1 - 0.82 * t)
        cx, cy = x + math.cos(ang + sgn * math.pi / 2) * r0, y + math.sin(ang + sgn * math.pi / 2) * r0
        pts.append((cx + math.cos(a - sgn * math.pi / 2) * r, cy + math.sin(a - sgn * math.pi / 2) * r))
    P.M(*pts[0])
    for i in range(1, len(pts) - 1, 2):
        P.Q(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
    return P


def _paw_print(g, cx, cy, s, w):
    g.part(Path().M(cx - 9 * s, cy + 6 * s).C(cx - 10 * s, cy - 4 * s, cx + 10 * s, cy - 4 * s, cx + 9 * s, cy + 6 * s)
           .C(cx + 8 * s, cy + 12 * s, cx - 8 * s, cy + 12 * s, cx - 9 * s, cy + 6 * s).Z(), w=w)
    for (a, b) in ((-11, -6), (-4, -13), (4, -13), (11, -6)):
        g.part(ell(cx + a * s, cy + b * s, 3.4 * s, 4.4 * s), w=w)


def ornate(ink, rect, band=30, r=16, crest='heart'):
    """a bold, hand-inked frame: a heavy outer rule, a running vine with leaves in the band, scrolled corners with a paw-print
    medallion, a crest at the top and a paw medallion at the foot, small scroll pairs half way down each side. Drawn last,
    over the picture's edge. Returns the inner box."""
    x, y, w, h = rect
    x1, y1 = x + w, y + h
    ow, dw = ink.ow, ink.dw
    with ink.fig(0, 0, outline=False) as g:
        g.line(rrect(x - 4, y - 4, w + 8, h + 8, r + 4), w=ow * 1.9)          # the heavy outer rule
        g.line(rrect(x + 5, y + 5, w - 10, h - 10, r), w=dw * 0.9)
        g.line(rrect(x + band, y + band, w - 2 * band, h - 2 * band, max(r - 8, 6)), w=ow * 1.1)
    # the vine along the band, between the corner and middle ornaments
    cy_band = band / 2 + 2.5
    def vine(ax, ay, bx, by, seed):
        L = math.hypot(bx - ax, by - ay); ux, uy = (bx - ax) / L, (by - ay) / L; nx, ny = -uy, ux
        n = max(2, int(L / 46))
        with ink.fig(0, 0, outline=False) as g:
            P = Path().M(ax, ay)
            for i in range(n):
                s0, s1 = i / n, (i + 1) / n
                sg = 1 if i % 2 == 0 else -1
                c1 = (ax + ux * L * (s0 + 0.33 / n) + nx * 7 * sg, ay + uy * L * (s0 + 0.33 / n) + ny * 7 * sg)
                c2 = (ax + ux * L * (s0 + 0.66 / n) + nx * 7 * sg, ay + uy * L * (s0 + 0.66 / n) + ny * 7 * sg)
                P.C(c1[0], c1[1], c2[0], c2[1], ax + ux * L * s1, ay + uy * L * s1)
            g.line(P, w=dw * 0.95)
            for i in range(n):
                sg = 1 if i % 2 == 0 else -1
                t = (i + 0.5) / n
                px, py = ax + ux * L * t + nx * 5.5 * sg, ay + uy * L * t + ny * 5.5 * sg
                a = math.degrees(math.atan2(uy, ux)) + (-38 if sg > 0 else 38)
                lf = g.view(px + nx * 3 * sg, py + ny * 3 * sg, 1.0, False, a + (0 if sg > 0 else 180) * 0)
                lf.part(Path().M(0, 0).C(4, -5, 11, -5, 14, 0).C(11, 5, 4, 5, 0, 0).Z(), w=dw * 0.8)
                lf.line(Path().M(1.5, 0).L(11, 0), w=dw * 0.6)
                if i % 3 == 1:
                    g.part(circ(ax + ux * L * (i + 1) / n, ay + uy * L * (i + 1) / n, 2.6), w=dw * 0.8)
    m = 80   # room left for the corner medallions and their scrolls
    mx, my = x + w / 2, y + h / 2
    for (ax, ay, bx, by) in ((x + m, y + cy_band, mx - 58, y + cy_band), (mx + 58, y + cy_band, x1 - m, y + cy_band),
                             (x + m, y1 - cy_band, mx - 58, y1 - cy_band), (mx + 58, y1 - cy_band, x1 - m, y1 - cy_band),
                             (x + cy_band, y + m, x + cy_band, my - 44), (x + cy_band, my + 44, x + cy_band, y1 - m),
                             (x1 - cy_band, y + m, x1 - cy_band, my - 44), (x1 - cy_band, my + 44, x1 - cy_band, y1 - m)):
        vine(ax, ay, bx, by, 0)
    # the corners: scrolls sweeping in along both edges, and a round medallion with a paw print
    for (cx, cy, sx, sy) in ((x, y, 1, 1), (x1, y, -1, 1), (x, y1, 1, -1), (x1, y1, -1, -1)):
        ox, oy = cx + sx * 20, cy + sy * 20
        with ink.fig(0, 0) as g:
            # scrolls in the band, sweeping out of the medallion along both edges
            bx, by = x if sx > 0 else x1, y if sy > 0 else y1
            for horiz in (True, False):
                # a long lead out of the medallion, then a C-scroll curling back toward it, with a leaf in its crook
                if horiz:
                    p0 = (ox + sx * 26, by + sy * 21); p1 = (ox + sx * 66, by + sy * 7)
                    ang = 0 if sx > 0 else math.pi; sg = sx * sy
                else:
                    p0 = (bx + sx * 21, oy + sy * 26); p1 = (bx + sx * 7, oy + sy * 66)
                    ang = math.pi / 2 if sy > 0 else -math.pi / 2; sg = -sx * sy
                g.line(Path().M(*p0).Q((p0[0] + p1[0]) / 2, p0[1] if horiz else (p0[1] + p1[1]) / 2, *p1) if False else
                       Path().M(*p0).C(p0[0] + (p1[0] - p0[0]) * 0.5, p0[1], p1[0] - (p1[0] - p0[0]) * 0.3, p1[1], p1[0], p1[1]) if horiz else
                       Path().M(*p0).C(p0[0], p0[1] + (p1[1] - p0[1]) * 0.5, p1[0], p1[1] - (p1[1] - p0[1]) * 0.3, p1[0], p1[1]), w=ow * 0.85)
                g.line(_spiral(p1[0], p1[1], ang, 7.5, 1.6, sgn=sg, n=40), w=ow * 0.85)
            g.part(circ(ox, oy, 27), w=ow * 1.15)
            g.part(circ(ox, oy, 21), w=dw * 0.8)
            _paw_print(g, ox, oy + 2, 0.92, dw * 0.85)
    # the crest at the top: a heart in a scalloped shield with scroll wings; at the foot, a paw medallion with wings
    for (cx, cy, up) in ((mx, y + band / 2, True), (mx, y1 - band / 2, False)):
        sy = 1 if up else -1
        with ink.fig(0, 0) as g:
            for sx in (-1, 1):
                g.line(_spiral(cx + sx * 34, cy + sy * 4, math.atan2(-0.25 * sy, sx), 9, 1.15, sgn=-sx * sy), w=ow * 0.95)
                g.part(Path().M(cx + sx * 24, cy - 8).Q(cx + sx * 52, cy - 14 * sy * 0 - 2, cx + sx * 50, cy + 10).Q(cx + sx * 36, cy + 4, cx + sx * 24, cy + 8).Z(), w=dw * 0.85)
            P = Path()
            nsc = 12
            for i in range(nsc):
                a0, a1 = i * math.tau / nsc, (i + 1) * math.tau / nsc
                am = (a0 + a1) / 2
                if i == 0:
                    P.M(cx + 30 * math.cos(a0), cy + 26 * math.sin(a0))
                P.Q(cx + 36 * math.cos(am), cy + 31 * math.sin(am), cx + 30 * math.cos(a1), cy + 26 * math.sin(a1))
            g.part(P.Z(), w=ow * 1.1)
            g.part(ell(cx, cy, 22, 18), w=dw * 0.8)
            if up and crest == 'heart':
                g.part(heart_path(cx, cy + 1, 11), w=dw * 0.95)
                g.part(heart_path(cx, cy + 1, 6), w=dw * 0.7)
            else:
                _paw_print(g, cx, cy + 2, 0.78, dw * 0.85)
    # half way down each side: a diamond with two small scrolls
    for (cx, sx) in ((x + band / 2, 1), (x1 - band / 2, -1)):
        cy = my
        with ink.fig(0, 0) as g:
            for sy in (-1, 1):
                g.line(_spiral(cx + 2 * sx, cy + sy * 24, math.atan2(sy, 0), 8, 1.1, sgn=sx * sy), w=dw * 1.0)
            g.part(rpoly([(cx, cy - 22), (cx + 15, cy), (cx, cy + 22), (cx - 15, cy)], 3), w=ow * 1.0)
            g.part(rpoly([(cx, cy - 12), (cx + 8, cy), (cx, cy + 12), (cx - 8, cy)], 2), w=dw * 0.8)
    return (x + band, y + band, x1 - band, y1 - band)
