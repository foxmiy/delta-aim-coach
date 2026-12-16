# -*- coding: utf-8 -*-
"""President-only mesh diagnostics: floor/ceiling Z, orientation, height maps."""
from __future__ import print_function

import argparse
import json
import os
import sys
import time

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import mesh3mf  # noqa: E402
import mesh_raster  # noqa: E402


def save_npy_cache(path, parts):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    payload = {}
    for i, p in enumerate(parts):
        payload["%d_verts" % i] = p["verts"]
        payload["%d_tris" % i] = p["tris"]
        payload["%d_id" % i] = np.array([p["objectid"]], np.int32)
    np.savez_compressed(path, **payload)


def z_peaks(z, w, bins=80):
    if len(z) == 0:
        return []
    lo, hi = float(z.min()), float(z.max())
    hist, edges = np.histogram(z, bins=bins, range=(lo, hi), weights=w)
    peaks = []
    for i in range(0, len(hist)):
        left = hist[i - 1] if i > 0 else hist[i]
        right = hist[i + 1] if i + 1 < len(hist) else hist[i]
        if hist[i] >= left and hist[i] >= right and hist[i] > hist.max() * 0.04:
            peaks.append(
                {
                    "z": float(0.5 * (edges[i] + edges[i + 1])),
                    "weight": float(hist[i]),
                }
            )
    peaks.sort(key=lambda p: -p["weight"])
    return peaks[:8]


def colorize_height(z, cover):
    img = np.zeros(cover.shape + (3,), np.uint8)
    if not cover.any():
        return img
    vals = z[cover]
    lo, hi = float(np.percentile(vals, 1)), float(np.percentile(vals, 99))
    t = np.zeros(cover.shape, np.float64)
    t[cover] = (z[cover] - lo) / max(hi - lo, 1e-9)
    t = np.clip(t, 0, 1)
    img[cover, 0] = (40 + t[cover] * 200).astype(np.uint8)
    img[cover, 1] = (40 + (1 - np.abs(t[cover] - 0.5) * 2) * 160).astype(np.uint8)
    img[cover, 2] = (40 + (1 - t[cover]) * 200).astype(np.uint8)
    return img


def to_view(verts):
    """Model X -> view x, model Y -> -y (spec)."""
    v = np.asarray(verts, dtype=np.float64).copy()
    v[:, 1] *= -1.0
    return v


def splat_vertices(verts, origin_x, origin_y, cell, cols, rows):
    occ = np.zeros((rows, cols), np.uint8)
    ix = np.floor((verts[:, 0] - origin_x) / cell).astype(np.int32)
    iy = np.floor((verts[:, 1] - origin_y) / cell).astype(np.int32)
    m = (ix >= 0) & (ix < cols) & (iy >= 0) & (iy < rows)
    occ[iy[m], ix[m]] = 1
    return occ


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--cache", default="tmp-maps/mesh-cache")
    ap.add_argument("--qa", default="tmp-maps/qa/president-diag")
    ap.add_argument("--cell", type=float, default=0.5)
    ap.add_argument("--top12", default="tmp-maps/3mf-extract/Metadata_top_12.png")
    args = ap.parse_args()
    t0 = time.time()
    os.makedirs(args.qa, exist_ok=True)
    os.makedirs(args.cache, exist_ok=True)
    cache_path = os.path.join(args.cache, "president_obj52.npz")

    ar = mesh3mf.Archive3MF(args.model)
    unit = ar.root["unit"]
    parts = ar.assemble_root(6, apply_build=False)
    ar.close()
    print("unit", unit, "parts", [(p["objectid"], len(p["verts"]), len(p["tris"])) for p in parts])
    save_npy_cache(cache_path, parts)

    report = {
        "unit": unit,
        "root_id": 6,
        "parts": [],
        "note": "build-item plate transform NOT applied; local object-6 space",
    }
    all_view = []
    z_all = []
    w_all = []
    for p in parts:
        bb = {
            "xmin": float(p["verts"][:, 0].min()),
            "xmax": float(p["verts"][:, 0].max()),
            "ymin": float(p["verts"][:, 1].min()),
            "ymax": float(p["verts"][:, 1].max()),
            "zmin": float(p["verts"][:, 2].min()),
            "zmax": float(p["verts"][:, 2].max()),
        }
        zz, ww = mesh_raster.horizontal_face_z(p["verts"], p["tris"])
        peaks = z_peaks(zz, ww) if len(zz) else []
        rec = {
            "objectid": p["objectid"],
            "path": p["path"],
            "component_transform": p["transform"],
            "verts": int(len(p["verts"])),
            "tris": int(len(p["tris"])),
            "bbox": bb,
            "horiz_peaks_z_mm": peaks,
        }
        report["parts"].append(rec)
        print(
            "part", p["objectid"], "bbox", bb, "horiz_peaks", [(round(x["z"], 3), int(x["weight"])) for x in peaks[:5]]
        )
        all_view.append(to_view(p["verts"]))
        if len(zz):
            z_all.append(zz)
            w_all.append(ww)

    Vv = np.concatenate(all_view, axis=0)
    xmin, xmax = float(Vv[:, 0].min()), float(Vv[:, 0].max())
    ymin, ymax = float(Vv[:, 1].min()), float(Vv[:, 1].max())
    zmin = min(r["bbox"]["zmin"] for r in report["parts"])
    zmax = max(r["bbox"]["zmax"] for r in report["parts"])
    print("view bbox X", xmin, xmax, "Y", ymin, ymax, "Z", zmin, zmax, "dZ", zmax - zmin)
    report["view_bbox"] = {"xmin": xmin, "xmax": xmax, "ymin": ymin, "ymax": ymax, "zmin": zmin, "zmax": zmax}
    report["total_height_mm"] = zmax - zmin

    if z_all:
        zz = np.concatenate(z_all)
        ww = np.concatenate(w_all)
        peaks = z_peaks(zz, ww, bins=120)
        report["horiz_peaks_combined"] = peaks
        print("combined horiz peaks z mm", [(round(p["z"], 4), round(p["weight"], 1)) for p in peaks])
        # lowest / highest significant peaks as floor / ceiling candidates
        zs = sorted(p["z"] for p in peaks)
        report["z_floor_candidate_mm"] = zs[0]
        report["z_ceil_candidate_mm"] = zs[-1]
        report["clear_mm_peak_span"] = zs[-1] - zs[0]
        print("floor_cand", zs[0], "ceil_cand", zs[-1], "span", zs[-1] - zs[0])

    cell = args.cell
    ox, oy, cols, rows = mesh_raster.grid_from_bbox(xmin, xmax, ymin, ymax, cell, pad=2)
    print("grid", cols, rows, "origin", ox, oy, "cell", cell)

    # fast vertex splat for orientation (not occupancy truth)
    splat = np.zeros((rows, cols), np.uint8)
    for vv in all_view:
        splat |= splat_vertices(vv, ox, oy, cell, cols, rows)
    vis = np.zeros((rows, cols, 3), np.uint8)
    vis[splat > 0] = (210, 210, 210)
    # mark +X red, +Y green in view space
    cx = int((0 - ox) / cell)
    cy = int((0 - oy) / cell)
    if 0 <= cy < rows and 0 <= cx < cols:
        vis[max(0, cy - 1) : min(rows, cy + 2), max(0, cx) : min(cols, cx + int(8 / cell))] = (200, 40, 40)
        vis[max(0, cy) : min(rows, cy + int(8 / cell)), max(0, cx - 1) : min(cols, cx + 2)] = (40, 180, 60)
    Image.fromarray(vis).save(os.path.join(args.qa, "president-vertex-splat.png"))
    print("wrote vertex splat")

    t1 = time.time()
    layers = []
    for p in parts:
        vv = to_view(p["verts"])
        print("raster object", p["objectid"], "tris", len(p["tris"]))
        cover, zn, zx = mesh_raster.raster_height(vv, p["tris"], ox, oy, cell, cols, rows)
        print("  covered", int(cover.sum()), "z", float(zn[cover].min()) if cover.any() else None, float(zx[cover].max()) if cover.any() else None)
        layers.append((cover, zn, zx))
        Image.fromarray(colorize_height(zx, cover)).save(
            os.path.join(args.qa, "president-obj%s-zmax.png" % p["objectid"])
        )
        thick = np.zeros(cover.shape, np.float64)
        thick[cover] = zx[cover] - zn[cover]
        Image.fromarray(colorize_height(thick, cover)).save(
            os.path.join(args.qa, "president-obj%s-thickness.png" % p["objectid"])
        )
    cover, zmin_g, zmax_g = mesh_raster.merge_layers(layers)
    Image.fromarray(colorize_height(zmax_g, cover)).save(os.path.join(args.qa, "president-zmax.png"))
    height_from_floor = np.zeros_like(zmax_g)
    zfloor = report.get("z_floor_candidate_mm", zmin)
    height_from_floor[cover] = zmax_g[cover] - zfloor
    Image.fromarray(colorize_height(height_from_floor, cover)).save(os.path.join(args.qa, "president-height-from-floor-cand.png"))
    print("raster s", round(time.time() - t1, 2))

    # hall inner width at mid Z: cells whose zmax near ceil and a walkable hole
    hall_w = None
    if cover.any():
        # rows through middle of occupancy
        ys, xs = np.where(cover)
        y_mid = int(np.median(ys))
        row = cover[y_mid]
        idx = np.where(row)[0]
        if len(idx):
            # longest interior empty gap? use filled span of this row as outer; inner hall = largest True run after removing thin
            runs = []
            s = None
            for i, v in enumerate(row.tolist()):
                if v and s is None:
                    s = i
                if not v and s is not None:
                    runs.append((s, i))
                    s = None
            if s is not None:
                runs.append((s, len(row)))
            if runs:
                a, b = max(runs, key=lambda r: r[1] - r[0])
                hall_w = (b - a) * cell
                report["midrow_filled_span_mm"] = hall_w
                report["midrow_y_view"] = oy + (y_mid + 0.5) * cell
                print("mid-row filled span mm", hall_w, "y", report["midrow_y_view"])

    # orientation vs top_12 occupancy (independent PNG, not generated grid)
    if os.path.isfile(args.top12):
        arr = np.array(Image.open(args.top12).convert("RGB"))
        g = arr.mean(axis=2) > 28
        # our cover in view space; try identity placement by matching bbox of occupancy
        ty, tx = np.where(g)
        tbox = (int(tx.min()), int(ty.min()), int(tx.max()), int(ty.max()))
        cy_, cx_ = np.where(cover)
        cbox = (int(cx_.min()), int(cy_.min()), int(cx_.max()), int(cy_.max()))
        report["top12_occ_bbox_px"] = tbox
        report["mesh_cover_bbox_cell"] = cbox
        report["mesh_cover_span_mm"] = [
            (cbox[2] - cbox[0] + 1) * cell,
            (cbox[3] - cbox[1] + 1) * cell,
        ]
        report["top12_span_mm_if_0.5"] = [(tbox[2] - tbox[0] + 1) * 0.5, (tbox[3] - tbox[1] + 1) * 0.5]
        print("top12 occ bbox px", tbox, "span mm@0.5", report["top12_span_mm_if_0.5"])
        print("mesh cover bbox cell", cbox, "span mm", report["mesh_cover_span_mm"])
        # paint side-by-side scaled cover vs top12 crop
        crop = arr[tbox[1] : tbox[3] + 1, tbox[0] : tbox[2] + 1]
        sub = cover[cbox[1] : cbox[3] + 1, cbox[0] : cbox[2] + 1]
        h = np.zeros(sub.shape + (3,), np.uint8)
        h[sub] = (200, 200, 200)
        Image.fromarray(crop).save(os.path.join(args.qa, "ref-top12-crop.png"))
        Image.fromarray(h).save(os.path.join(args.qa, "mesh-cover-crop.png"))

    report["cell_mm"] = cell
    report["origin_view"] = [ox, oy]
    report["cols"] = cols
    report["rows"] = rows
    report["elapsed_s"] = round(time.time() - t0, 2)
    with open(os.path.join(args.qa, "president-diag.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print("wrote", os.path.join(args.qa, "president-diag.json"), "elapsed", report["elapsed_s"])


if __name__ == "__main__":
    main()
