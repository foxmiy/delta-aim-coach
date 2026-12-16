# -*- coding: utf-8 -*-
"""Parse 3MF meshes without extracting zip members to disk.

Each <object> keeps its own vertices/triangles. Component transforms are
applied at assemble time; triangle indices are never reused across objects.
"""
from __future__ import print_function

import os
import re
import zipfile

import numpy as np

SAFE_MODEL = re.compile(r"^(3D/3dmodel\.model|3D/Objects/object_\d+\.model)$")
VERTEX_RE = re.compile(rb'<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"')
TRI_RE = re.compile(rb'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"')
OBJECT_RE = re.compile(rb'<object\s+id="(\d+)"[^>]*>')
COMPONENT_RE = re.compile(rb'<component\s+([^>]*)/>')
ATTR_RE = re.compile(rb'([\w:]+)="([^"]*)"')
ITEM_RE = re.compile(rb'<item\s+([^>]*)/>')
UNIT_RE = re.compile(rb'<model[^>]*\sunit="([^"]+)"')


def _check_member(name):
    n = name.replace("\\", "/").lstrip("/")
    if not SAFE_MODEL.match(n):
        raise ValueError("refusing 3MF member %r" % name)
    return n


def parse_transform(text):
    nums = [float(x) for x in text.split()]
    if len(nums) != 12:
        raise ValueError("transform expects 12 numbers, got %d" % len(nums))
    t = np.array(nums, dtype=np.float64)
    # 3x3 row-major then translation: matches Bambu 1 0 0 0 1 0 0 0 1 tx ty tz
    M = np.eye(4, dtype=np.float64)
    M[0, 0], M[0, 1], M[0, 2] = t[0], t[1], t[2]
    M[1, 0], M[1, 1], M[1, 2] = t[3], t[4], t[5]
    M[2, 0], M[2, 1], M[2, 2] = t[6], t[7], t[8]
    M[0, 3], M[1, 3], M[2, 3] = t[9], t[10], t[11]
    return M


def apply_transform(verts, M):
    if M is None:
        return np.asarray(verts, dtype=np.float64)
    v = np.asarray(verts, dtype=np.float64)
    # 3MF 12-number transform: x' = x*m0 + y*m3 + z*m6 + m9 (row vector).
    r = v.dot(M[:3, :3]) + M[:3, 3]
    return r


def _attrs(blob):
    out = {}
    for m in ATTR_RE.finditer(blob):
        out[m.group(1).decode("ascii")] = m.group(2).decode("ascii")
    return out


def _object_slices(raw):
    starts = [(m.start(), int(m.group(1))) for m in OBJECT_RE.finditer(raw)]
    slices = {}
    for i, (pos, oid) in enumerate(starts):
        end = starts[i + 1][0] if i + 1 < len(starts) else len(raw)
        # stop before </resources> / <build if present inside leftover
        slices[oid] = raw[pos:end]
    return slices


def parse_mesh_bytes(blob):
    verts = np.fromiter(
        (float(x) for m in VERTEX_RE.finditer(blob) for x in m.groups()),
        dtype=np.float64,
    )
    if verts.size == 0:
        return np.zeros((0, 3), np.float64), np.zeros((0, 3), np.int32)
    verts = verts.reshape(-1, 3)
    tris = np.fromiter(
        (int(x) for m in TRI_RE.finditer(blob) for x in m.groups()),
        dtype=np.int32,
    )
    if tris.size == 0:
        return verts, np.zeros((0, 3), np.int32)
    tris = tris.reshape(-1, 3)
    if tris.max() >= len(verts) or tris.min() < 0:
        raise ValueError("triangle index out of range for this object")
    return verts, tris


def parse_model_file(raw):
    unit = "millimeter"
    um = UNIT_RE.search(raw)
    if um:
        unit = um.group(1).decode("ascii")
    slices = _object_slices(raw)
    objects = {}
    for oid, blob in slices.items():
        comps = []
        for cm in COMPONENT_RE.finditer(blob):
            a = _attrs(cm.group(1))
            path = a.get("p:path") or a.get("path")
            if path:
                path = path.lstrip("/")
            comps.append(
                {
                    "objectid": int(a["objectid"]),
                    "path": path,
                    "transform": a.get("transform", "1 0 0 0 1 0 0 0 1 0 0 0"),
                    "M": parse_transform(a.get("transform", "1 0 0 0 1 0 0 0 1 0 0 0")),
                }
            )
        verts, tris = parse_mesh_bytes(blob)
        objects[oid] = {
            "id": oid,
            "components": comps,
            "verts": verts,
            "tris": tris,
        }
    items = []
    for im in ITEM_RE.finditer(raw):
        a = _attrs(im.group(1))
        if "objectid" not in a:
            continue
        items.append(
            {
                "objectid": int(a["objectid"]),
                "transform": a.get("transform", "1 0 0 0 1 0 0 0 1 0 0 0"),
                "M": parse_transform(a.get("transform", "1 0 0 0 1 0 0 0 1 0 0 0")),
            }
        )
    return {"unit": unit, "objects": objects, "build": items}


class Archive3MF(object):
    def __init__(self, path):
        self.path = os.path.abspath(path)
        self.zf = zipfile.ZipFile(self.path, "r")
        names = set(n.replace("\\", "/") for n in self.zf.namelist())
        root_name = "3D/3dmodel.model"
        if root_name not in names:
            raise ValueError("missing 3D/3dmodel.model")
        self.root = parse_model_file(self.zf.read(root_name))
        self._file_cache = {}

    def close(self):
        self.zf.close()

    def _file(self, member):
        member = _check_member(member)
        if member not in self._file_cache:
            self._file_cache[member] = parse_model_file(self.zf.read(member))
        return self._file_cache[member]

    def load_object_mesh(self, member, objectid):
        parsed = self._file(member)
        if objectid not in parsed["objects"]:
            raise KeyError("object %s not in %s" % (objectid, member))
        rec = parsed["objects"][objectid]
        if rec["components"]:
            raise ValueError("object %s in %s is a component assembly" % (objectid, member))
        return rec["verts"], rec["tris"]

    def assemble_root(self, root_id, apply_build=False):
        """Return list of {id,path,M,verts,tris} in root-object local space.

        Build-item (print-bed) transform is NOT applied unless apply_build=True.
        """
        root_obj = self.root["objects"][root_id]
        parts = []
        if root_obj["components"]:
            for c in root_obj["components"]:
                member = c["path"] or "3D/3dmodel.model"
                verts, tris = self.load_object_mesh(member, c["objectid"])
                parts.append(
                    {
                        "root_id": root_id,
                        "objectid": c["objectid"],
                        "path": member,
                        "M_component": c["M"],
                        "transform": c["transform"],
                        "verts_local": verts,
                        "verts": apply_transform(verts, c["M"]),
                        "tris": tris,
                    }
                )
        else:
            parts.append(
                {
                    "root_id": root_id,
                    "objectid": root_id,
                    "path": "3D/3dmodel.model",
                    "M_component": np.eye(4),
                    "transform": "1 0 0 0 1 0 0 0 1 0 0 0",
                    "verts_local": root_obj["verts"],
                    "verts": root_obj["verts"],
                    "tris": root_obj["tris"],
                }
            )
        if apply_build:
            bM = None
            for it in self.root["build"]:
                if it["objectid"] == root_id:
                    bM = it["M"]
                    break
            if bM is not None:
                for p in parts:
                    p["M_build"] = bM
                    p["verts"] = apply_transform(p["verts"], bM)
        return parts
