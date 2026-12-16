# -*- coding: utf-8 -*-
from __future__ import print_function

import numpy as np


def greedy(grid, min_area=2):
    h, w = grid.shape
    used = np.zeros_like(grid, dtype=bool)
    rects = []
    g = np.asarray(grid, dtype=bool)
    for y in range(h):
        row = g[y]
        for x in range(w):
            if not row[x] or used[y, x]:
                continue
            x2 = x + 1
            while x2 < w and row[x2] and not used[y, x2]:
                x2 += 1
            y2 = y + 1
            while y2 < h and (not used[y2, x:x2].any()) and g[y2, x:x2].all():
                y2 += 1
            used[y:y2, x:x2] = True
            if (x2 - x) * (y2 - y) >= min_area:
                rects.append((x, y, x2 - x, y2 - y))
    return rects


def labeled_greedy(mask, min_area=2):
    from scipy import ndimage as ndi

    lab, n = ndi.label(mask)
    out = []
    for i in range(1, n + 1):
        sl = lab == i
        if int(sl.sum()) < min_area:
            continue
        out.extend(greedy(sl, min_area))
    return out
