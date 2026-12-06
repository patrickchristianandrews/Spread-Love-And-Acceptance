#!/usr/bin/env python3
"""ac_pups.py: the pages where Tidbit and Sugarfoot appear (adultcolor29): a hammock inside a mandala, and peeking from a flower field.
The pups are the exact kids-book drawings (tools/kids/cast.py) drawn at an elegant small scale with a finer pen."""
import math
from ac_core import *
from ac_props import cloud, sparkle, round_tree, pup_ink
from ac_botan import stem, bez_pt, bez_tan, daisy, poppy, cosmos, tulip, bellflower, grass, butterfly, draw_leaf, lavender, bee
from ac_mandala import band_petals, band_scallop, band_round, circ_ring, dots, ring_at, m_petal, m_drop_out, corner_set, disk, flower
from ac_scenes1 import draw_pup
import cast
cast.OPEN_EYES = True  # owner, Oct 31 2026: both eyes open in the coloring books


def m_hammock(pg):
    """two pups asleep in a hammock between two trees, in the middle of a mandala"""
    cx, cy = CX, CY
    circ_ring(pg, cx, cy, 334, W1)
    dots(pg, cx, cy, 320, 84, 0, 1.6)
    circ_ring(pg, cx, cy, 306, W2)
    band_scallop(pg, cx, cy, 276, 306, 32, PI / 32, dot=True)
    from ac_mandala import band_tri
    band_tri(pg, cx, cy, 258, 276, 64, 0)
    R = 258
    disk_p = circ(cx, cy, R)
    pg.shape(disk_p, W2)
    pg.clip(disk_p)
    cloud(pg, cx - 60, cy - 190, 130, 50)
    cloud(pg, cx + 110, cy - 130, 90, 36)
    for sg in (-1, 1):
        x = cx + sg * 196
        pg.shape(ribbon([(x + sg * 6, cy + 270), (x, cy + 110), (x - sg * 4, cy), (x - sg * 10, cy - 100)], 38, 24, n=14), W2)
        pg.line(Path().M(x - 8, cy + 150).C(x - 3, cy + 100, x - 8, cy + 50, x - 3, cy + 8), W3)
        pg.line(Path().M(x + 10, cy + 190).C(x + 6, cy + 140, x + 10, cy + 100, x + 6, cy + 70), W3)
        cs = [(x - sg * 6, cy - 140, 58), (x - sg * 52, cy - 112, 42), (x + sg * 44, cy - 118, 44), (x - sg * 8, cy - 186, 42)]
        pg.union_circles(cs, W2)
        for (dx, dy) in ((-16, -118), (20, -136), (-36, -96), (10, -176), (34, -100), (-6, -150)):
            pg.line(curve([(x - sg * 6 + dx - 11, cy + dy + 6), (x - sg * 6 + dx, cy + dy - 4), (x - sg * 6 + dx + 11, cy + dy + 6)]), W3)
    lx, rx = cx - 190, cx + 190
    top_y = cy - 14
    sag = 118
    ytop = top_y + sag * 0.96
    # asleep in the hammock: their heads and paws over the cloth's edge (the cloth, drawn next, hides the rest)
    # (the cloth's top edge is higher out at the pups than in the middle: set them on it there, so it never crosses a face)
    yp = top_y + sag * 0.80 + 14
    draw_pup(pg, cast.pup_peek, 'sugarfoot', cx - 78, yp, 0.62, 'sleep', lvl=1, paws=True)
    draw_pup(pg, cast.pup_peek, 'tidbit', cx + 78, yp, 0.62, 'sleep', lvl=1, paws=True)
    cloth = Path().M(lx + 8, top_y + 6).C(lx + 80, top_y + sag * 1.55, rx - 80, top_y + sag * 1.55, rx - 8, top_y + 6).C(rx - 80, top_y + sag * 1.27, lx + 80, top_y + sag * 1.27, lx + 8, top_y + 6).Z()
    pg.shape(cloth, W2)
    pg.line(Path().M(lx + 22, top_y + 12).C(lx + 92, top_y + sag * 1.42, rx - 92, top_y + sag * 1.42, rx - 22, top_y + 12), W3, dash='1 9')
    for k in range(15):
        t = (k + 0.5) / 15
        x = lx + 8 + (rx - lx - 16) * t
        y = top_y + 6 + sag * (1.55 * 0.75 * 4 * t * (1 - t)) * 0.99 - 3
        pg.line(Path().M(x, y + 2).L(x + (t - 0.5) * 3, y + 15), W3)
    for sg in (-1, 1):
        x0 = cx + sg * 196
        pg.line(Path().M(x0 - sg * 6, top_y - 8).L(x0 - sg * 16, top_y + 6), W2)
        pg.circle(x0 - sg * 6, top_y - 12, 6, W2)
    pg.endclip()
    corner_set(pg, 'dots', 150)


def b_peek(pg):
    """Tidbit and Sugarfoot peeking out of a flower field: tall flowers behind, short ones in front"""
    gy = 1030
    # the far row: tall stems with big heads, drawn first
    tall = [(110, 330, 'bell', 40), (250, 250, 'lav', 0), (610, 270, 'lav', 0), (750, 340, 'bell', 40), (180, 470, 'daisy', 52), (680, 480, 'daisy', 52), (430, 190, 'tulip', 0)]
    for (x, y, kind, R) in tall:
        ctrl = [(x, gy), (x + (x - 430) * 0.06, gy - 240), (x - 14, y + 200), (x, y + (50 if kind == 'lav' else 20))]
        stem(pg, ctrl, 9, 5)
    for (x, y, kind, R) in tall:
        if kind == 'bell':
            bellflower(pg, x, y, R, 0.2)
        elif kind == 'lav':
            lavender(pg, x, y + 120, 120, -90, 9, 12)
        elif kind == 'daisy':
            daisy(pg, x, y, R, 0.2, 14)
        else:
            tulip(pg, x, y + 70, 86, 110)
    for (x, y, a, L) in ((140, 760, -100, 120), (730, 760, -80, 120), (300, 700, -120, 100), (570, 700, -60, 100)):
        draw_leaf(pg, x, y + 120, a, L, 26, 0.2, 3)
    # the pups
    draw_pup(pg, cast.pup_front, 'tidbit', 290, 905, 0.95, 'happy', lvl=1)
    draw_pup(pg, cast.pup_front, 'sugarfoot', 585, 910, 0.95, 'calm', lvl=1)
    # the near row: shorter flowers hide the pups' shoulders
    near = [(130, 880, 'poppy', 58), (290, 850, 'cosmos', 52), (430, 900, 'daisy', 54), (570, 850, 'poppy', 54), (740, 880, 'cosmos', 56), (210, 960, 'daisy', 42), (660, 960, 'daisy', 42)]
    for (x, y, kind, R) in near:
        stem(pg, [(x, gy), (x + 6, gy - 50), (x - 6, y + 70), (x, y)], 9, 6)
    for (x, y, kind, R) in near:
        draw_leaf(pg, x, y + 90, -60 - (x - 430) * 0.1, 66, 18, 0.2, 2)
        draw_leaf(pg, x, y + 100, -120 - (x - 430) * 0.1, 66, 18, -0.2, 2)
    for (x, y, kind, R) in near:
        if kind == 'poppy':
            poppy(pg, x, y, R, 0.3)
        elif kind == 'cosmos':
            cosmos(pg, x, y, R, 0.2)
        else:
            daisy(pg, x, y, R, 0.2, 12)
    grass(pg, FX + 12, FX + FW - 12, gy + 6, 24, 70, 15, 2.0)
    butterfly(pg, 600, 120, 58, 14)
    bee(pg, 240, 130, 36, -12)


def b_willow(pg):
    """Tidbit and Sugarfoot resting under a weeping willow beside a lily pond (review, Dec 2026: replaces "Peeking Out",
    which was too close to the Wildflower Meadow page)"""
    gy = 1030
    # sky: two clouds and a few birds, high and clear of the tree
    cloud(pg, 170, 120, 170, 64)
    cloud(pg, 690, 150, 200, 72)
    for (x, y) in ((560, 100), (600, 125), (520, 130)):
        pg.line(Path().M(x - 14, y).C(x - 8, y - 9, x - 3, y - 9, x, y).C(x + 3, y - 9, x + 8, y - 9, x + 14, y), W3)
    # far hills
    pg.shape(Path().M(FX, 700).C(200, 640, 330, 660, 450, 690).C(570, 650, 700, 640, FX + FW, 690).L(FX + FW, gy).L(FX, gy).Z(), W2)
    # the ground
    pg.shape(Path().M(FX, 820).C(220, 790, 420, 800, 560, 815).C(660, 800, 760, 795, FX + FW, 810).L(FX + FW, gy).L(FX, gy).Z(), W2)
    # the willow: a trunk that forks, a rounded crown, long strands hanging from it
    tx = 300
    pg.shape(Path().M(tx - 46, 850).C(tx - 30, 740, tx - 20, 600, tx - 60, 470).L(tx - 34, 462).C(tx - 4, 560, tx + 6, 520, tx + 18, 470)
             .L(tx + 44, 476).C(tx + 30, 560, tx + 30, 700, tx + 44, 850).Z(), W2)
    for (yy, x0, x1) in ((560, tx - 20, tx + 20), (680, tx - 24, tx + 22), (780, tx - 30, tx + 30)):
        pg.line(Path().M(x0, yy).C(x0 + 10, yy - 8, x1 - 10, yy + 8, x1, yy), W3)
    crown = [(tx - 150, 330, 92), (tx - 40, 270, 112), (tx + 90, 290, 104), (tx + 190, 350, 80), (tx - 210, 400, 64), (tx + 20, 380, 100)]
    pg.union_circles(crown, W2)
    # the strands: each a gentle curve with small leaves along it, ending well above the pups' heads
    for i, (sx, sy, ey, sway) in enumerate(((tx - 250, 410, 640, -10), (tx - 205, 440, 700, 6), (tx - 150, 450, 600, -6), (tx - 95, 460, 560, 8),
                                            (tx + 105, 450, 560, -8), (tx + 160, 440, 610, 6), (tx + 215, 420, 680, -6), (tx + 255, 390, 620, 10))):
        pts = [(sx, sy), (sx + sway, (sy + ey) / 2), (sx + sway * 0.4, ey)]
        pg.line(curve(pts), W3)
        n = int((ey - sy) / 34)
        for k in range(1, n + 1):
            t = k / (n + 1)
            x = sx + sway * (1 - abs(2 * t - 1)) * 0.9
            y = sy + (ey - sy) * t
            draw_leaf(pg, x, y, 100 if k % 2 else 80, 30, 9, 0.2 if k % 2 else -0.2, 0)
    # the pond, with lily pads and one flower
    pg.shape(ell(640, 905, 170, 52), W2)
    pg.line(Path().M(520, 905).C(580, 895, 660, 895, 740, 905), W3)
    for (x, y, r, a) in ((560, 915, 26, 20), (690, 892, 30, -30), (740, 925, 20, 60)):
        pg.shape(Path().M(x, y).L(*polar(r, math.radians(a), x, y)).A(r, r, 0, 1, 1, *polar(r, math.radians(a + 40), x, y)).Z() if hasattr(Path(), 'A')
                 else at(Path().M(0, 0).L(r, 0).C(r, r * 0.6, r * 0.6, r, 0, r).C(-r * 0.6, r, -r, r * 0.6, -r, 0).C(-r, -r * 0.6, -r * 0.6, -r, 0, -r).C(r * 0.4, -r, r * 0.8, -r * 0.7, r * 0.95, -r * 0.3).Z(), x, y, a, 1.0, sy=0.45), W3)
    daisy(pg, 640, 880, 20, 0.2, 10)
    # reeds by the pond
    for (x, h) in ((470, 120), (488, 150), (800 - 20, 130)):
        pg.line(curve([(x, 900), (x + 4, 900 - h / 2), (x - 2, 900 - h)]), W2)
        pg.shape(rrect(x - 7, 900 - h - 4, 14, 44, 7), W3)
    # the pups, sitting under the tree in its shade
    draw_pup(pg, cast.pup_front, 'tidbit', 190, 900, 0.95, 'happy', lvl=1)
    draw_pup(pg, cast.pup_front, 'sugarfoot', 400, 905, 0.95, 'calm', lvl=1)
    # flowers in the grass, clear of the pups and the pond
    for (x, y, R) in ((95, 985, 22), (300, 1000, 20), (520, 990, 22), (780, 1000, 22)):
        stem(pg, [(x, gy), (x + 3, gy - 14), (x - 3, y + 24), (x, y)], 6, 4)
        daisy(pg, x, y, R, 0.3, 10)
    grass(pg, FX + 12, FX + FW - 12, gy + 6, 24, 60, 15, 3.0)
    butterfly(pg, 720, 520, 56, 12)
    bee(pg, 590, 470, 40, -10)
