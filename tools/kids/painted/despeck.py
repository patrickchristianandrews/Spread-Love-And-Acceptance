#!/usr/bin/env python3
"""despeck.py: clears small specks that sit apart from the painted pup (a scrap of a neighboring frame from the sprite
sheet; every lying pose had one floating above the back). Keeps every piece of the drawing that is at least 2% of
the largest piece (the pup, and an outfit item such as a bow that sits just off the head). Run after render.js:
    python3 tools/kids/painted/despeck.py"""
import glob
import os
import numpy as np
from PIL import Image
from collections import deque



def label(m):
    """4-connected pieces of a boolean grid: (labels, count)"""
    lab = np.zeros(m.shape, np.int32)
    k = 0
    H, W = m.shape
    for y0, x0 in zip(*np.nonzero(m)):
        if lab[y0, x0]:
            continue
        k += 1
        lab[y0, x0] = k
        q = deque([(y0, x0)])
        while q:
            y, x = q.popleft()
            for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = k
                    q.append((yy, xx))
    return lab, k


B = 4   # work on 4x4 blocks: a block counts if any pixel in it is drawn, so pieces a few pixels apart count as one
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'png')
n = 0
for f in sorted(glob.glob(os.path.join(D, '*.png'))):
    a = np.array(Image.open(f).convert('RGBA'))
    solid = a[:, :, 3] > 8
    H, W = solid.shape
    h, w = -(-H // B), -(-W // B)
    pad = np.zeros((h * B, w * B), bool)
    pad[:H, :W] = solid
    blocks = pad.reshape(h, B, w, B).sum(axis=(1, 3))
    lab, k = label(blocks > 0)
    if k < 2:
        continue
    sizes = np.bincount(lab.ravel(), weights=blocks.ravel(), minlength=k + 1)[1:]
    drop = [i + 1 for i, s in enumerate(sizes) if s < 0.02 * sizes.max()]
    if not drop:
        continue
    gone, keep = np.isin(lab, drop), (lab > 0) & ~np.isin(lab, drop)
    for _ in range(3):   # and the faint haze round each speck, a few blocks out, never touching a kept piece
        g = gone.copy()
        g[1:] |= gone[:-1]; g[:-1] |= gone[1:]; g[:, 1:] |= gone[:, :-1]; g[:, :-1] |= gone[:, 1:]
        gone = g & ~keep
    full = np.kron(gone, np.ones((B, B), bool))[:H, :W]
    a[full, 3] = 0
    Image.fromarray(a, 'RGBA').save(f, optimize=True)
    n += 1
    print(os.path.basename(f), 'removed', len(drop), 'speck(s),', int(sum(sizes[i - 1] for i in drop)), 'px')
print('despecked', n, 'images')
