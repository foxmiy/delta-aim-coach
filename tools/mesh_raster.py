# -*- coding: utf-8 -*-
"""Exact XY triangle rasterization (barycentric at cell centers), not AABB fill."""
from __future__ import print_function

import numpy as np


def grid_from_bbox(xmin, xmax, ymin, ymax, cell, pad=1):
    xmin = float(xmin) - pad * cell
    ymin = float(ymin) - pad * cell
    xmax = float(xmax) + pad * cell
    ymax = float(ymax) + pad * cell
    cols = int(np.ceil((xmax - xmin) / cell))
    rows = int(np.ceil((ymax - ymin) / cell))
    return xmin, ymin, cols, rows


def _raster_one(cover, zmin, zmax, ax, ay, az, bx, by, bz, cx, cy, cz, origin_x, origin_y, cell, cols, rows):
    minx = ax if ax < bx else bx
    if cx < minx:
        minx = cx
    maxx = ax if ax > bx else bx
    if cx > maxx:
        maxx = cx
    miny = ay if ay < by else by
    if cy < miny:
        miny = cy
    maxy = ay if ay > by else by
    if cy > maxy:
        maxy = cy
    x0 = int(np.floor((minx - origin_x) / cell))
    x1 = int(np.floor((maxx - origin_x) / cell))
    y0 = int(np.floor((miny - origin_y) / cell))
    y1 = int(np.floor((maxy - origin_y) / cell))
    if x1 < 0 or y1 < 0 or x0 >= cols or y0 >= rows:
        return
    if x0 < 0:
        x0 = 0
    if y0 < 0:
        y0 = 0
    if x1 >= cols:
        x1 = cols - 1
    if y1 >= rows:
        y1 = rows - 1
    den = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if den == 0.0 or abs(den) < 1e-18:
        return
    v0x = cx - ax
    v0y = cy - ay
    v1x = bx - ax
    v1y = by - ay
    inv = 1.0 / den
    gy = y0
    while gy <= y1:
        py = origin_y + (gy + 0.5) * cell
        v2y = py - ay
        gx = x0
        while gx <= x1:
            px = origin_x + (gx + 0.5) * cell
            v2x = px - ax
            w_c = (v1x * v2y - v2x * v1y) * inv
            w_b = (v2x * v0y - v0x * v2y) * inv
            w_a = 1.0 - w_b - w_c
            if w_a >= -1e-8 and w_b >= -1e-8 and w_c >= -1e-8:
                z = w_a * az + w_b * bz + w_c * cz
                cover[gy, gx] = True
                if z < zmin[gy, gx]:
                    zmin[gy, gx] = z
                if z > zmax[gy, gx]:
                    zmax[gy, gx] = z
            gx += 1
        gy += 1


def raster_height(verts, tris, origin_x, origin_y, cell, cols, rows):
    """Project triangles onto XY. Cell center inside triangle updates min/max Z."""
    cover = np.zeros((rows, cols), dtype=bool)
    zmin = np.full((rows, cols), np.inf, dtype=np.float64)
    zmax = np.full((rows, cols), -np.inf, dtype=np.float64)
    if len(tris) == 0:
        return cover, zmin, zmax
    V = np.asarray(verts, dtype=np.float64)
    T = np.asarray(tris, dtype=np.int32)
    a = V[T[:, 0]]
    b = V[T[:, 1]]
    c = V[T[:, 2]]
    area2 = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
    keep = np.abs(area2) > 1e-18
    a = a[keep]
    b = b[keep]
    c = c[keep]
    area2 = area2[keep]
    n = len(a)
    # numpy inner for larger bboxes; scalar for tiny ones
    minx = np.minimum(np.minimum(a[:, 0], b[:, 0]), c[:, 0])
    maxx = np.maximum(np.maximum(a[:, 0], b[:, 0]), c[:, 0])
    miny = np.minimum(np.minimum(a[:, 1], b[:, 1]), c[:, 1])
    maxy = np.maximum(np.maximum(a[:, 1], b[:, 1]), c[:, 1])
    ix0 = np.floor((minx - origin_x) / cell).astype(np.int32)
    ix1 = np.floor((maxx - origin_x) / cell).astype(np.int32)
    iy0 = np.floor((miny - origin_y) / cell).astype(np.int32)
    iy1 = np.floor((maxy - origin_y) / cell).astype(np.int32)
    span = (ix1 - ix0 + 1) * (iy1 - iy0 + 1)
    for i in range(n):
        x0 = int(ix0[i])
        x1 = int(ix1[i])
        y0 = int(iy0[i])
        y1 = int(iy1[i])
        if x1 < 0 or y1 < 0 or x0 >= cols or y0 >= rows:
            continue
        if x0 < 0:
            x0 = 0
        if y0 < 0:
            y0 = 0
        if x1 >= cols:
            x1 = cols - 1
        if y1 >= rows:
            y1 = rows - 1
        if x1 < x0 or y1 < y0:
            continue
        ax, ay, az = a[i, 0], a[i, 1], a[i, 2]
        bx, by, bz = b[i, 0], b[i, 1], b[i, 2]
        cx, cy, cz = c[i, 0], c[i, 1], c[i, 2]
        den = area2[i]
        if span[i] <= 6:
            gy = y0
            v0x = cx - ax
            v0y = cy - ay
            v1x = bx - ax
            v1y = by - ay
            inv = 1.0 / den
            while gy <= y1:
                py = origin_y + (gy + 0.5) * cell
                v2y = py - ay
                gx = x0
                while gx <= x1:
                    px = origin_x + (gx + 0.5) * cell
                    v2x = px - ax
                    w_c = (v1x * v2y - v2x * v1y) * inv
                    w_b = (v2x * v0y - v0x * v2y) * inv
                    w_a = 1.0 - w_b - w_c
                    if w_a >= -1e-8 and w_b >= -1e-8 and w_c >= -1e-8:
                        z = w_a * az + w_b * bz + w_c * cz
                        cover[gy, gx] = True
                        if z < zmin[gy, gx]:
                            zmin[gy, gx] = z
                        if z > zmax[gy, gx]:
                            zmax[gy, gx] = z
                    gx += 1
                gy += 1
            continue
        xs = origin_x + (np.arange(x0, x1 + 1) + 0.5) * cell
        ys = origin_y + (np.arange(y0, y1 + 1) + 0.5) * cell
        px = xs[None, :]
        py = ys[:, None]
        v2x = px - ax
        v2y = py - ay
        w_c = ((bx - ax) * v2y - v2x * (by - ay)) / den
        w_b = (v2x * (cy - ay) - (cx - ax) * v2y) / den
        w_a = 1.0 - w_b - w_c
        m = (w_a >= -1e-8) & (w_b >= -1e-8) & (w_c >= -1e-8)
        if not m.any():
            continue
        z = w_a * az + w_b * bz + w_c * cz
        sl_c = cover[y0 : y1 + 1, x0 : x1 + 1]
        sl_n = zmin[y0 : y1 + 1, x0 : x1 + 1]
        sl_x = zmax[y0 : y1 + 1, x0 : x1 + 1]
        sl_c[m] = True
        sl_n[m] = np.minimum(sl_n[m], z[m])
        sl_x[m] = np.maximum(sl_x[m], z[m])
    return cover, zmin, zmax


def merge_layers(layers):
    cover = None
    zmin = zmax = None
    for c, zn, zx in layers:
        if cover is None:
            cover = c.copy()
            zmin = zn.copy()
            zmax = zx.copy()
            continue
        both = cover & c
        only_new = c & ~cover
        zmin[both] = np.minimum(zmin[both], zn[both])
        zmax[both] = np.maximum(zmax[both], zx[both])
        zmin[only_new] = zn[only_new]
        zmax[only_new] = zx[only_new]
        cover |= c
    return cover, zmin, zmax


def clip_tris_aabb(verts, tris, xmin, xmax, ymin, ymax):
    """Clip triangles to an XY AABB. Z is linearly interpolated. Large floor
    triangles whose centroid falls outside the box still contribute the overlap."""
    V = np.asarray(verts, dtype=np.float64)
    T = np.asarray(tris, dtype=np.int32)
    if len(T) == 0:
        return np.zeros((0, 3), np.float64), np.zeros((0, 3), np.int32)

    def lerp(p, q, t):
        return (p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), p[2] + t * (q[2] - p[2]))

    def clip_axis(poly, axis, lim, keep_ge):
        if not poly:
            return []
        res = []
        n = len(poly)
        eps = 1e-12
        for i in range(n):
            a = poly[i]
            b = poly[(i + 1) % n]
            if keep_ge:
                ain = a[axis] >= lim - eps
                bin_ = b[axis] >= lim - eps
            else:
                ain = a[axis] <= lim + eps
                bin_ = b[axis] <= lim + eps
            denom = a[axis] - b[axis]
            t = 0.0 if abs(denom) < 1e-18 else (a[axis] - lim) / denom
            if t < 0.0:
                t = 0.0
            elif t > 1.0:
                t = 1.0
            if ain and bin_:
                res.append(b)
            elif ain and not bin_:
                res.append(lerp(a, b, t))
            elif (not ain) and bin_:
                res.append(lerp(a, b, t))
                res.append(b)
        return res

    out_v = []
    out_t = []
    for tri in T:
        poly = [tuple(V[int(tri[0])]), tuple(V[int(tri[1])]), tuple(V[int(tri[2])])]
        poly = clip_axis(poly, 0, xmin, True)
        poly = clip_axis(poly, 0, xmax, False)
        poly = clip_axis(poly, 1, ymin, True)
        poly = clip_axis(poly, 1, ymax, False)
        if len(poly) < 3:
            continue
        base = len(out_v)
        out_v.extend(poly)
        for k in range(1, len(poly) - 1):
            out_t.append((base, base + k, base + k + 1))
    if not out_v:
        return np.zeros((0, 3), np.float64), np.zeros((0, 3), np.int32)
    return np.asarray(out_v, dtype=np.float64), np.asarray(out_t, dtype=np.int32)


def used_bbox(verts, tris):
    """BBox of vertices referenced by triangles, not the unused vertex buffer."""
    V = np.asarray(verts, dtype=np.float64)
    T = np.asarray(tris, dtype=np.int32)
    if len(T) == 0 or len(V) == 0:
        return None
    idx = np.unique(T.ravel())
    sl = V[idx]
    return sl.min(0), sl.max(0)


def _emit_column(acc_f, acc_z, acc_n, has_vert, flat, y0, x0, cols, m, zn, zx):
    has_vert[y0 : y0 + m.shape[0], x0 : x0 + m.shape[1]][m] = True
    acc_f.append(flat)
    acc_z.append(np.full(flat.shape, zx, dtype=np.float64))
    acc_n.append(np.full(flat.shape, -1.0, dtype=np.float64))
    acc_f.append(flat)
    acc_z.append(np.full(flat.shape, zn, dtype=np.float64))
    acc_n.append(np.full(flat.shape, 1.0, dtype=np.float64))


def raster_hits(verts, tris, origin_x, origin_y, cell, cols, rows):
    """Cell-center hits (flat, z, nz).
    Thin vertical walls (small XY span, tall Z) occupy their Z column.
    Large sloped faces keep a single barycentric hit — they are not solid slabs."""
    V = np.asarray(verts, dtype=np.float64)
    T = np.asarray(tris, dtype=np.int32)
    empty = (
        np.zeros(0, np.int32),
        np.zeros(0, np.float64),
        np.zeros(0, np.float64),
        np.zeros((rows, cols), dtype=bool),
    )
    if len(T) == 0:
        return empty
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    nrm = np.cross(b - a, c - a)
    ln = np.linalg.norm(nrm, axis=1)
    area2 = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
    ok = ln > 1e-18
    if not np.any(ok):
        return empty
    a, b, c = a[ok], b[ok], c[ok]
    nrm, ln, area2 = nrm[ok], ln[ok], area2[ok]
    nz_all = nrm[:, 2] / ln
    minx = np.minimum(np.minimum(a[:, 0], b[:, 0]), c[:, 0])
    maxx = np.maximum(np.maximum(a[:, 0], b[:, 0]), c[:, 0])
    miny = np.minimum(np.minimum(a[:, 1], b[:, 1]), c[:, 1])
    maxy = np.maximum(np.maximum(a[:, 1], b[:, 1]), c[:, 1])
    ix0 = np.floor((minx - origin_x) / cell).astype(np.int32)
    ix1 = np.floor((maxx - origin_x) / cell).astype(np.int32)
    iy0 = np.floor((miny - origin_y) / cell).astype(np.int32)
    iy1 = np.floor((maxy - origin_y) / cell).astype(np.int32)
    acc_f, acc_z, acc_n = [], [], []
    has_vert = np.zeros((rows, cols), dtype=bool)
    ntri = len(a)
    for i in range(ntri):
        x0 = int(ix0[i])
        x1 = int(ix1[i])
        y0 = int(iy0[i])
        y1 = int(iy1[i])
        if x1 < 0 or y1 < 0 or x0 >= cols or y0 >= rows:
            continue
        if x0 < 0:
            x0 = 0
        if y0 < 0:
            y0 = 0
        if x1 >= cols:
            x1 = cols - 1
        if y1 >= rows:
            y1 = rows - 1
        if x1 < x0 or y1 < y0:
            continue
        ax, ay, az = a[i, 0], a[i, 1], a[i, 2]
        bx, by, bz = b[i, 0], b[i, 1], b[i, 2]
        cx, cy, cz = c[i, 0], c[i, 1], c[i, 2]
        den = area2[i]
        zn = float(min(az, bz, cz))
        zx = float(max(az, bz, cz))
        nzv = float(nz_all[i])
        dx = x1 - x0 + 1
        dy = y1 - y0 + 1
        thin = min(dx, dy) <= 3 and (zx - zn) >= 1.0
        xs = origin_x + (np.arange(x0, x1 + 1) + 0.5) * cell
        ys = origin_y + (np.arange(y0, y1 + 1) + 0.5) * cell
        px = xs[None, :]
        py = ys[:, None]
        if abs(den) <= 1e-18:
            # A vertical ray does not cross a vertical face. Its adjacent top and
            # bottom triangles define the solid; never extrude a face's AABB.
            continue
        w_c = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / den
        w_b = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / den
        w_a = 1.0 - w_b - w_c
        m = (w_a >= -1e-8) & (w_b >= -1e-8) & (w_c >= -1e-8)
        if not m.any():
            continue
        yy, xx = np.where(m)
        flat = (yy + y0) * cols + (xx + x0)
        z = (w_a * az + w_b * bz + w_c * cz)[m]
        acc_f.append(flat)
        acc_z.append(np.asarray(z, dtype=np.float64))
        acc_n.append(np.full(flat.shape, nzv, dtype=np.float64))
        if abs(nzv) <= 0.72:
            has_vert[y0 : y1 + 1, x0 : x1 + 1][m] = True
    if not acc_f:
        return empty
    return (
        np.concatenate(acc_f).astype(np.int32),
        np.concatenate(acc_z),
        np.concatenate(acc_n),
        has_vert,
    )


def solid_columns(flat, zs, nzs, rows, cols):
    """Solid union along downward rays in the reflected (X,-Y,Z) frame.

    Preserve floor, wall and overhead intervals alike. Shared triangle-edge
    hits at the same Z/direction count once; opposite coincident faces cancel.
    No full-height interval is guessed to be room air.
    """
    out = [[] for _ in range(rows * cols)]
    order = np.lexsort((-np.asarray(zs), flat))
    current = -1
    events = []

    def flush(idx, hits):
        if idx < 0:
            return
        depth, enter = 0, None
        for z, delta in hits:
            prev = depth
            depth = max(0, depth + delta)
            if prev == 0 and depth > 0:
                enter = z
            elif prev > 0 and depth == 0 and enter is not None:
                if enter - z > 1e-6:
                    out[idx].append((float(z), float(enter)))
                enter = None
        out[idx].sort()

    for k in order:
        idx, z, nz = int(flat[k]), float(zs[k]), float(nzs[k])
        if abs(nz) < 1e-9:
            continue
        if idx != current:
            flush(current, events)
            current, events = idx, []
        delta = 1 if nz < 0 else -1
        if events and abs(events[-1][0] - z) <= 1e-6:
            old = events[-1][1]
            if old != delta:
                events[-1] = (events[-1][0], 0)
        else:
            events.append((z, delta))
    flush(current, events)
    return out


def winding_obs_intervals(
    flat,
    zs,
    nzs,
    rows,
    cols,
    z_floor,
    z_roof_cell,
    floor_pad=1.6,
    roof_pad=0.5,
    cavity_frac=0.80,
    has_vert=None,
):
    """Pair up/down hits per cell; drop floor slab and empty room air.
    Full-height intervals on vertical-face cells are walls, not cavities.
    z_roof_cell is per-cell local roof (corridor net height, not forced 4.7)."""
    n = rows * cols
    z0 = np.full(n, np.nan)
    z1 = np.full(n, np.nan)
    z0b = np.full(n, np.nan)
    z1b = np.full(n, np.nan)
    z_top = np.full(n, np.nan)
    nseg = np.zeros(n, np.int32)
    if len(flat) == 0:
        shp = (rows, cols)
        return (
            z0.reshape(shp),
            z1.reshape(shp),
            z0b.reshape(shp),
            z1b.reshape(shp),
            nseg.reshape(shp),
            z_top.reshape(shp),
        )
    counts = np.bincount(flat, minlength=n)
    order = np.lexsort((-zs, flat))
    flat_s = flat[order]
    zs_s = zs[order]
    nz_s = nzs[order]
    starts = np.zeros(n + 1, dtype=np.int64)
    starts[1:] = np.cumsum(counts)
    z_roof_flat = np.asarray(z_roof_cell, dtype=np.float64).reshape(-1)
    vert_flat = None if has_vert is None else np.asarray(has_vert, dtype=bool).reshape(-1)
    for i in range(n):
        a = int(starts[i])
        b = int(starts[i + 1])
        if a == b:
            continue
        hz = zs_s[a:b]
        hn = nz_s[a:b]
        depth = 0
        z_enter = None
        iv = []
        for z, nz in zip(hz, hn):
            if nz < -0.12:
                if depth == 0:
                    z_enter = z
                depth += 1
            elif nz > 0.12:
                depth -= 1
                if depth <= 0:
                    if z_enter is not None:
                        iv.append((float(z), float(z_enter)))
                    z_enter = None
                    depth = 0
        if z_enter is not None:
            iv.append((float(hz[-1]), float(z_enter)))
        roof = float(z_roof_flat[i])
        clear = max(roof - z_floor, 1e-6)
        kept = []
        for lo, hi in iv:
            if hi < lo:
                lo, hi = hi, lo
            if hi <= z_floor + floor_pad:
                continue
            if lo >= roof - roof_pad:
                continue
            span = hi - lo
            if (
                lo <= z_floor + floor_pad * 1.5
                and hi >= roof - roof_pad * 2
                and span >= cavity_frac * clear
            ):
                # Empty room air (roof+floor pairing) vs a real full-height wall.
                if vert_flat is None or not vert_flat[i]:
                    continue
            kept.append((max(lo, z_floor), hi))
        if not kept:
            continue
        kept.sort(key=lambda t: t[0])
        nseg[i] = len(kept)
        z0[i], z1[i] = kept[0]
        if len(kept) > 1:
            z0b[i], z1b[i] = kept[1]
        z_top[i] = max(k[1] for k in kept)
    shp = (rows, cols)
    return (
        z0.reshape(shp),
        z1.reshape(shp),
        z0b.reshape(shp),
        z1b.reshape(shp),
        nseg.reshape(shp),
        z_top.reshape(shp),
    )


def horizontal_face_z(verts, tris, nz_min=0.85):
    V = np.asarray(verts, dtype=np.float64)
    T = np.asarray(tris, dtype=np.int32)
    if len(T) == 0:
        return np.zeros(0), np.zeros(0)
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    n = np.cross(b - a, c - a)
    ln = np.linalg.norm(n, axis=1)
    ok = ln > 1e-18
    n = n[ok]
    ln = ln[ok]
    a = a[ok]
    b = b[ok]
    c = c[ok]
    nz = n[:, 2] / ln
    horiz = np.abs(nz) >= nz_min
    if not np.any(horiz):
        return np.zeros(0), np.zeros(0)
    cen_z = (a[horiz, 2] + b[horiz, 2] + c[horiz, 2]) / 3.0
    area = 0.5 * ln[horiz]
    return cen_z, area
