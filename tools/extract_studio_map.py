# -*- coding: utf-8 -*-
"""Offline 3MF -> studio catalog + RGBA top image. Run from repo root:

    python -I tools/extract_studio_map.py --model tmp-maps/航天全览.3mf
"""
from __future__ import print_function

import argparse
import hashlib
import json
import os
import sys
import time

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import mesh3mf  # noqa: E402
import mesh_raster  # noqa: E402
import mesh_slice  # noqa: E402
import map_rects  # noqa: E402
import mesh_columns  # noqa: E402
import mesh_qa  # noqa: E402

HALL_M = 18.4
CELL = 0.5
CAT_OFFSET = 128.0
EXTRACT_REV = "mesh-map-d1"


def fit_three_ports(source, target, tolerance):
    if len(source) != 3 or len(target) != 3:
        raise ValueError('assembly requires three ordered source and target ports')
    source = np.asarray(source, dtype=float)
    target = np.asarray(target, dtype=float)
    offset = float(np.median(target - source))
    residual = np.abs(source + offset - target)
    if float(residual.max()) > tolerance:
        raise ValueError('three-port endpoint mismatch exceeds tolerance')
    return {'offsetMm':offset, 'maxEndpointErrorMm':float(residual.max()),
            'sourceSpansMm':source.tolist(), 'targetSpansMm':target.tolist(),
            'endpointErrorsMm':residual.tolist()}


def calibrate_lintel(intervals, floor, cls, scale, clearance):
    if cls != 1 or not np.isfinite(floor):
        return list(intervals), False
    out, changed = [], False
    target = floor + clearance / scale
    for lo, hi in intervals:
        if floor + 1.0 / scale < lo < target and hi > target + .04:
            lo, changed = target, True
        out.append((lo, hi))
    return out, changed


def anchored_grid(xmin, xmax, ymin, ymax, cell, anchor):
    # Adding side pieces must not move root6's original sampling lattice.
    ox = anchor[0] + np.floor((xmin-2*cell-anchor[0])/cell)*cell
    oy = anchor[1] + np.floor((ymin-2*cell-anchor[1])/cell)*cell
    return float(ox), float(oy), int(np.ceil((xmax+2*cell-ox)/cell)), int(np.ceil((ymax+2*cell-oy)/cell))


def measure_port_spans(parts, x, expected, level, step=.05, max_pier=.5):
    """Recheck each nominated opening against source rays, retaining small piers.

    Small interior piers may split an opening's envelope; they remain solid in
    the map. This measures registration boundaries, not body clearance.
    """
    spans = []
    for lo, hi in expected:
        start = lo - 1.0
        ys = np.arange(start + step / 2, hi + 1.0, step)
        clear = [not any(a <= level <= b for a, b in mesh_columns.source_intervals_at(parts, x, y)) for y in ys]
        runs = []
        for i, free in enumerate(clear):
            if not free:
                continue
            if runs and (i - runs[-1][1]) * step <= max_pier + 1e-6:
                runs[-1][1] = i + 1
            else:
                runs.append([i, i + 1])
        measured = [(start + a * step, start + b * step) for a, b in runs]
        matches = [(a, b) for a, b in measured if abs(a-lo) <= .6 and abs(b-hi) <= .6]
        if len(matches) != 1:
            raise ValueError('source opening boundaries missing or ambiguous at x=%s span=%s' % (x, (lo, hi)))
        spans.append(matches[0])
    return spans


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def to_view(verts):
    v = np.asarray(verts, dtype=np.float64).copy()
    v[:, 1] *= -1.0
    return v


def apply_xy(verts, a, b, c, d, tx, ty):
    v = np.asarray(verts, dtype=np.float64).copy()
    x, y = v[:, 0].copy(), v[:, 1].copy()
    v[:, 0] = a * x + b * y + tx
    v[:, 1] = c * x + d * y + ty
    return v


def cluster_z(z, w, tol=0.02):
    order = np.argsort(z)
    z = z[order]
    w = w[order]
    groups = []
    i = 0
    n = len(z)
    while i < n:
        j = i + 1
        acc_z = z[i] * w[i]
        acc_w = w[i]
        while j < n and z[j] - z[i] <= tol:
            acc_z += z[j] * w[j]
            acc_w += w[j]
            j += 1
        groups.append({"z": float(acc_z / max(acc_w, 1e-18)), "weight": float(acc_w), "n": int(j - i)})
        i = j
    groups.sort(key=lambda g: -g["weight"])
    return groups


def horiz_up_z(verts, tris, nz_min=0.95):
    V = np.asarray(verts, dtype=np.float64)
    T = np.asarray(tris, dtype=np.int32)
    if len(T) == 0:
        return np.zeros(0), np.zeros(0)
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    n = np.cross(b - a, c - a)
    ln = np.linalg.norm(n, axis=1)
    ok = ln > 1e-18
    n, ln, a, b, c = n[ok], ln[ok], a[ok], b[ok], c[ok]
    nz = n[:, 2] / ln
    up = nz >= nz_min
    if not np.any(up):
        return np.zeros(0), np.zeros(0)
    cen_z = (a[up, 2] + b[up, 2] + c[up, 2]) / 3.0
    area = 0.5 * ln[up]
    return cen_z, area


def pick_floor(verts, tris, zmin_skip=None):
    zz, ww = horiz_up_z(verts, tris, 0.95)
    if len(zz) == 0:
        return float(np.asarray(verts)[:, 2].min())
    groups = cluster_z(zz, ww, 0.02)
    zmin = float(np.asarray(verts)[:, 2].min()) if zmin_skip is None else float(zmin_skip)
    interior = [g for g in groups if g["z"] > zmin + 0.3]
    return interior[0]["z"] if interior else groups[0]["z"]


def parts_used_bbox(parts):
    mins = []
    maxs = []
    for p in parts:
        bb = mesh_raster.used_bbox(p["verts"], p["tris"])
        if bb is None:
            continue
        mins.append(bb[0])
        maxs.append(bb[1])
    if not mins:
        z = np.zeros(3)
        return z, z
    return np.min(mins, axis=0), np.max(maxs, axis=0)


def raster_parts(parts, ox, oy, cell, cols, rows):
    layers = []
    for p in parts:
        c, zn, zx = mesh_raster.raster_height(p["verts"], p["tris"], ox, oy, cell, cols, rows)
        layers.append((c, zn, zx))
    if not layers:
        z = np.zeros((rows, cols))
        return z.astype(bool), z, z
    return mesh_raster.merge_layers(layers)


def collect_hits(parts, ox, oy, cell, cols, rows):
    flats, zs, nzs = [], [], []
    has_vert = np.zeros((rows, cols), dtype=bool)
    for p in parts:
        f, z, n, hv = mesh_raster.raster_hits(p["verts"], p["tris"], ox, oy, cell, cols, rows)
        has_vert |= hv
        if len(f):
            flats.append(f)
            zs.append(z)
            nzs.append(n)
    if not flats:
        return (
            np.zeros(0, np.int32),
            np.zeros(0),
            np.zeros(0),
            has_vert,
        )
    return np.concatenate(flats), np.concatenate(zs), np.concatenate(nzs), has_vert


def dilate(mask, r=1):
    if r <= 0:
        return mask
    return ndi.binary_dilation(mask, iterations=int(r))


def pick_walk(walk, x0, y0, x1, y1):
    h, w = walk.shape
    x0, y0 = max(0, int(x0)), max(0, int(y0))
    x1, y1 = min(w - 1, int(x1)), min(h - 1, int(y1))
    if x1 < x0 or y1 < y0:
        return None
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    best, best_d = None, 1e18
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if not walk[y, x]:
                continue
            if x < 1 or y < 1 or x >= w - 1 or y >= h - 1:
                continue
            if not walk[y - 1 : y + 2, x - 1 : x + 2].all():
                continue
            d = (x - cx) ** 2 + (y - cy) ** 2
            if d < best_d:
                best_d = d
                best = (x, y)
    if best:
        return best
    ys, xs = np.where(walk[y0 : y1 + 1, x0 : x1 + 1])
    if not len(ys):
        return None
    nearest = int(np.argmin((xs + x0 - cx) ** 2 + (ys + y0 - cy) ** 2))
    return int(xs[nearest]) + x0, int(ys[nearest]) + y0


def cover_type(zh_m):
    if zh_m <= 0.85:
        return "crate-low", True
    if zh_m <= 1.55:
        return "crate", False
    return "crate-high", False


def write_catalog_js(path, catalog):
    text = (
        "(function (root) {\n  var catalog = "
        + json.dumps(catalog, ensure_ascii=False)
        + ";\n  root.StudioMapCatalog = catalog;\n"
        "  if (typeof module !== 'undefined' && module.exports) module.exports = catalog;\n"
        "})(typeof window !== 'undefined' ? window : globalThis);\n"
    )
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def emit_segment_rects(mask, zmin_m, zh_m, min_area=2, q=0.08):
    if not np.any(mask):
        return []
    # Bound bottom and TOP independently: quantizing thickness can add both
    # endpoint errors. Millimeter keys also avoid collisions for signed floors.
    q = min(q, .01)
    bottom_key = np.rint(zmin_m / q).astype(np.int64)
    top_m = zmin_m + zh_m
    top_key = np.rint(top_m / q).astype(np.int64)
    pairs = np.unique(np.stack([bottom_key[mask], top_key[mask]], axis=1), axis=0)
    out = []
    for lo_key, hi_key in pairs:
        sl = mask & (bottom_key == lo_key) & (top_key == hi_key)
        for x, y, w, hh in map_rects.greedy(sl, min_area):
            local = (slice(y, y + hh), slice(x, x + w))
            z0 = float(np.median(zmin_m[local]))
            top = float(np.median(top_m[local]))
            out.append((x, y, w, hh, z0, top - z0))
    return out


def mesh_obs_at(parts, xs, ys, z_floor, z_roofs, floor_pad=1.6, roof_pad=0.5, cavity_frac=0.80):
    """Independent vertical rays vs source triangles (not the occupancy grid)."""
    n = len(xs)
    hit = np.zeros(n, dtype=bool)
    obs_top = np.full(n, np.nan)
    per = [[] for _ in range(n)]
    had_vert = np.zeros(n, dtype=bool)
    for p in parts:
        V = np.asarray(p["verts"], dtype=np.float64)
        T = np.asarray(p["tris"], dtype=np.int32)
        if len(T) == 0:
            continue
        a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
        nrm = np.cross(b - a, c - a)
        ln = np.linalg.norm(nrm, axis=1)
        den = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
        minx = np.minimum(np.minimum(a[:, 0], b[:, 0]), c[:, 0])
        maxx = np.maximum(np.maximum(a[:, 0], b[:, 0]), c[:, 0])
        miny = np.minimum(np.minimum(a[:, 1], b[:, 1]), c[:, 1])
        maxy = np.maximum(np.maximum(a[:, 1], b[:, 1]), c[:, 1])
        ok = (np.abs(den) > 1e-18) & (ln > 1e-18)
        nz_all = np.zeros(len(T))
        nz_all[ok] = nrm[ok, 2] / ln[ok]
        zn = np.minimum(np.minimum(a[:, 2], b[:, 2]), c[:, 2])
        zx = np.maximum(np.maximum(a[:, 2], b[:, 2]), c[:, 2])
        for i in range(n):
            px, py = xs[i], ys[i]
            cand = np.where(ok & (minx <= px) & (maxx >= px) & (miny <= py) & (maxy >= py))[0]
            if not len(cand):
                continue
            aa, bb, cc, dd = a[cand], b[cand], c[cand], den[cand]
            w_c = ((bb[:, 0] - aa[:, 0]) * (py - aa[:, 1]) - (px - aa[:, 0]) * (bb[:, 1] - aa[:, 1])) / dd
            w_b = ((px - aa[:, 0]) * (cc[:, 1] - aa[:, 1]) - (cc[:, 0] - aa[:, 0]) * (py - aa[:, 1])) / dd
            w_a = 1.0 - w_b - w_c
            inside = (w_a >= -1e-8) & (w_b >= -1e-8) & (w_c >= -1e-8)
            if not np.any(inside):
                continue
            hit[i] = True
            sel = cand[inside]
            zz = (w_a * aa[:, 2] + w_b * bb[:, 2] + w_c * cc[:, 2])[inside]
            nn = nz_all[sel]
            for z, nzv, lo, hi, tminx, tmaxx, tminy, tmaxy in zip(
                zz, nn, zn[sel], zx[sel], minx[sel], maxx[sel], miny[sel], maxy[sel]
            ):
                thin = min(tmaxx - tminx, tmaxy - tminy) <= 3 * 0.5 and (hi - lo) >= 1.0
                if abs(nzv) <= 0.72 and thin:
                    per[i].append((hi, -1.0))
                    per[i].append((lo, 1.0))
                    had_vert[i] = True
                else:
                    per[i].append((float(z), float(nzv)))
    for i in range(n):
        if not per[i]:
            continue
        per[i].sort(key=lambda t: -t[0])
        depth = 0
        z_enter = None
        iv = []
        for z, nzv in per[i]:
            if nzv < -0.12:
                if depth == 0:
                    z_enter = z
                depth += 1
            elif nzv > 0.12:
                depth -= 1
                if depth <= 0:
                    if z_enter is not None:
                        iv.append((z, z_enter))
                    z_enter = None
                    depth = 0
        if z_enter is not None:
            iv.append((per[i][-1][0], z_enter))
        roof = float(z_roofs[i])
        clear = max(roof - z_floor, 1e-6)
        tops = []
        for lo, hi in iv:
            if hi < lo:
                lo, hi = hi, lo
            if hi <= z_floor + floor_pad:
                continue
            if lo >= roof - roof_pad:
                continue
            if lo <= z_floor + floor_pad * 1.5 and hi >= roof - roof_pad * 2 and (hi - lo) >= cavity_frac * clear:
                if not had_vert[i]:
                    continue
            tops.append(hi)
        if tops:
            obs_top[i] = max(tops)
    return hit, obs_top


def region_metrics(name, mask, cover, heights_m, parts, ox, oy, cell, z_floor, z_roof, mm_to_m, rng, n_pos=80, n_neg=80):
    rows, cols = cover.shape
    ys, xs = np.where(mask)
    out = {"samples": 0, "occupancyAgree": 0.0, "heightMaeM": None, "falsePositive": 0.0, "passed": False}
    if len(xs) < 8:
        return out
    pos_i = rng.choice(len(xs), size=min(n_pos, len(xs)), replace=False)
    px = ox + (xs[pos_i] + 0.5) * cell
    py = oy + (ys[pos_i] + 0.5) * cell
    empty = mask & ~cover
    ey, ex = np.where(empty)
    if len(ex) < n_neg:
        ring = dilate(mask, 6) & ~cover
        ey, ex = np.where(ring)
    if len(ex):
        neg_i = rng.choice(len(ex), size=min(n_neg, len(ex)), replace=False)
        nx = ox + (ex[neg_i] + 0.5) * cell
        ny = oy + (ey[neg_i] + 0.5) * cell
        n_neg = len(neg_i)
    else:
        nx = ny = np.zeros(0)
        n_neg = 0
    xs_all = np.concatenate([px, nx]) if n_neg else px
    ys_all = np.concatenate([py, ny]) if n_neg else py
    z_roofs = np.full(len(xs_all), z_roof)
    hit, obs_top = mesh_obs_at(parts, xs_all, ys_all, z_floor, z_roofs)
    n_pos = len(px)
    pred_pos = np.array([cover[ys[pos_i[k]], xs[pos_i[k]]] for k in range(n_pos)])
    agree_pos = pred_pos == hit[:n_pos]
    if n_neg:
        pred_neg = np.array([cover[ey[neg_i[k]], ex[neg_i[k]]] for k in range(n_neg)])
        agree_neg = pred_neg == hit[n_pos:]
        fp = float((pred_neg & ~hit[n_pos:]).mean()) if n_neg else 0.0
    else:
        agree_neg = np.zeros(0, dtype=bool)
        fp = 0.0
    agree = np.concatenate([agree_pos, agree_neg]) if n_neg else agree_pos
    occ = float(agree.mean()) if len(agree) else 0.0
    mae = None
    src_hit = hit[:n_pos]
    if src_hit.any():
        gi = pos_i[src_hit]
        g_h = heights_m[ys[gi], xs[gi]]
        src_h = np.zeros(int(src_hit.sum()))
        ot = obs_top[:n_pos][src_hit]
        good = np.isfinite(ot)
        src_h[good] = np.clip((ot[good] - z_floor) * mm_to_m, 0, None)
        # Height MAE is obstacle-top vs obstacle-top. Walk (grid 0) vs floor/roof
        # skin leftover is occupancy/classification, not a height measurement.
        both_obs = good & (g_h > 0.05) & (src_h > 0.05)
        if np.any(both_obs):
            mae = float(np.mean(np.abs(g_h[both_obs] - src_h[both_obs])))
        else:
            mae = 0.0
    samples = int(n_pos + n_neg)
    passed = samples >= 40 and occ >= 0.90 and fp <= 0.15 and (mae is None or mae <= 0.20)
    out.update(
        {
            "samples": samples,
            "positiveSamples": int(n_pos),
            "negativeSamples": int(n_neg),
            "occupancyAgree": round(occ, 4),
            "falsePositive": round(fp, 4),
            "heightMaeM": None if mae is None else round(mae, 4),
            "passed": bool(passed),
        }
    )
    print("metrics", name, "n", samples, "occ", out["occupancyAgree"], "fp", out["falsePositive"], "mae", out["heightMaeM"])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--out-js", default=os.path.join(ROOT, "js", "studio-map-catalog.js"))
    ap.add_argument("--out-png", default=os.path.join(ROOT, "assets", "studio", "core-top.png"))
    ap.add_argument("--qa", default=os.path.join(ROOT, "tmp-maps", "qa"))
    ap.add_argument("--cache", default=os.path.join(ROOT, "tmp-maps", "mesh-cache"))
    ap.add_argument("--cell", type=float, default=CELL)
    args = ap.parse_args()
    t0 = time.time()
    os.makedirs(args.qa, exist_ok=True)
    os.makedirs(os.path.dirname(args.out_js), exist_ok=True)
    os.makedirs(os.path.dirname(args.out_png), exist_ok=True)
    os.makedirs(args.cache, exist_ok=True)

    model_path = os.path.abspath(args.model)
    source_sha = sha256_file(model_path)
    ar = mesh3mf.Archive3MF(model_path)
    unit = ar.root["unit"]
    pres = ar.assemble_root(6, apply_build=False)
    buoy = ar.assemble_root(38, apply_build=False)
    black = ar.assemble_root(42, apply_build=False)
    ar.close()
    for p in pres + buoy + black:
        p['role'] = 'structure' if p['objectid'] in (4, 36, 41) else 'contents'

    shell = [p for p in pres if p["objectid"] == 4][0]
    inner = [p for p in pres if p["objectid"] == 5][0]

    zmin_shell = float(shell["verts"][:, 2].min())
    zmax_shell = float(shell["verts"][:, 2].max())
    z_floor = pick_floor(shell["verts"], shell["tris"], zmin_shell)
    z_roof = zmax_shell
    print("z_floor", z_floor, "z_roof", z_roof, "total", z_roof - zmin_shell, "clear", z_roof - z_floor)
    shell_tf = shell["transform"]
    inner_tf = inner["transform"]

    for p in pres + buoy + black:
        p["verts"] = to_view(p["verts"])

    cell = args.cell
    vs = shell["verts"]
    ox0, oy0, c0, r0 = mesh_raster.grid_from_bbox(vs[:, 0].min(), vs[:, 0].max(), vs[:, 1].min(), vs[:, 1].max(), cell, 1)
    c4, _, _ = mesh_raster.raster_height(vs, shell["tris"], ox0, oy0, cell, c0, r0)
    row = c4[int(np.floor((-18 - oy0) / cell))]
    runs = []
    s = None
    for i, v in enumerate(row.tolist()):
        if v and s is None:
            s = i
        if (not v) and s is not None:
            runs.append((s, i))
            s = None
    if s is not None:
        runs.append((s, c0))
    hall_run = max(runs, key=lambda t: t[1] - t[0])
    hall_wmm = (hall_run[1] - hall_run[0]) * cell
    hall_x0 = ox0 + hall_run[0] * cell
    hall_x1 = ox0 + hall_run[1] * cell
    print("hallWmm", hall_wmm, "x", hall_x0, hall_x1)
    mm_to_m = HALL_M / hall_wmm
    clear_mm = z_roof - z_floor
    ceiling_m = clear_mm * mm_to_m
    print("mmToM", mm_to_m, "ceilingM", ceiling_m)

    bb_shell = mesh_raster.used_bbox(vs, shell["tris"])
    west_outer_x = float(bb_shell[0][0])
    west_north_y = float(bb_shell[0][1])
    east_outer_x = float(bb_shell[1][0])
    east_south_y = float(bb_shell[1][1])
    west_width = 9.75
    east_width = 9.5

    # User-identified upper pieces: their three side ports face root6 in-place.
    # XY seeds from source-center offsets were cross-checked against all ports;
    # plate/build transforms and the former endcap cuts are not used.
    west_source = measure_port_spans(buoy, 56.2,
        [[-16.425,-10.375],[18.075,37.925],[52.275,55.475]], -14.2553+1.2/mm_to_m)
    west_target = measure_port_spans(pres, -55.8,
        [[-75.675,-69.675],[-41.625,-21.375],[-7.025,-3.775]], z_floor+1.2/mm_to_m)
    east_source = measure_port_spans(black, -56.2,
        [[-55.475,-49.475],[-25.675,-19.675],[10.375,16.425]], -14.2561+1.2/mm_to_m)
    east_target = measure_port_spans(pres, 55.8,
        [[2.375,8.375],[32.175,38.175],[68.225,74.275]], z_floor+1.2/mm_to_m)
    west_fit = fit_three_ports(west_source, west_target, .5)
    east_fit = fit_three_ports(east_source, east_target, .5)
    for fit in (west_fit, east_fit):
        fit.update({'measurement':'independent source intersections at 1.2m', 'stepMm':.05,
                    'maxInteriorPierMm':.5, 'bodyPassageVerified':False})

    def side_parts(parts, root_id, side, fit, floor, boxes):
        # The mating facade lies at +/-56.221, not the wider roof bbox.
        facade = 56.221 if side == 'west' else -56.221
        tx = (west_outer_x if side == 'west' else east_outer_x) - facade
        ty, tz = fit['offsetMm'], z_floor - floor
        out = []
        for src in parts:
            for box in boxes:
                vv, tt = mesh_raster.clip_tris_aabb(src['verts'], src['tris'], *box)
                if not len(tt):
                    continue
                vv[:,0] += tx
                vv[:,1] += ty
                vv[:,2] += tz
                out.append({'objectid':src['objectid'], 'path':src['path'], 'verts':vv, 'tris':tt,
                            'role':src['role'], 'region':side+'Interior',
                            'zRangeMm':[z_floor-1.6, z_floor+3.0/mm_to_m],
                            'floorLevels':[z_floor-1.4]})
        record = {'kind':'three-port-registration', 'rootId':root_id, 'rotate':'none',
                  'tx':tx, 'ty':ty, 'tz':tz, 'sourceFloorMm':floor, 'cropBoxesViewMm':boxes,
                  'zRangeWorldMm':[z_floor-1.6,z_floor+3.0/mm_to_m], 'ports':fit,
                  'sourceFacadeX':facade, 'targetFacadeX':west_outer_x if side=='west' else east_outer_x,
                  'basis':'user-identified piece; source facade and three ordered openings',
                  'roomInteriorAvailable':side=='west',
                  'note':('selected storey only; furnished source room and stair-head approach' if side=='west'
                          else 'selected storey only; source room is a printed solid, not excavated')}
        print('three-port', side, record, flush=True)
        return out, record

    buoy_parts, buoy_tf = side_parts(buoy,38,'west',west_fit,-14.2553,
        [[49.425,56.221,-56.974,56.974], [12.707,49.425,-56.51,-20.75],
         [2.339,12.707,-35.022,-20.75]])
    black_parts, black_tf = side_parts(black,42,'east',east_fit,-14.2561,
        [[-56.221,-49.425,-56.974,56.974], [-49.425,-12.707,20.75,56.51],
         [-12.707,-2.339,20.75,35.022]])

    for p in pres:
        p["region"] = "president"

    all_parts = pres + buoy_parts + black_parts
    mins, maxs = parts_used_bbox(all_parts)
    ox, oy, cols, rows = anchored_grid(mins[0], maxs[0], mins[1], maxs[1], cell,
                                      (west_outer_x, west_north_y))
    print("grid", cols, rows, "origin view", ox, oy, "used bbox", mins.tolist(), maxs.tolist())

    cover, zmin_g, zmax_g = raster_parts(all_parts, ox, oy, cell, cols, rows)
    print("cover cells", int(cover.sum()))

    z_roof_cell = np.full((rows, cols), z_roof, dtype=np.float64)
    def mask_box(vx0, vy0, vx1, vy1):
        x0 = int(np.floor((min(vx0, vx1) - ox) / cell))
        x1 = int(np.floor((max(vx0, vx1) - ox) / cell))
        y0 = int(np.floor((min(vy0, vy1) - oy) / cell))
        y1 = int(np.floor((max(vy0, vy1) - oy) / cell))
        m = np.zeros((rows, cols), dtype=bool)
        m[max(0, y0) : min(rows, y1 + 1), max(0, x0) : min(cols, x1 + 1)] = True
        return m

    west_x0, west_x1 = west_outer_x, west_outer_x + west_width
    east_x0, east_x1 = east_outer_x - east_width, east_outer_x
    m_pres = mask_box(west_outer_x - 1, west_north_y - 1, east_outer_x + 1, east_south_y + 1)
    def side_mask(record, box):
        x0, x1, y0, y1 = box
        return mask_box(x0+record['tx'], y0+record['ty'], x1+record['tx'], y1+record['ty'])

    m_buoy = side_mask(buoy_tf, buoy_tf['cropBoxesViewMm'][0])
    m_black = side_mask(black_tf, black_tf['cropBoxesViewMm'][0])
    m_buoy_room = side_mask(buoy_tf, buoy_tf['cropBoxesViewMm'][1])
    m_black_room = side_mask(black_tf, black_tf['cropBoxesViewMm'][1])
    m_west_stair = side_mask(buoy_tf, buoy_tf['cropBoxesViewMm'][2])
    m_east_stair = side_mask(black_tf, black_tf['cropBoxesViewMm'][2])

    print("classify exact solid columns...")
    cls, ground_z, intervals, part_columns = mesh_columns.classify(
        all_parts, ox, oy, cell, cols, rows, z_floor, mm_to_m
    )
    # Match existing side openings; do not cut print endcaps or new assembly doors.
    seam_cut = np.zeros((rows, cols), bool)
    seams = {'buoy':buoy_tf, 'black':black_tf,
             'cuts':{'kind':'none', 'cells':0, 'excludedFromSourceQa':False, 'boxesViewMm':[]}}
    # User-confirmed standing entrances in the simplified printable shell.
    # Keep source lintel tops and jambs; raise only their low bottom surfaces.
    door_specs = [('president-center', [-4.8, 15.5, 4.8, 17.3]),
                  ('president-west', [-21.5, 20.0, -19.3, 26.5]),
                  ('president-east', [19.3, 20.0, 21.5, 26.5])]
    for side, record in [('west',buoy_tf), ('east',black_tf)]:
        for port, (a, b) in enumerate(record['ports']['targetSpansMm']):
            door_specs.append((side+'-port-'+str(port+1),
                [record['targetFacadeX']-1.6, a, record['targetFacadeX']+1.6, b]))
    # Source room doorway: x=32.7..38.2 has floor and a separate 1.524m lintel;
    # adjacent sill/window cells stay solid. Do not open the rest of the facade.
    door_specs.append(('west-room-existing-door',
        [32.7+buoy_tf['tx'], -30.4+buoy_tf['ty'], 38.2+buoy_tf['tx'], -28.1+buoy_tf['ty']]))
    door_adjust = np.zeros((rows, cols), bool)
    door_records = []
    for name, box in door_specs:
        # Side-port lintel tops can be only 1.91m: retain their top and upper material.
        clearance = 2.05 if name.startswith('president-') else 1.80
        changed = 0
        for i in np.flatnonzero(mask_box(*box)):
            r, c = divmod(int(i), cols)
            adjusted, did_change = calibrate_lintel(intervals[i], ground_z[r,c], cls[r,c], mm_to_m, clearance)
            changed += sum(a != b for a, b in zip(intervals[i], adjusted))
            door_adjust[r,c] |= did_change
            intervals[i] = adjusted
        door_records.append({'id':name, 'boxViewMm':box, 'clearanceM':clearance,
                             'changedIntervals':changed, 'basis':'standing clearance at existing source doorway; local lintel calibration'})
    ground_m = np.where(np.isfinite(ground_z), (ground_z - z_floor) * mm_to_m, 0.0)
    # Keep measured storey/landing elevations signed relative to the president datum.
    zmin_m = np.zeros((rows, cols))
    height_m = np.zeros((rows, cols))
    zh_m = np.zeros((rows, cols))
    for i, iv in enumerate(intervals):
        if not iv:
            continue
        r, c = divmod(i, cols)
        lo, hi = iv[0]
        zmin_m[r, c] = (lo - z_floor) * mm_to_m
        height_m[r, c] = (hi - z_floor) * mm_to_m
        zh_m[r, c] = (hi - lo) * mm_to_m
    walk, walls, furn = cls == 1, cls == 2, cls == 3
    lintel = walk & (height_m > 0)
    height_out, zmin_out = height_m.copy(), zmin_m.copy()
    elevator_mask = walls & mask_box(-8, -20, 8, -1) & (height_m > 1.5)
    el_lab, el_count = ndi.label(elevator_mask)
    el_sl = None
    el_box = None
    if el_count:
        counts = np.bincount(el_lab.ravel()); counts[0] = 0
        el_sl = el_lab == counts.argmax()
    cells = cls.flatten().astype(int).tolist()
    heights = [round(float(x), 3) for x in height_out.ravel()]
    zmins = [round(float(x), 3) for x in zmin_out.ravel()]
    print("walk", int(walk.sum()), "walls", int(walls.sum()), "furn", int(furn.sum()), "overhead", int(lintel.sum()), "raised floor", int((ground_m > .05).sum()))

    def cat_xy(vx, vy):
        return round(vx + CAT_OFFSET, 3), round(vy + CAT_OFFSET, 3)

    origin_mm_x, origin_mm_y = cat_xy(ox, oy)
    xmax = round(origin_mm_x + cols * cell, 3)
    ymax = round(origin_mm_y + rows * cell, 3)

    def box_from_cell(x, y, w, h):
        vx, vy = ox + x * cell, oy + y * cell
        cx, cy = cat_xy(vx, vy)
        return {"x": cx, "y": cy, "w": round(w * cell, 3), "h": round(h * cell, 3)}

    walls_out = []
    for x, y, w, h, z0m, hm in emit_segment_rects(walls, zmin_out, zh_m, 1, 0.01):
        b = box_from_cell(x, y, w, h)
        b.update({"tint": 0x5A636C, "zh": round(hm, 3)})
        if abs(z0m) > .0005:
            b["zMin"] = round(z0m, 3)
        walls_out.append(b)

    covers = []
    for x, y, w, h, z0m, hm in emit_segment_rects(furn, zmin_out, zh_m, 1, 0.02):
        local_floor = float(np.median(ground_m[y:y+h, x:x+w]))
        grounded = abs(z0m - local_floor) <= .08
        typ, climb = cover_type(hm if grounded else hm + z0m - local_floor)
        b = box_from_cell(x, y, w, h)
        b["type"] = typ
        b["zh"] = round(hm, 3)
        if abs(z0m) > .0005:
            b["zMin"] = round(z0m, 3)
        if climb and grounded:
            b["climb"] = True
        covers.append(b)

    windows = []
    max_segments = max((len(iv) for iv in intervals), default=0)
    for layer in range(max_segments):
        mask = np.zeros((rows, cols), bool)
        bottom = np.zeros((rows, cols))
        thick = np.zeros((rows, cols))
        for i, iv in enumerate(intervals):
            if len(iv) <= layer or (layer == 0 and cls.ravel()[i] != 1):
                continue
            r, c = divmod(i, cols)
            lo, hi = iv[layer]
            mask[r, c] = True
            bottom[r, c] = (lo - z_floor) * mm_to_m
            thick[r, c] = (hi - lo) * mm_to_m
        for x, y, w, h, z0m, hm in emit_segment_rects(mask, bottom, thick, 1, .02):
            b = box_from_cell(x, y, w, h)
            b.update({"type": "wall", "zh": round(hm, 3), "zMin": round(z0m, 3), "tint": 0x5A636C})
            covers.append(b)
    # Ground solids are rendered/ray-tested separately from foot-level barriers.
    for x, y, w, h, z0m, hm in emit_segment_rects(ground_m > .01, np.zeros_like(ground_m), ground_m, 1, .01):
        b = box_from_cell(x, y, w, h)
        b.update({"type": "ground", "zh": round(hm, 3), "tint": 0x979B9E})
        covers.append(b)

    if el_sl is not None:
        for x, y, w, h, z0m, hm in emit_segment_rects(el_sl, zmin_out, zh_m, 1, .02):
            b = box_from_cell(x, y, w, h)
            b.update({"type": "wall", "zh": round(hm, 3), "zMin": round(z0m, 3), "tint": 0x2A2C30})
            covers.append(b)
        ey, ex = np.unravel_index(np.argmax(ndi.distance_transform_edt(el_sl)), el_sl.shape)
        el_box = box_from_cell(int(ex), int(ey), 1, 1)

    walk_out = [box_from_cell(x, y, w, h) for x, y, w, h in map_rects.greedy(walk.astype(np.uint8), 1)]
    standable = walk.copy()
    for i, iv in enumerate(intervals):
        r, c = divmod(i, cols)
        foot = ground_m[r, c]
        if any((hi - z_floor) * mm_to_m > foot + .02 and (lo - z_floor) * mm_to_m < foot + 1.74 for lo, hi in iv):
            standable[r, c] = False

    def cell_pt(gx, gy):
        return cat_xy(ox + (gx + 0.5) * cell, oy + (gy + 0.5) * cell)

    def must_walk(vx0, vy0, vx1, vy1, fallback):
        g0x = int(np.floor((vx0 - ox) / cell))
        g0y = int(np.floor((vy0 - oy) / cell))
        g1x = int(np.floor((vx1 - ox) / cell))
        g1y = int(np.floor((vy1 - oy) / cell))
        p = pick_walk(standable, g0x, g0y, g1x, g1y)
        if not p:
            x, y = cat_xy(*fallback)
            return {"x": x, "y": y}
        x, y = cell_pt(*p)
        return {"x": x, "y": y}

    landmarks = {
        "westLane": must_walk(west_x0 + 2, west_north_y + 25, west_x1 - 2, west_north_y + 55, (west_x0 + 5, west_north_y + 40)),
        "westLane2": must_walk(west_x0 + 2, -40, west_x1 - 2, -10, (west_x0 + 5, -25)),
        "h2": must_walk(west_x1, -15, west_x1 + 12, 5, (west_x1 + 6, -8)),
        "hallInW": must_walk(hall_x0 + 4, -15, hall_x0 + 16, 5, (hall_x0 + 8, -8)),
        "foyer": must_walk(-12, 45, 12, 75, (0, 55)),
        "hallSW": must_walk(hall_x0 + 6, 10, hall_x0 + 22, 30, (hall_x0 + 12, 20)),
        "h4": must_walk(east_x0 - 12, -15, east_x0, 5, (east_x0 - 6, -8)),
        "eastLane": must_walk(east_x0 + 2, 50, east_x1 - 2, 80, (east_x0 + 5, 70)),
        "eastLane2": must_walk(east_x0 + 2, -5, east_x1 - 2, 25, (east_x0 + 5, 10)),
        "pushYou": must_walk(west_x1, -15, west_x1 + 10, 5, (west_x1 + 5, -8)),
        "pushEn": must_walk(hall_x0 + 4, -15, hall_x0 + 16, 5, (hall_x0 + 10, -8)),
    }
    def side_landmark(record, box_index):
        if box_index == 1 and not record['roomInteriorAvailable']:
            return None
        x0, x1, y0, y1 = record['cropBoxesViewMm'][box_index]
        p = pick_walk(standable,
            int(np.ceil((x0+record['tx']-ox)/cell))+1,
            int(np.ceil((y0+record['ty']-oy)/cell))+1,
            int(np.floor((x1+record['tx']-ox)/cell))-1,
            int(np.floor((y1+record['ty']-oy)/cell))-1)
        if p:
            x, y = cell_pt(*p)
            return {'x':x, 'y':y}
        return None

    for name, record, box_index in [('buoyLane',buoy_tf,0), ('blackLane',black_tf,0),
                                    ('buoyInterior',buoy_tf,1), ('blackInterior',black_tf,1)]:
        point = side_landmark(record, box_index)
        if point:
            landmarks[name] = point
    for name, record, local in [('westStairApproach',buoy_tf,(10.0,-33.0)),
                                 ('eastStairApproach',black_tf,(-10.0,33.0))]:
        x, y = cat_xy(local[0]+record['tx'], local[1]+record['ty'])
        landmarks[name] = {'x':x,'y':y}
    # The room centre is an isolated furniture pocket. This probe is inside the
    # actual furnished room, well beyond its doorway, not back in the corridor.
    room_x, room_y = cat_xy(22.0+buoy_tf['tx'], -45.0+buoy_tf['ty'])
    landmarks['buoyInterior'] = {'x':room_x,'y':room_y}
    # Missing source room air is not replaced by a fallback point in the corridor.
    landmarks['presidentDoorOutside'] = must_walk(-2, 13, 2, 14, (0, 14))
    landmarks['presidentDoorInside'] = must_walk(-2, 18, 2, 20, (0, 19))
    if el_box:
        landmarks["elev"] = {"x": round(el_box["x"] + el_box["w"] / 2, 3), "y": round(el_box["y"] + el_box["h"] / 2, 3)}
    else:
        landmarks["elev"] = must_walk(-6, -8, 6, 6, (0, 0))

    def jamb_door(vx0, vy0, vx1, vy1, ang):
        g0x = int(np.floor((min(vx0, vx1) - ox) / cell))
        g0y = int(np.floor((min(vy0, vy1) - oy) / cell))
        g1x = int(np.floor((max(vx0, vx1) - ox) / cell))
        g1y = int(np.floor((max(vy0, vy1) - oy) / cell))
        g0x, g1x = max(1, g0x), min(cols - 2, g1x)
        g0y, g1y = max(1, g0y), min(rows - 2, g1y)
        # sit on a wall cell at the mouth, not a walk landmark
        best = None
        for y in range(g0y, g1y + 1):
            for x in range(g0x, g1x + 1):
                if not walls[y, x]:
                    continue
                if walk[y - 1 : y + 2, x - 1 : x + 2].any():
                    best = (x, y)
                    break
            if best:
                break
        if not best:
            hx, hy = cat_xy((vx0 + vx1) / 2.0, (vy0 + vy1) / 2.0)
        else:
            hx, hy = cell_pt(*best)
        return {
            "hx": hx,
            "hy": hy,
            "len": 2.0,
            "ang": ang,
            "annotation": True,
            "materialNote": "jamb annotation; hole kept walkable; 3MF has no door semantics",
        }

    doors = []  # Door leaves/materials are not present in this printable mesh.

    # User identifies the first upright divider inside the president room as
    # glass. Reuse its source cells, replacing (not overlaying) opaque material.
    glass_box = [-6.0, 28.5, 6.0, 29.7]
    glass = []
    def materialize(items):
        opaque = []
        for b in items:
            vx, vy = b['x'] - CAT_OFFSET, b['y'] - CAT_OFFSET
            if b.get('type') != 'ground' and vx >= glass_box[0] and vx + b['w'] <= glass_box[2] and vy >= glass_box[1] and vy + b['h'] <= glass_box[3] and b.get('zh', 0) > 2.5:
                pane = dict(b)
                pane.pop('type', None)
                pane.pop('tint', None)
                pane.pop('climb', None)
                glass.append(pane)
            else:
                opaque.append(b)
        return opaque
    walls_out = materialize(walls_out)
    covers = materialize(covers)

    source = {
        "unit": unit,
        "extractRev": EXTRACT_REV,
        "sourceSha256": source_sha,
        "geometryRevision": EXTRACT_REV + ":" + source_sha[:16] + ":" + hashlib.sha256(
            json.dumps([cell, cells, heights, zmins, ground_m.round(3).tolist(), intervals, glass], separators=(',', ':')).encode('utf-8')
        ).hexdigest()[:16],
        "model": os.path.relpath(model_path, ROOT).replace("\\", "/"),
        "roots": {
            "president": {
                "rootId": 6,
                "path": "3D/Objects/object_52.model",
                "objects": [
                    {"id": 4, "role": "shell", "transform": shell_tf},
                    {"id": 5, "role": "inner", "transform": inner_tf},
                ],
            },
            "buoy": {"rootId":38, "path":"3D/Objects/object_41.model", "objects":[36,37],
                     "cropBoxesViewMm":buoy_tf['cropBoxesViewMm']},
            "black": {"rootId":42, "path":"3D/Objects/object_47.model", "objects":[41],
                      "cropBoxesViewMm":black_tf['cropBoxesViewMm']},

        },
        "zFloorMm": z_floor,
        "zRoofMm": z_roof,
        "zShellMinMm": zmin_shell,
        "semanticCompleteness": {"ceiling":False, "glass":bool(glass), "doorLeaves":False,
                                 "westRoomInterior":True, "eastRoomInterior":False, "scopeComplete":False},
        "sourceOnlyGeometry": False,
        "calibrations": {'doors':door_records, 'doorCells':int(door_adjust.sum()),
                         'glass':{'boxViewMm':glass_box, 'materialBasis':'user identifies entrance glass',
                                  'locationBasis':'first transverse divider seen from standing entrance; not position-confirmed by user',
                                  'panes':len(glass), 'geometryChanged':False}},
        "clearMm": clear_mm,
        "hallWmm": hall_wmm,
        "hallWmmHow": "outer X-span of president hall footprint at view y=-18mm (mesh, not PNG box)",
        "mmToM": mm_to_m,
        "view": {"x": "model X", "y": "-model Y", "catMm": "view + 128"},
        "seams": seams,
        "classification": {
            "walk": "connected source floor tops including measured stair risers (max adjacent rise 0.85mm)",
            "walls": "solid intervals in structural source objects; no footprint erosion or borrowed height",
            "covers": "solid intervals in inserted source objects; measured bottom/top",
            "heightHow": "groundHeights stores terrain; slabs stores every obstacle interval above terrain in meters",
        },
        "annotations": [
            "entrance glass material from user; local divider position is a manual candidate, source geometry retained",
            "president lintels calibrated to 2.05m and existing side-port lintels to 1.80m; jambs/walls/tops retained, not source dimensions",
            "root38 and root42 meet root6 at three existing side ports each; no end extensions or assembly cuts",
            "selected storey only; source solids intersected with a documented height window, not excavated",
            "east room source is a solid block: its interior is unavailable; no synthetic room or walk landmark",
            "room and stair-direction connection geometry is a candidate; per-port standing traversal is a separate acceptance gate",
            "open-roof print: ceilingSurfaces=[]; ceilingM is model maximum height, not a measured universal ceiling",
        ],
        "oldOriginDeltaMm": {"xmin": round(origin_mm_x - 71.0, 3), "ymin": round(origin_mm_y - 33.0, 3)},
    }

    catalog = {
        "xmin": origin_mm_x,
        "xmax": xmax,
        "ymin": origin_mm_y,
        "ymax": ymax,
        "hallWmm": round(hall_wmm, 3),
        "ceilingM": round(ceiling_m, 3),
        "ceilingSurfaces": [],
        "mmToM": mm_to_m,
        "topImage": os.path.relpath(os.path.abspath(args.out_png), ROOT).replace('\\', '/'),
        "grid": {
            "originMmX": origin_mm_x,
            "originMmY": origin_mm_y,
            "cellMm": cell,
            "cols": cols,
            "rows": rows,
            "cells": cells,
            "heights": heights,
            "zMins": zmins,
            "groundHeights": [round(float(v), 3) for v in ground_m.ravel()],
            "slabs": {str(i): [[round((lo - z_floor) * mm_to_m, 3), round((hi - z_floor) * mm_to_m, 3)] for lo, hi in iv] for i, iv in enumerate(intervals) if iv},
        },
        "hits": {"buoyHall":'buoyLane' in landmarks, "blackHall":'blackLane' in landmarks,
                 "buoyInterior":'buoyInterior' in landmarks, "blackInterior":'blackInterior' in landmarks},
        "buildings": [
            {
                "id": "core",
                "name": "总裁核心",
                "floors": [],
                "walk": walk_out,
                "walls": walls_out,
                "glass": glass,
                "windows": windows,
                "doors": doors,
                "covers": covers,
                "labels": [
                    {"x": landmarks["westLane2"]["x"], "y": landmarks["westLane2"]["y"], "text": "浮力长廊"},
                    {"x": landmarks["elev"]["x"], "y": landmarks["elev"]["y"], "text": "电梯"},
                    {"x": landmarks["foyer"]["x"], "y": landmarks["foyer"]["y"], "text": "正门大厅"},
                    {"x": landmarks["eastLane2"]["x"], "y": landmarks["eastLane2"]["y"], "text": "黑室长廊"},
                    *[dict(landmarks[name], text=text) for name, text in
                      [('buoyLane','西侧连接廊'), ('blackLane','东侧连接廊'),
                       ('buoyInterior','西侧房间'), ('westStairApproach','西楼梯口前'),
                       ('eastStairApproach','东楼梯口前')]
                      if name in landmarks],
                    {'x':round(128+black_tf['tx']-30,3), 'y':round(128+black_tf['ty']+45,3),
                     'text':'东房间：源封块，内部缺失'},
                    {"x": round((hall_x0 + hall_x1) / 2 + CAT_OFFSET, 3), "y": round(-8 + CAT_OFFSET, 3), "text": "总裁室"},
                    {"x": landmarks["h2"]["x"], "y": landmarks["h2"]["y"], "text": "H2"},
                    {"x": landmarks["h4"]["x"], "y": landmarks["h4"]["y"], "text": "H4"},
                ],
            }
        ],
        "landmarks": landmarks,
        "source": source,
    }

    write_catalog_js(args.out_js, catalog)

    rgb = np.zeros((rows, cols, 4), np.uint8)
    shade = np.zeros((rows, cols), np.float64)
    shade[walk] = 0.72
    shade[furn] = 0.45
    shade[walls] = 0.28
    rgb[..., 0] = (shade * 210).astype(np.uint8)
    rgb[..., 1] = (shade * 210).astype(np.uint8)
    rgb[..., 2] = (shade * 210).astype(np.uint8)
    rgb[..., 3] = np.where(cls > 0, 255, 0).astype(np.uint8)
    Image.fromarray(rgb, "RGBA").save(args.out_png)

    vis = np.zeros((rows, cols, 3), np.uint8)
    vis[walk] = (186, 186, 186)
    vis[furn] = (60, 110, 210)
    vis[walls] = (210, 55, 55)
    Image.fromarray(vis).save(os.path.join(args.qa, "mesh-class.png"))
    Image.fromarray(rgb).save(os.path.join(args.qa, "mesh-top.png"))

    rng = np.random.RandomState(42)
    qa_intervals = [[(lo / mm_to_m + z_floor, hi / mm_to_m + z_floor) for lo, hi in catalog['grid']['slabs'].get(str(i), [])] for i in range(rows * cols)]
    per = {
        name: mesh_qa.region_metrics(name, mask & ~seam_cut & ~door_adjust, cls, ground_z, qa_intervals, all_parts,
                                     ox, oy, cell, z_floor, mm_to_m, rng)
        for name, mask in [("president", m_pres), ("buoyCorridor", m_buoy), ("blackCorridor", m_black),
                           ("buoyInterior", m_buoy_room), ("blackInterior", m_black_room),
                           ("westStairApproach",m_west_stair), ("eastStairApproach",m_east_stair)]
    }
    n_all = sum(p["samples"] for p in per.values())
    occ_all = sum(p["occupancyAgree"] * p["samples"] for p in per.values()) / max(n_all, 1) if n_all else 0.0
    maes = [p["heightMaeM"] for p in per.values() if p["heightMaeM"] is not None]
    mae_all = float(np.mean(maes)) if maes else None
    def qa_region(p):
        mae = p.get("heightMaeM")
        return (
            p.get("samples", 0) >= 100
            and p.get("positiveSamples", 0) > 0
            and p.get("negativeSamples", 0) > 0
            and p.get("occupancyAgree", 0) >= 0.97
            and p.get("classificationAgree", 0) >= 0.97
            and p.get("heightSamples", 0) > 0
            and mae is not None
            and 0.0 <= mae <= 0.08
        )

    regions_ok = {name: bool(qa_region(p)) for name, p in per.items()}
    ref_passed = all(regions_ok.values()) and occ_all >= 0.97 and (mae_all is not None and mae_all <= 0.08)
    metrics = {
        "catalogSha256": sha256_file(args.out_js),
        "topImageSha256": sha256_file(args.out_png),
        "sourceSha256": source_sha,
        "reference": {
            "kind": "source-triangle-samples",
            "samples": n_all,
            "occupancyAgree": round(occ_all, 4),
            "heightMaeM": None if mae_all is None else round(mae_all, 4),
            "heightMaeMm": None if mae_all is None else round(mae_all / mm_to_m, 4),
            "hallWmmSrc": hall_wmm,
            "hallWmmCat": catalog["hallWmm"],
            "zFloorMm": z_floor,
            "zCeilMm": z_roof,
            "clearMm": clear_mm,
            "ceilingM": round(ceiling_m, 3),
            "passed": bool(ref_passed),
            "perRegion": per,
            "heightHow": "serialized grid.slabs vs independent scalar source intersections; includes missing/extra obstacles and bottom/top errors",
            "assemblyCutCells": int(seam_cut.sum()),
            "assemblyCutsExcluded": False,
            "doorCalibrationCells": int(door_adjust.sum()),
            "doorCalibrationsExcluded": True,
            "doorCalibrations": door_records,
        },
        "regions": regions_ok,
        "source": {
            "extractRev": EXTRACT_REV,
            "geometryRevision": source["geometryRevision"],
            "zFloorMm": z_floor,
            "hallWmm": hall_wmm,
            "ceilingM": round(ceiling_m, 3),
            "seams": seams,
        },
    }
    mp = os.path.join(args.qa, "mesh-metrics.json")
    with open(mp, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)
    print("wrote", args.out_js, args.out_png, mp, "elapsed", round(time.time() - t0, 2))
    print("origin", origin_mm_x, origin_mm_y, "extent", xmax, ymax, "oldDelta", source["oldOriginDeltaMm"])
    print("walk", int(walk.sum()), "walls", int(walls.sum()), "furn", int(furn.sum()), "covers", len(covers))
    print("glass", len(glass), "windows", len(windows), "doors", len(doors))
    print("landmarks", {k: (landmarks[k]["x"], landmarks[k]["y"]) for k in landmarks})
    print("hits", catalog["hits"], "passed", ref_passed)


if __name__ == "__main__":
    main()
