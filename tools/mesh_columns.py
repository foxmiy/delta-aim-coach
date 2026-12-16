# -*- coding: utf-8 -*-
"""Solid-column classification, with floor elevations separate from obstacles."""
from collections import deque

import numpy as np

import mesh_raster


def merge_intervals(intervals):
    out = []
    for lo, hi in sorted(intervals):
        if out and lo <= out[-1][1] + 1e-5:
            out[-1] = (out[-1][0], max(hi, out[-1][1]))
        else:
            out.append((lo, hi))
    return out


def classify(parts, ox, oy, cell, cols, rows, z_floor, scale):
    per_part = []
    base = [[] for _ in range(rows * cols)]
    union = [[] for _ in range(rows * cols)]
    shell = [[] for _ in range(rows * cols)]
    for part in parts:
        f, z, n, _ = mesh_raster.raster_hits(part['verts'], part['tris'], ox, oy, cell, cols, rows)
        columns = mesh_raster.solid_columns(f, z, n, rows, cols)
        if part.get('zRangeMm') is not None:
            low, high = part['zRangeMm']
            columns = [[(max(lo, low), min(hi, high)) for lo, hi in iv
                        if min(hi, high) > max(lo, low) + 1e-5] for iv in columns]
        per_part.append(columns)
        structural = part.get('role', 'structure' if part['objectid'] in (4, 23, 19) else 'contents') == 'structure'
        for i, iv in enumerate(columns):
            union[i].extend(iv)
            if structural:
                shell[i].extend(iv)
                base[i].extend((lo, hi) for lo, hi in iv if lo <= z_floor + .1)

    # Follow connected source floor surfaces, including the measured 0.8mm
    # stair risers. Do not flatten broad decks or borrow adjacent wall heights.
    candidate = np.full(rows * cols, np.nan)
    for i, iv in enumerate(base):
        if iv:
            candidate[i] = max(hi for lo, hi in iv)
    ground = np.full(rows * cols, np.nan)
    levels = [z_floor] + [z for p in parts for z in p.get('floorLevels', [])]
    seed_mask = np.zeros(rows * cols, bool)
    for level in levels:
        seed_mask |= np.isfinite(candidate) & (np.abs(candidate - level) < .08)
    seeds = np.flatnonzero(seed_mask)
    queue = deque(seeds.tolist())
    ground[seeds] = candidate[seeds]
    while queue:
        i = queue.popleft()
        r, c = divmod(i, cols)
        for j in (i - cols if r else -1, i + cols if r + 1 < rows else -1,
                  i - 1 if c else -1, i + 1 if c + 1 < cols else -1):
            if j < 0 or np.isfinite(ground[j]) or not np.isfinite(candidate[j]):
                continue
            if abs(candidate[j] - candidate[i]) <= .85:
                ground[j] = candidate[j]
                queue.append(j)

    # Printed stair treads can be suspended above the base slab. A tread is
    # terrain only when reached by a real <=0.85mm step and it has body clearance;
    # otherwise retain it as an overhead obstacle, not a floor guessed by area.
    body = 1.74 / scale
    def clear_at(i, floor):
        return not any(hi > floor + .04 and lo < floor + body for lo, hi in union[i])
    queue = deque(np.flatnonzero(np.isfinite(ground)).tolist())
    while queue:
        i = queue.popleft()
        r, c = divmod(i, cols)
        for j in (i - cols if r else -1, i + cols if r + 1 < rows else -1,
                  i - 1 if c else -1, i + 1 if c + 1 < cols else -1):
            if j < 0 or (np.isfinite(ground[j]) and clear_at(j, ground[j])):
                continue
            options = [hi for lo, hi in shell[j] if abs(hi - ground[i]) <= .85
                       and (not np.isfinite(ground[j]) or hi > ground[j] + .04) and clear_at(j, hi)]
            if options:
                ground[j] = min(options)
                queue.append(j)

    intervals = []
    cls = np.zeros(rows * cols, np.uint8)
    for i, iv in enumerate(union):
        floor = ground[i] if np.isfinite(ground[i]) else z_floor
        obs = merge_intervals([(max(lo, floor), hi) for lo, hi in iv if hi > floor + .04])
        intervals.append(obs)
        if np.isfinite(ground[i]):
            cls[i] = 1
        if obs:
            foot = any(lo < floor + .35 / scale for lo, hi in obs)
            if foot:
                # Structural vs inserted furniture comes from the source part,
                # not horizontal size or a synthetic footprint boundary ring.
                structural = any(hi > floor + .04 and lo < floor + .35 / scale for lo, hi in shell[i])
                cls[i] = 2 if structural else 3
            elif not cls[i]:
                cls[i] = 2
    return cls.reshape(rows, cols), ground.reshape(rows, cols), intervals, per_part


def source_intervals_at(parts, x, y):
    """Independent scalar Moller-style vertical intersection, no grid raster.

    Solve each source triangle's plane at (x,y), then use an ascending winding
    sweep per component and union components. Normals are reflected by view Y.
    """
    solids = []
    for p in parts:
        if '_qa_triangles' not in p:
            v, t = p['verts'], p['tris']
            a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
            u, w = b - a, c - a
            den = u[:, 0] * w[:, 1] - u[:, 1] * w[:, 0]
            bounds = (np.minimum.reduce([a[:, 0], b[:, 0], c[:, 0]]),
                      np.maximum.reduce([a[:, 0], b[:, 0], c[:, 0]]),
                      np.minimum.reduce([a[:, 1], b[:, 1], c[:, 1]]),
                      np.maximum.reduce([a[:, 1], b[:, 1], c[:, 1]]))
            p['_qa_triangles'] = a, u, w, den, bounds
        a, u, w, den, bounds = p['_qa_triangles']
        good = np.abs(den) > 1e-12
        idx = np.flatnonzero(good & (bounds[0] <= x) & (bounds[1] >= x)
                                 & (bounds[2] <= y) & (bounds[3] >= y))
        if not len(idx):
            continue
        aa, uu, ww, dd = a[idx], u[idx], w[idx], den[idx]
        beta = ((x - aa[:, 0]) * ww[:, 1] - (y - aa[:, 1]) * ww[:, 0]) / dd
        gamma = (uu[:, 0] * (y - aa[:, 1]) - uu[:, 1] * (x - aa[:, 0])) / dd
        inside = (beta >= -1e-8) & (gamma >= -1e-8) & (beta + gamma <= 1 + 1e-8)
        zz = (aa[:, 2] + beta * uu[:, 2] + gamma * ww[:, 2])[inside]
        signs = np.sign(dd[inside])
        events = sorted(set((round(float(z), 6), int(sign)) for z, sign in zip(zz, signs)))
        depth, lo = 0, None
        part_solids = []
        for z, sign in events:
            prev = depth
            depth = max(0, depth + sign)
            if not prev and depth:
                lo = z
            if prev and not depth and lo is not None and z > lo + 1e-6:
                part_solids.append((lo, z))
                lo = None
        if p.get('zRangeMm') is not None:
            low, high = p['zRangeMm']
            part_solids = [(max(lo, low), min(hi, high)) for lo, hi in part_solids
                           if min(hi, high) > max(lo, low) + 1e-5]
        solids.extend(part_solids)
    return merge_intervals(solids)
