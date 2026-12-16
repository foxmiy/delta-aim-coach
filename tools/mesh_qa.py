# -*- coding: utf-8 -*-
"""Compare emitted obstacle intervals with independent source triangle rays."""
import numpy as np

from mesh_columns import source_intervals_at


def region_metrics(name, mask, cls, ground_z, intervals, parts, ox, oy, cell, z_floor, scale, rng, count=160):
    groups = [(mask & (cls >= 2)), (mask & (cls == 1)), (mask & (cls == 0))]
    indices = []
    for group, n in zip(groups, [count // 2, count // 4, count // 4]):
        flat = np.flatnonzero(group)
        if len(flat):
            indices.extend(rng.choice(flat, min(n, len(flat)), replace=False).tolist())
    agrees, classes, errors, floor_errors = [], [], [], []
    positive, negative = 0, 0
    examples = []
    structural = [p for p in parts if p.get('role', 'structure' if p['objectid'] in (4, 23, 19) else 'contents') == 'structure']
    for i in indices:
        r, c = divmod(i, cls.shape[1])
        x, y = ox + (c + .5) * cell, oy + (r + .5) * cell
        solid = source_intervals_at(parts, x, y)
        shell = source_intervals_at(structural, x, y)
        floor = ground_z[r, c] if np.isfinite(ground_z[r, c]) else z_floor
        src = [(max(lo, floor), hi) for lo, hi in solid if hi > floor + .04]
        pred = intervals[i]
        src_obs, pred_obs = bool(src), bool(pred)
        positive += int(src_obs)
        negative += int(not src_obs)
        agrees.append(src_obs == pred_obs)
        foot = any(lo < floor + .35 / scale for lo, hi in src)
        is_shell = any(lo < floor + .35 / scale and hi > floor + .04 for lo, hi in shell)
        expected = (2 if is_shell else 3) if foot else (1 if np.isfinite(ground_z[r, c]) else (2 if src else 0))
        classes.append(expected == int(cls[r, c]))
        # Include missed and extra obstacles; never filter to both-positive only.
        if src_obs or pred_obs:
            src_top = max((hi - z_floor) * scale for lo, hi in src) if src else 0
            pred_top = max((hi - z_floor) * scale for lo, hi in pred) if pred else 0
            err = abs(src_top - pred_top)
            if len(src) == len(pred):
                err = max([err] + [abs(a - b) * scale for aa, bb in zip(src, pred) for a, b in zip(aa, bb)])
            errors.append(err)
            if err > .08:
                examples.append({'x': round(x, 3), 'y': round(y, 3), 'errorM': round(err, 4)})
        if np.isfinite(ground_z[r, c]):
            tops = [hi for lo, hi in shell]
            if tops:
                floor_errors.append(min(abs(top - floor) for top in tops) * scale)
    out = {
        'samples': len(indices), 'positiveSamples': positive, 'negativeSamples': negative,
        'occupancyAgree': round(float(np.mean(agrees)), 4) if agrees else 0,
        'classificationAgree': round(float(np.mean(classes)), 4) if classes else 0,
        'heightSamples': len(errors),
        'heightMaeM': round(float(np.mean(errors)), 4) if errors else None,
        'heightMaxErrorM': round(float(np.max(errors)), 4) if errors else None,
        'floorMaeM': round(float(np.mean(floor_errors)), 4) if floor_errors else None,
        'mismatches': examples[:12],
    }
    out['passed'] = (out['samples'] >= 100 and positive > 0 and negative > 0
                     and out['occupancyAgree'] >= .97 and out['classificationAgree'] >= .97
                     and out['heightMaeM'] is not None and out['heightMaeM'] <= .08)
    print('metrics', name, out)
    return out
