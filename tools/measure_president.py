# -*- coding: utf-8 -*-
"""Exact floor/ceiling/hall-width from president mesh (not histogram bins)."""
from __future__ import print_function

import argparse
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import mesh3mf  # noqa: E402
import mesh_raster  # noqa: E402


def to_view(verts):
    v = np.asarray(verts, dtype=np.float64).copy()
    v[:, 1] *= -1.0
    return v


def cluster_z(z, w, tol=0.02):
    """Greedy area-weighted clusters of exact Z values."""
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
        groups.append({"z": float(acc_z / acc_w), "weight": float(acc_w), "n": int(j - i), "z0": float(z[i]), "z1": float(z[j - 1])})
        i = j
    groups.sort(key=lambda g: -g["weight"])
    return groups


def horiz_faces(verts, tris, nz_min=0.95):
    V = np.asarray(verts, dtype=np.float64)
    T = np.asarray(tris, dtype=np.int32)
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    n = np.cross(b - a, c - a)
    ln = np.linalg.norm(n, axis=1)
    ok = ln > 1e-18
    n = n[ok]
    ln = ln[ok]
    a, b, c = a[ok], b[ok], c[ok]
    nz = n[:, 2] / ln
    horiz = np.abs(nz) >= nz_min
    cen = (a[horiz] + b[horiz] + c[horiz]) / 3.0
    area = 0.5 * ln[horiz]
    sign = np.sign(nz[horiz])
    return cen, area, sign


def color_class(cls):
    rgb = np.zeros(cls.shape + (3,), np.uint8)
    rgb[cls == 1] = (186, 186, 186)
    rgb[cls == 2] = (210, 55, 55)
    rgb[cls == 3] = (60, 110, 210)
    rgb[cls == 4] = (40, 180, 90)  # window opening (annotation later)
    return rgb


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--qa", default="tmp-maps/qa/president-diag")
    ap.add_argument("--cell", type=float, default=0.25)
    args = ap.parse_args()
    os.makedirs(args.qa, exist_ok=True)

    ar = mesh3mf.Archive3MF(args.model)
    parts = ar.assemble_root(6, apply_build=False)
    ar.close()
    by_id = {p["objectid"]: p for p in parts}
    shell = by_id[4]
    inn = by_id[5]

    out = {"unit": "millimeter", "root_id": 6}

    for name, p in (("shell4", shell), ("inner5", inn)):
        cen, area, sign = horiz_faces(p["verts"], p["tris"], 0.95)
        up = cluster_z(cen[sign > 0, 2], area[sign > 0]) if np.any(sign > 0) else []
        dn = cluster_z(cen[sign < 0, 2], area[sign < 0]) if np.any(sign < 0) else []
        out[name] = {
            "bbox": {
                "xmin": float(p["verts"][:, 0].min()),
                "xmax": float(p["verts"][:, 0].max()),
                "ymin": float(p["verts"][:, 1].min()),
                "ymax": float(p["verts"][:, 1].max()),
                "zmin": float(p["verts"][:, 2].min()),
                "zmax": float(p["verts"][:, 2].max()),
            },
            "horiz_up_z": up[:10],
            "horiz_down_z": dn[:10],
        }
        print(name, "bbox z", out[name]["bbox"]["zmin"], out[name]["bbox"]["zmax"])
        print("  up", [(round(g["z"], 5), round(g["weight"], 1)) for g in up[:8]])
        print("  dn", [(round(g["z"], 5), round(g["weight"], 1)) for g in dn[:8]])

    # Floor: largest interior upward horizontal cluster near inner zmin, not the outer plate.
    floor_groups = out["shell4"]["horiz_up_z"] + out["inner5"]["horiz_up_z"]
    zmin_shell = out["shell4"]["bbox"]["zmin"]
    zmax_shell = out["shell4"]["bbox"]["zmax"]
    interior_floor = [g for g in floor_groups if g["z"] > zmin_shell + 0.3]
    floor = max(interior_floor, key=lambda g: g["weight"]) if interior_floor else floor_groups[0]
    z_floor = floor["z"]
    # Ceiling underside: largest downward faces near shell top
    ceil_dn = [g for g in out["shell4"]["horiz_down_z"] if g["z"] > z_floor + 5.0]
    z_ceil_under = ceil_dn[0]["z"] if ceil_dn else zmax_shell
    # Outer roof top
    roof_up = [g for g in out["shell4"]["horiz_up_z"] if g["z"] > zmax_shell - 0.5]
    z_roof = roof_up[0]["z"] if roof_up else zmax_shell

    print("z_floor", z_floor, "from", floor)
    print("z_ceil_under", z_ceil_under, "z_roof", z_roof, "zmax", zmax_shell)
    print("clear_under_mm", z_ceil_under - z_floor, "roof_from_floor_mm", z_roof - z_floor, "total_mm", zmax_shell - zmin_shell)

    # Raster at 0.25mm for hall inner/outer width
    vs = to_view(shell["verts"])
    vi = to_view(inn["verts"])
    xmin = float(min(vs[:, 0].min(), vi[:, 0].min()))
    xmax = float(max(vs[:, 0].max(), vi[:, 0].max()))
    ymin = float(min(vs[:, 1].min(), vi[:, 1].min()))
    ymax = float(max(vs[:, 1].max(), vi[:, 1].max()))
    cell = args.cell
    ox, oy, cols, rows = mesh_raster.grid_from_bbox(xmin, xmax, ymin, ymax, cell, pad=2)
    print("grid", cols, rows, "cell", cell)
    c4, n4, x4 = mesh_raster.raster_height(vs, shell["tris"], ox, oy, cell, cols, rows)
    c5, n5, x5 = mesh_raster.raster_height(vi, inn["tris"], ox, oy, cell, cols, rows)
    cover = c4 | c5
    zmax = np.full((rows, cols), -np.inf)
    zmin = np.full((rows, cols), np.inf)
    zmax[c4] = x4[c4]
    zmin[c4] = n4[c4]
    both = c4 & c5
    zmax[both] = np.maximum(zmax[both], x5[both])
    zmin[both] = np.minimum(zmin[both], n5[both])
    only5 = c5 & ~c4
    zmax[only5] = x5[only5]
    zmin[only5] = n5[only5]

    height = np.zeros((rows, cols), np.float64)
    height[cover] = zmax[cover] - z_floor
    # obstacle top excluding roof: if zmax near roof, use next... we only have min/max.
    # Use: if cell zmax > z_ceil_under - 0.2, treat as reaching ceiling (wall/roof)
    near_roof = cover & (zmax >= z_ceil_under - 0.15)
    furn = c5 & ~near_roof
    # wall: shell cells that are thick in Z or high, minus large interior roof field
    thick = cover & ((zmax - zmin) > (z_ceil_under - z_floor) * 0.55)
    # interior roof cells: near_roof and not on the thin outer ring
    # classify using mid-height occupancy via zmin below floor+1 and zmax above mid
    mid = z_floor + 0.45 * (z_ceil_under - z_floor)
    wallish = cover & (zmin <= z_floor + 1.0) & (zmax >= mid)
    # shell outline: cells whose 4-neigh has empty
    from numpy.lib.stride_tricks import as_strided  # noqa: F401

    walk_core = cover & ~c5 & near_roof & ~wallish
    # refine: a cell is wall if cover and not furniture and not a wide interior (erode)
    footprint = cover.copy()
    # binary erosion 1 cell ~ wall thickness search
    pad = np.pad(footprint, 1, constant_values=False)
    inner = pad[1:-1, 1:-1] & pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:]
    shell_ring = footprint & ~inner
    # interior partitions: wallish inside, not the outer ring, not furniture
    partition = wallish & inner & ~c5
    walls = shell_ring | partition
    furn = c5 & ~walls
    walk = footprint & ~walls & ~furn

    cls = np.zeros((rows, cols), np.uint8)
    cls[walk] = 1
    cls[walls] = 2
    cls[furn] = 3
    Image.fromarray(color_class(cls)).save(os.path.join(args.qa, "president-class.png"))
    hcol = np.zeros((rows, cols, 3), np.uint8)
    if cover.any():
        hv = height[cover]
        t = np.clip((height - 0) / max(float(hv.max()), 1e-6), 0, 1)
        hcol[cover, 0] = (40 + t[cover] * 200).astype(np.uint8)
        hcol[cover, 1] = (40 + (1 - np.abs(t[cover] - 0.5) * 2) * 160).astype(np.uint8)
        hcol[cover, 2] = (40 + (1 - t[cover]) * 200).astype(np.uint8)
    Image.fromarray(hcol).save(os.path.join(args.qa, "president-height-floor.png"))

    # Hall inner/outer width: rows through hall (view y around 0 to 40 = south of north wall)
    # Hall in view: roughly x in [-20, 20]? wait X±56 is full including corridors.
    # From top12 hall x188-325 at 0.5mm with origin 256+X/0.5:
    # X_hall = (px-256)*0.5 -> (188-256)*0.5=-34, (325-256)*0.5=34.5
    # Y_model = (256-py)*0.5; view y = -Y_model = py*0.5 - 128
    # hall py 202-359 -> view y 202*0.5-128=-27, 359*0.5-128=51.5
    def x_span_at_y(mask, y0, y1):
        r0 = int(np.floor((y0 - oy) / cell))
        r1 = int(np.floor((y1 - oy) / cell))
        r0 = max(0, r0)
        r1 = min(rows - 1, r1)
        best = None
        for r in range(r0, r1 + 1):
            idx = np.where(mask[r])[0]
            if len(idx) < 4:
                continue
            span = (idx.max() - idx.min() + 1) * cell
            inner_runs = []
            s = None
            row = mask[r]
            for i, v in enumerate(row.tolist()):
                if v and s is None:
                    s = i
                if not v and s is not None:
                    inner_runs.append((s, i))
                    s = None
            if s is not None:
                inner_runs.append((s, cols))
            longest = max(inner_runs, key=lambda t: t[1] - t[0]) if inner_runs else None
            rec = {
                "y": oy + (r + 0.5) * cell,
                "outer_mm": float(span),
                "xmin": ox + idx.min() * cell,
                "xmax": ox + (idx.max() + 1) * cell,
            }
            if longest:
                rec["inner_run_mm"] = (longest[1] - longest[0]) * cell
            if best is None or rec["outer_mm"] > best["outer_mm"]:
                best = rec
        return best

    hall_outer = x_span_at_y(footprint, -20, 40)
    hall_walk = x_span_at_y(walk, -20, 40)
    hall_inner_clear = x_span_at_y(walk | furn, -20, 40)
    print("hall_outer", hall_outer)
    print("hall_walk", hall_walk)
    print("hall_inner_clear", hall_inner_clear)

    # west corridor x span near north
    west = x_span_at_y(footprint, -80, -50)
    east = x_span_at_y(footprint, 50, 80)
    print("west_north", west)
    print("east_south", east)

    HALL_M = 18.4
    hall_w = hall_outer["outer_mm"] if hall_outer else 68.5
    # Prefer inner wall-to-wall if we can see two wall bands. Outer is the 七字 hall block.
    mm_to_m = HALL_M / hall_w
    clear_mm = z_ceil_under - z_floor
    ceiling_m = clear_mm * mm_to_m
    roof_m = (z_roof - z_floor) * mm_to_m
    total_m = (zmax_shell - zmin_shell) * mm_to_m
    print("hallWmm", hall_w, "mmToM", mm_to_m, "ceilingM_under", ceiling_m, "roofM", roof_m, "totalM", total_m)

    out.update(
        {
            "z_floor_mm": z_floor,
            "z_floor_cluster": floor,
            "z_ceil_under_mm": z_ceil_under,
            "z_roof_mm": z_roof,
            "z_shell_min_mm": zmin_shell,
            "z_shell_max_mm": zmax_shell,
            "clear_under_mm": clear_mm,
            "hall_outer": hall_outer,
            "hall_walk": hall_walk,
            "hall_inner_clear": hall_inner_clear,
            "west_north": west,
            "east_south": east,
            "hallWmm_outer": hall_w,
            "mmToM_if_outer_is_18.4": mm_to_m,
            "ceilingM_under_if_outer": ceiling_m,
            "roofM_if_outer": roof_m,
            "totalM_if_outer": total_m,
            "criterion": {
                "floor": "area-weighted mean Z of largest |nz|>=0.95 upward cluster with z > shell.zmin+0.3mm (skip outer plate)",
                "ceil_under": "largest |nz|>=0.95 downward cluster with z > floor+5mm (shell inner soffit)",
                "roof": "largest upward cluster within 0.5mm of shell.zmax",
                "hallWmm": "outer footprint X-span through hall Y band (view y -20..40); 18.4m maps to this outer hall width",
                "walls": "footprint ring plus interior cells spanning floor to mid-height that are not inner-object furniture",
                "covers": "inner object5 cells not classified wall; zh = zmax - z_floor",
            },
        }
    )
    path = os.path.join(args.qa, "president-measure.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    print("wrote", path)


if __name__ == "__main__":
    main()
