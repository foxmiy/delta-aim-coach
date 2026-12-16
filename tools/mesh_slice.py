# -*- coding: utf-8 -*-
"""Raster triangles that occupy a Z band (vertical walls/furniture), not roof/floor."""
from __future__ import print_function

import numpy as np

from mesh_raster import raster_height


def filter_band(verts, tris, z_lo, z_hi, max_abs_nz=None):
    V = np.asarray(verts, dtype=np.float64)
    T = np.asarray(tris, dtype=np.int32)
    if len(T) == 0:
        return T
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    zn = np.minimum(np.minimum(a[:, 2], b[:, 2]), c[:, 2])
    zx = np.maximum(np.maximum(a[:, 2], b[:, 2]), c[:, 2])
    hit = (zn <= z_hi) & (zx >= z_lo)
    if max_abs_nz is not None:
        n = np.cross(b - a, c - a)
        ln = np.linalg.norm(n, axis=1)
        nz = np.zeros(len(T))
        ok = ln > 1e-18
        nz[ok] = n[ok, 2] / ln[ok]
        hit &= np.abs(nz) <= max_abs_nz
    return T[hit]


def raster_band(verts, tris, z_lo, z_hi, origin_x, origin_y, cell, cols, rows, max_abs_nz=0.72):
    T = filter_band(verts, tris, z_lo, z_hi, max_abs_nz=max_abs_nz)
    cover, _, _ = raster_height(verts, T, origin_x, origin_y, cell, cols, rows)
    return cover
