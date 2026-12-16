# -*- coding: utf-8 -*-
"""Fixture tests for 3MF parse, multi-object indices, non-AABB raster, measured heights."""
from __future__ import print_function

import io
import os
import sys
import tempfile
import unittest
import zipfile

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)

import mesh3mf  # noqa: E402
import mesh_raster  # noqa: E402
import mesh_columns  # noqa: E402
import mesh_qa  # noqa: E402
import extract_studio_map as extract  # noqa: E402


def _model_xml(body):
    return (
        b'<?xml version="1.0" encoding="UTF-8"?>\n'
        b'<model unit="millimeter" xml:lang="en-US" '
        b'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" '
        b'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">\n'
        + body
        + b"\n</model>\n"
    )


def _box_object(oid, x0, y0, z0, x1, y1, z1):
    """Axis-aligned box as 12 triangles, own 0-based indices."""
    v = [
        (x0, y0, z0),
        (x1, y0, z0),
        (x1, y1, z0),
        (x0, y1, z0),
        (x0, y0, z1),
        (x1, y0, z1),
        (x1, y1, z1),
        (x0, y1, z1),
    ]
    tris = [
        (0, 1, 2),
        (0, 2, 3),
        (4, 6, 5),
        (4, 7, 6),
        (0, 4, 5),
        (0, 5, 1),
        (1, 5, 6),
        (1, 6, 2),
        (2, 6, 7),
        (2, 7, 3),
        (3, 7, 4),
        (3, 4, 0),
    ]
    verts = "".join('<vertex x="%s" y="%s" z="%s" />' % t for t in v).encode("ascii")
    tr = "".join('<triangle v1="%d" v2="%d" v3="%d" />' % t for t in tris).encode("ascii")
    return (
        b'<object id="%d" type="model"><mesh><vertices>' % oid
        + verts
        + b"</vertices><triangles>"
        + tr
        + b"</triangles></mesh></object>"
    )


def write_fixture(path):
    """Root object 1 components: obj2 floor slab + obj3 tall box offset in X."""
    root = _model_xml(
        b"<resources>"
        b'<object id="1" type="model"><components>'
        b'<component p:path="/3D/Objects/object_1.model" objectid="2" transform="1 0 0 0 1 0 0 0 1 0 0 0" />'
        b'<component p:path="/3D/Objects/object_1.model" objectid="3" transform="1 0 0 0 1 0 0 0 1 4 0 0" />'
        b"</components></object></resources>"
        b'<build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0" /></build>'
    )
    # object 2: floor 0..6 x 0..6 x 0..0.4
    # object 3 local: box 0..2 x 0..2 x 0..3  (after tx=4 -> x 4..6)
    child = _model_xml(
        b"<resources>"
        + _box_object(2, 0, 0, 0, 6, 6, 0.4)
        + _box_object(3, 0, 0, 0, 2, 2, 3.0)
        + b"</resources><build/>"
    )
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("3D/3dmodel.model", root)
        z.writestr("3D/Objects/object_1.model", child)


class Mesh3mfTests(unittest.TestCase):
    def setUp(self):
        fd, self.path = tempfile.mkstemp(suffix=".3mf")
        os.close(fd)
        write_fixture(self.path)
        self.ar = mesh3mf.Archive3MF(self.path)

    def tearDown(self):
        self.ar.close()
        os.remove(self.path)

    def test_unit_and_components(self):
        self.assertEqual(self.ar.root["unit"], "millimeter")
        comps = self.ar.root["objects"][1]["components"]
        self.assertEqual(len(comps), 2)
        self.assertEqual(comps[0]["objectid"], 2)
        self.assertEqual(comps[1]["objectid"], 3)
        self.assertTrue(comps[0]["path"].endswith("object_1.model"))

    def test_separate_indices_and_transform(self):
        parts = self.ar.assemble_root(1, apply_build=False)
        self.assertEqual(len(parts), 2)
        by = {p["objectid"]: p for p in parts}
        self.assertEqual(len(by[2]["verts"]), 8)
        self.assertEqual(len(by[3]["verts"]), 8)
        self.assertLess(int(by[3]["tris"].max()), len(by[3]["verts"]))
        # object 3 translated +4 in X, not sharing object 2 vertex buffer
        self.assertAlmostEqual(float(by[3]["verts"][:, 0].min()), 4.0, places=5)
        self.assertAlmostEqual(float(by[3]["verts"][:, 0].max()), 6.0, places=5)
        self.assertAlmostEqual(float(by[2]["verts"][:, 0].min()), 0.0, places=5)

    def test_non_aabb_raster(self):
        # thin diagonal triangle: AABB is 8x8, true coverage is a band along y=x
        verts = np.array([[0, 0, 1], [8, 8, 1], [7.4, 8.6, 1]], dtype=np.float64)
        tris = np.array([[0, 1, 2]], dtype=np.int32)
        ox, oy, cols, rows = 0.0, 0.0, 8, 8
        cover, _, _ = mesh_raster.raster_height(verts, tris, ox, oy, 1.0, cols, rows)
        # AABB fill would mark ~64; exact should be << 40 and miss corner (0,7)
        n = int(cover.sum())
        self.assertGreater(n, 3)
        self.assertLess(n, 40)
        self.assertFalse(cover[7, 0])  # far from diagonal
        self.assertTrue(cover[4, 4] or cover[3, 3] or cover[5, 5])

    def test_measured_height_not_bins(self):
        parts = self.ar.assemble_root(1, apply_build=False)
        box = [p for p in parts if p["objectid"] == 3][0]
        zspan = float(box["verts"][:, 2].max() - box["verts"][:, 2].min())
        self.assertAlmostEqual(zspan, 3.0, places=5)
        self.assertNotEqual(round(zspan, 2), 0.55)
        self.assertNotEqual(round(zspan, 2), 1.15)

    def test_floor_slab_not_wall(self):
        parts = self.ar.assemble_root(1, apply_build=False)
        floor = [p for p in parts if p["objectid"] == 2][0]
        ox, oy, cols, rows = mesh_raster.grid_from_bbox(0, 6, 0, 6, 0.5, 0)
        cover, zn, zx = mesh_raster.raster_height(floor["verts"], floor["tris"], ox, oy, 0.5, cols, rows)
        self.assertTrue(cover[6, 6])  # interior
        thick = zx[cover] - zn[cover]
        self.assertLess(float(np.median(thick)), 0.5)  # slab, not full-height wall

    def test_clip_aabb_keeps_overlap_and_z(self):
        # centroid (10/3,10/3) is outside [8,12]x[8,12]; overlap must be kept
        verts = np.array([[0.0, 0.0, 1.0], [30.0, 0.0, 4.0], [0.0, 30.0, 7.0]], dtype=np.float64)
        tris = np.array([[0, 1, 2]], dtype=np.int32)
        cv, ct = mesh_raster.clip_tris_aabb(verts, tris, 8.0, 12.0, 8.0, 12.0)
        self.assertGreaterEqual(len(ct), 1)
        used = cv[np.unique(ct.ravel())]
        self.assertGreaterEqual(used[:, 0].min(), 8.0 - 1e-9)
        self.assertLessEqual(used[:, 0].max(), 12.0 + 1e-9)
        self.assertGreaterEqual(used[:, 1].min(), 8.0 - 1e-9)
        self.assertLessEqual(used[:, 1].max(), 12.0 + 1e-9)
        # Z interpolated, not original vertex 1.0
        self.assertGreater(float(used[:, 2].min()), 1.5)
        bb = mesh_raster.used_bbox(verts, np.zeros((0, 3), np.int32))
        self.assertIsNone(bb)
        bb2 = mesh_raster.used_bbox(np.vstack([verts, [[100, 100, 0]]]), tris)
        self.assertLess(float(bb2[1][0]), 50.0)


class SolidColumnTests(unittest.TestCase):
    def test_floor_wall_and_lintel_are_separate_solids(self):
        # Descending rays: negative normal enters, positive normal exits.
        flat = np.array([0, 0, 1, 1, 2, 2, 2, 2])
        z = np.array([0, -1.2, 10.46, -1.2, 10.46, 8.86, 0, -1.2])
        nz = np.array([-1, 1, -1, 1, -1, 1, -1, 1])
        solids = mesh_raster.solid_columns(flat, z, nz, 1, 3)
        self.assertEqual(solids, [[(-1.2, 0.0)], [(-1.2, 10.46)], [(-1.2, 0.0), (8.86, 10.46)]])

    def test_full_height_solid_is_not_discarded_as_room_air(self):
        solids = mesh_raster.solid_columns(np.array([0, 0]), np.array([16.4, -1.2]), np.array([-1, 1]), 1, 1)
        self.assertEqual(solids, [[(-1.2, 16.4)]])

    def test_overlapping_parts_and_shared_triangle_edges(self):
        flat = np.zeros(8, dtype=int)
        z = np.array([4, 4, 0, 0, 3, 3, -1, -1], dtype=float)
        nz = np.array([-1, -1, 1, 1, -1, -1, 1, 1])
        self.assertEqual(mesh_raster.solid_columns(flat, z, nz, 1, 1), [[(-1.0, 4.0)]])

    def test_independent_source_rays_detect_missing_obstacles(self):
        parsed = mesh3mf.parse_model_file(_model_xml(b'<resources>' +
            _box_object(4, 0, 0, -1, 10, 10, 0) +
            _box_object(5, 2, 2, 0, 5, 5, 4) + b'</resources>'))
        parts = [dict(objectid=oid, verts=rec['verts'], tris=rec['tris']) for oid, rec in parsed['objects'].items()]
        cls, ground, intervals, _ = mesh_columns.classify(parts, 0, 0, 1, 10, 10, 0, 1)
        self.assertEqual(cls[3, 3], 3)
        self.assertEqual(cls[7, 7], 1)
        self.assertEqual(mesh_columns.source_intervals_at(parts, 3.5, 3.5), [(-1.0, 4.0)])
        metric = mesh_qa.region_metrics('fixture', np.ones((10, 10), bool), cls, ground,
                                       [[] for _ in intervals], parts, 0, 0, 1, 0, 1,
                                       np.random.RandomState(1), 160)
        self.assertLess(metric['occupancyAgree'], .97)
        self.assertGreater(metric['heightMaeM'], 1)
        self.assertFalse(metric['passed'])

    def test_suspended_treads_keep_source_top_as_walk_ground(self):
        parsed = mesh3mf.parse_model_file(_model_xml(b'<resources>' +
            _box_object(4, 0, 0, -1, 4, 4, 0) +
            _box_object(6, 1, 0, .1, 2, 4, .2) +
            _box_object(7, 2, 0, .3, 3, 4, .4) + b'</resources>'))
        # These disconnected solids belong to one structural component.
        verts, tris = [], []
        for rec in parsed['objects'].values():
            tris.extend((rec['tris'] + len(verts)).tolist())
            verts.extend(rec['verts'].tolist())
        p = dict(objectid=4, verts=np.array(verts), tris=np.array(tris))
        cls, ground, intervals, _ = mesh_columns.classify([p], 0, 0, .5, 8, 8, 0, 1)
        self.assertAlmostEqual(ground[3, 3], .2)
        self.assertAlmostEqual(ground[3, 4], .4)
        self.assertEqual(cls[3, 4], 1)
        self.assertEqual(intervals[3 * 8 + 4], [])

    def test_rectangles_bound_each_bottom_and_top(self):
        mask = np.ones((1, 6), bool)
        bottom = np.array([[0, .009, .019, .029, .039, .049]])
        thick = np.array([[.30, .309, .319, .329, .339, .349]])
        rects = extract.emit_segment_rects(mask, bottom, thick, 1, .08)
        for x, y, w, h, lo, height in rects:
            self.assertLessEqual(float(np.max(abs(bottom[y:y+h,x:x+w]-lo))), .0101)
            self.assertLessEqual(float(np.max(abs((bottom+thick)[y:y+h,x:x+w]-lo-height))), .0101)

    def test_explicit_part_role_is_not_object_number(self):
        rec = mesh3mf.parse_model_file(_model_xml(b'<resources>' + _box_object(99, 0,0,-1,4,4,0) + b'</resources>'))['objects'][99]
        part = dict(objectid=99, role='structure', verts=rec['verts'], tris=rec['tris'])
        cls, ground, _, _ = mesh_columns.classify([part],0,0,1,4,4,0,1)
        self.assertTrue(np.all(cls == 1))
        self.assertTrue(np.all(ground == 0))

    def test_selected_storey_excludes_other_floors_but_keeps_source_solid_room(self):
        raw = mesh3mf.parse_model_file(_model_xml(b'<resources>' +
            _box_object(4, 0,0,-5,4,4,-4) + _box_object(6, 0,0,-.8,4,4,0) +
            _box_object(7, 0,0,5,4,4,6) + _box_object(8, 1,1,-5,2,2,6) + b'</resources>'))
        parts = [dict(objectid=oid, role='structure', verts=rec['verts'], tris=rec['tris'],
                      zRangeMm=[-1,3]) for oid, rec in raw['objects'].items()]
        cls, ground, intervals, _ = mesh_columns.classify(parts,0,0,.5,8,8,0,1)
        self.assertEqual(cls[0,0], 1)
        self.assertAlmostEqual(ground[0,0], 0)
        self.assertEqual(intervals[0], [])
        self.assertEqual(cls[2,2], 2)
        self.assertEqual(intervals[2*8+2], [(0,3)])
        self.assertEqual(mesh_columns.source_intervals_at(parts,.25,.25), [(-.8,0)])
        self.assertEqual(mesh_columns.source_intervals_at(parts,1.25,1.25), [(-1,3)])

    def test_dimension_scale_is_explicit_and_not_changed_by_output_resolution(self):
        import studio_dimensions as dimensions
        config = dimensions.load_config(os.path.join(TOOLS, 'studio-dimensions.json'))
        raw = mesh3mf.parse_model_file(_model_xml(b'<resources>' + _box_object(4, -8,-6,-1,8,6,0) + b'</resources>'))['objects'][4]
        part = dict(verts=raw['verts'], tris=raw['tris'])
        spec = dict(config['scale'], sampleViewY=0)
        a = dimensions.measure_hall(part, spec)
        b = dimensions.measure_hall(part, spec)
        self.assertEqual(a, b)
        self.assertAlmostEqual(a['widthMm'], 16)
        self.assertAlmostEqual(dimensions.resolve_scale(config, 69.5)['mmToM'], 18.4/69.5)
        with self.assertRaises(ValueError):
            dimensions.resolve_scale(dict(config, modelUnit='meter'), 69.5)
        with self.assertRaises(ValueError):
            dimensions.resolve_scale(dict(config, scale=dict(config['scale'], status='verified')), 69.5)

    def test_oriented_dimensions_use_local_axes_and_local_floor(self):
        import studio_dimensions as dimensions
        angle = np.pi/4
        vertices = np.array([[x,y,z] for x in (0,4) for y in (0,2) for z in (3,4)], dtype=float)
        vertices[:,:2] = vertices[:,:2].dot(np.array([[np.cos(angle),np.sin(angle)],[-np.sin(angle),np.cos(angle)]]))
        result = dimensions.oriented_dimensions(vertices, angle, 2.5, .5)
        self.assertAlmostEqual(result['lengthM'], 2)
        self.assertAlmostEqual(result['widthM'], 1)
        self.assertAlmostEqual(result['heightFromGroundM'], .75)
        self.assertAlmostEqual(result['bottomAboveGroundM'], .25)
        self.assertAlmostEqual(result['thicknessM'], .5)

    def test_single_unmatched_stair_reference_does_not_rescale_the_map(self):
        import studio_dimensions as dimensions
        reference = {'id':'office-seven-steps', 'component':'president-office-entry', 'unit':'m',
                     'value':1.176, 'expectedRisers':7, 'toleranceM':.012}
        measured = {'component':'president-office-entry', 'riseM':.636, 'risers':0, 'representation':'incline'}
        result = dimensions.compare_stair(measured, reference)
        self.assertFalse(result['accepted'])
        self.assertFalse(result['applyGlobalScale'])
        self.assertAlmostEqual(result['errorM'], .54)
        with self.assertRaises(ValueError):
            dimensions.compare_stair(measured, dict(reference, component='other-room'))
        with self.assertRaises(ValueError):
            dimensions.compare_stair(measured, dict(reference, unit='cm'))

    def test_lintel_calibration_never_opens_a_wall_or_removes_its_top(self):
        bands, changed = extract.calibrate_lintel([(1.699,3.0)], 0, 1, 1, 2.05)
        self.assertEqual(bands, [(2.05,3.0)])
        self.assertTrue(changed)
        for cls, iv in [(2,[(0,3)]), (1,[(.4,3)]), (1,[(1.699,1.9)])]:
            bands, changed = extract.calibrate_lintel(iv, 0, cls, 1, 2.05)
            self.assertEqual(bands, iv)
            self.assertFalse(changed)

    def test_grid_expansion_keeps_president_cell_centres_fixed(self):
        anchor = (-56.0360031, -85.4049988)
        ox, oy, cols, rows = extract.anchored_grid(-99.55, 99.55, -116.274, 114.824, .5, anchor)
        self.assertAlmostEqual((anchor[0]-ox)/.5, round((anchor[0]-ox)/.5))
        self.assertAlmostEqual((anchor[1]-oy)/.5, round((anchor[1]-oy)/.5))
        self.assertLessEqual(ox, -100.55)
        self.assertLessEqual(oy, -117.274)
        self.assertGreaterEqual(ox+cols*.5, 100.55)
        self.assertGreaterEqual(oy+rows*.5, 115.824)

    def test_port_measurement_uses_source_solids_and_rejects_closed_opening(self):
        raw = mesh3mf.parse_model_file(_model_xml(b'<resources>' +
            _box_object(4, -1,-2,-1,1,0,5) + _box_object(6, -1,4,-1,1,6,5) +
            _box_object(7, -1,1.8,-1,1,2.2,5) + b'</resources>'))
        parts = [dict(objectid=oid, verts=rec['verts'], tris=rec['tris'])
                 for oid, rec in raw['objects'].items()]
        spans = extract.measure_port_spans(parts, 0, [(0,4)], 2, .05, .5)
        np.testing.assert_allclose(spans, [[0,4]], atol=.026)
        with self.assertRaises(ValueError):
            extract.measure_port_spans(parts, 0, [(-1.5,-.5)], 2, .05, .5)

    def test_three_port_fit_checks_every_opening_not_just_endcaps(self):
        target = [(-75.675, -69.675), (-41.625, -21.375), (-7.025, -3.775)]
        source = [(-16.425, -10.375), (18.075, 37.925), (52.275, 55.475)]
        fit = extract.fit_three_ports(source, target, .5)
        self.assertAlmostEqual(fit['offsetMm'], -59.3, places=3)
        self.assertLessEqual(fit['maxEndpointErrorMm'], .5)
        with self.assertRaises(ValueError):
            extract.fit_three_ports([source[0], (24, 38), source[2]], target, .5)

    def test_sloping_triangle_does_not_invent_a_vertical_column(self):
        v = np.array([[0, 0, 0], [1, 0, 5], [0, 4, 5]], dtype=float)
        f, z, n, _ = mesh_raster.raster_hits(v, np.array([[0, 1, 2]]), 0, 0, .5, 2, 8)
        self.assertEqual(len(f), len(set(f.tolist())))
        self.assertTrue(np.all(z > 0) and np.all(z < 5))


if __name__ == "__main__":
    unittest.main()
