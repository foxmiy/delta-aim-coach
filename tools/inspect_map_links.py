# -*- coding: utf-8 -*-
"""Inspect named connector meshes without treating print layouts as assembly."""
import argparse
import os
import sys
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import mesh3mf
import mesh_raster
import extract_studio_map as extract


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--model', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--roots', nargs='+', type=int, default=[8, 10])
    ap.add_argument('--floor', type=float)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=False)
    ar = mesh3mf.Archive3MF(args.model)
    config = ET.fromstring(ar.zf.read('Metadata/model_settings.config'))
    for root in args.roots:
        parts = ar.assemble_root(root, apply_build=False)
        record = config.find("object[@id='%d']" % root)
        name = record.find("metadata[@key='name']").attrib['value']
        p = dict(parts[0])
        verts, tris = [], []
        for part in parts:
            tris.append(part['tris'] + sum(len(v) for v in verts))
            verts.append(part['verts'])
        p['verts'], p['tris'] = np.concatenate(verts), np.concatenate(tris)
        cache = {}
        for index, part in enumerate(parts):
            cache['v%d' % index] = part['verts']
            cache['t%d' % index] = part['tris']
            cache['id%d' % index] = np.array([part['objectid']], dtype=np.int32)
        np.savez_compressed(os.path.join(args.out, 'root%d.npz' % root), **cache)
        floor = args.floor if args.floor is not None else extract.pick_floor(parts[0]['verts'], parts[0]['tris'])
        peaks = extract.cluster_z(*extract.horiz_up_z(p['verts'], p['tris']))
        print('root', root, name, 'floor', floor, 'up surfaces',
              [(round(g['z'], 3), round(g['weight'], 1)) for g in peaks[:10]], flush=True)
        v = extract.to_view(p['verts'])
        lo, hi = mesh_raster.used_bbox(v, p['tris'])
        ox, oy, cols, rows = mesh_raster.grid_from_bbox(lo[0], hi[0], lo[1], hi[1], .5, 1)
        f, z, n, _ = mesh_raster.raster_hits(v, p['tris'], ox, oy, .5, cols, rows)
        columns = mesh_raster.solid_columns(f, z, n, rows, cols)
        for relative in (.4, 1.2, 2.0):
            level = floor + relative / (18.4 / 69.5)
            solid = np.array([any(a <= level <= b for a, b in iv) for iv in columns]).reshape(rows, cols)
            top = np.array([max((b for a, b in iv), default=-np.inf) for iv in columns]).reshape(rows, cols)
            rgb = np.full((rows, cols, 3), 248, dtype=np.uint8)
            rgb[np.isfinite(top)] = [190, 195, 198]
            rgb[solid] = [48, 58, 66]
            im = Image.fromarray(rgb).resize((cols * 3, rows * 3), Image.Resampling.NEAREST)
            draw = ImageDraw.Draw(im)
            for x in range(-70, 72, 10):
                px = round((x - ox) / .5 * 3)
                draw.line((px, 0, px, rows * 3), fill=(160, 185, 195))
                draw.text((px + 2, 20), str(x), fill=(160, 25, 25))
            for y in range(-30, 40, 10):
                py = round((y - oy) / .5 * 3)
                draw.line((0, py, cols * 3, py), fill=(160, 185, 195))
                draw.text((2, py + 2), str(y), fill=(160, 25, 25))
            draw.text((4, 4), '%s root%d view(X,-Y), slice %.1fm' % (name, root, relative), fill=(0, 0, 0))
            im.save(os.path.join(args.out, 'root%d-slice%d.png' % (root, int(relative * 100))))
    ar.close()


if __name__ == '__main__':
    main()
