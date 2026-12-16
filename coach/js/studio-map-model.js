(function (root) {
  var HALL_M = 18.4;
  var MARGIN = 2.0;

  function Rect(x, y, w, h) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
  }
  Rect.fromMm = function (mm, sx, sy0, scale) {
    return new Rect(MARGIN + (mm.x - sx) * scale, MARGIN + (mm.y - sy0) * scale, mm.w * scale, mm.h * scale);
  };
  Rect.prototype.clone = function () {
    return new Rect(this.x, this.y, this.w, this.h);
  };
  Rect.prototype.cx = function () {
    return this.x + this.w * 0.5;
  };
  Rect.prototype.cy = function () {
    return this.y + this.h * 0.5;
  };
  Rect.prototype.toFloor = function (color) {
    return { x: this.x, y: this.y, w: this.w, h: this.h, color: color };
  };
  Rect.prototype.toCover = function (type, tint, zh, climb, zMin) {
    var o = { type: type, x: this.x, y: this.y, w: this.w, h: this.h };
    if (tint != null) o.tint = tint;
    if (zh != null) o.zh = zh;
    if (climb) o.climb = true;
    if (zMin != null) o.zMin = zMin;
    return o;
  };

  function DoorSpec(hx, hy, len, ang, zh, zMin) {
    this.hx = hx;
    this.hy = hy;
    this.len = len;
    this.ang = ang;
    this.zh = zh;
    this.zMin = zMin;
  }
  DoorSpec.prototype.toCover = function () {
    var o = { type: "door", hx: this.hx, hy: this.hy, len: this.len, ang: this.ang };
    if (this.zh != null) o.zh = this.zh;
    if (this.zMin != null) o.zMin = this.zMin;
    return o;
  };

  function LabelSpec(x, y, text) {
    this.x = x;
    this.y = y;
    this.text = text;
  }
  LabelSpec.prototype.toLabel = function () {
    return { x: this.x, y: this.y, text: this.text };
  };

  function Building(id, name) {
    this.id = id;
    this.name = name;
    this.footprint = null;
    this.floors = [];
    this.walk = [];
    this.walls = [];
    this.glass = [];
    this.windows = [];
    this.doors = [];
    this.covers = [];
    this.labels = [];
  }
  Building.prototype.setFootprint = function (rect) {
    this.footprint = rect;
    return this;
  };
  Building.prototype.addFloor = function (rect, color) {
    this.floors.push({ rect: rect, color: color });
    return this;
  };
  Building.prototype.addWalk = function (rect) {
    this.walk.push(rect);
    return this;
  };
  Building.prototype.addWall = function (rect, tint, zh, zMin) {
    this.walls.push({ rect: rect, tint: tint, zh: zh, zMin: zMin });
    return this;
  };
  Building.prototype.addGlass = function (rect, zh, zMin) {
    this.glass.push({ rect: rect, zh: zh, zMin: zMin });
    return this;
  };
  Building.prototype.addWindow = function (rect, zh, zMin) {
    this.windows.push({ rect: rect, zh: zh, zMin: zMin });
    return this;
  };
  Building.prototype.addDoor = function (hx, hy, len, ang, zh, zMin) {
    this.doors.push(new DoorSpec(hx, hy, len, ang, zh, zMin));
    return this;
  };
  Building.prototype.addCover = function (type, rect, tint, zh, climb, zMin) {
    this.covers.push({ type: type, rect: rect, tint: tint, zh: zh, climb: climb, zMin: zMin });
    return this;
  };
  Building.prototype.addLabel = function (x, y, text) {
    this.labels.push(new LabelSpec(x, y, text));
    return this;
  };
  Building.prototype.compilePart = function (out) {
    var i;
    if (this.footprint) out.walk.push(this.footprint.clone());
    for (i = 0; i < this.walk.length; i++) out.walk.push(this.walk[i].clone());
    for (i = 0; i < this.floors.length; i++) out.floors.push(this.floors[i].rect.toFloor(this.floors[i].color));
    for (i = 0; i < this.walls.length; i++) {
      out.covers.push(
        this.walls[i].rect.toCover("wall", this.walls[i].tint, this.walls[i].zh, false, this.walls[i].zMin)
      );
    }
    for (i = 0; i < this.glass.length; i++) {
      var g = this.glass[i];
      out.covers.push((g.rect || g).toCover("glass", null, g.zh, false, g.zMin));
    }
    for (i = 0; i < this.windows.length; i++) {
      var w = this.windows[i];
      out.covers.push((w.rect || w).toCover("window", null, w.zh, false, w.zMin));
    }
    for (i = 0; i < this.doors.length; i++) out.covers.push(this.doors[i].toCover());
    for (i = 0; i < this.covers.length; i++) {
      var cv = this.covers[i];
      out.covers.push(cv.rect.toCover(cv.type, cv.tint, cv.zh, cv.climb, cv.zMin));
    }
    for (i = 0; i < this.labels.length; i++) out.labels.push(this.labels[i].toLabel());
  };

  function World() {
    this.buildings = [];
    this.garden = null;
    this.landmarks = {};
    this.scenes = [];
    this.ceilingM = null;
    this.topImage = null;
    this.grid = null;
    this.source = null;
  }
  World.prototype.addBuilding = function (b) {
    this.buildings.push(b);
    return this;
  };
  World.prototype.setGarden = function (rect, color) {
    this.garden = { rect: rect, color: color || 0x6f8f58 };
    return this;
  };
  World.prototype.setLandmarks = function (marks) {
    this.landmarks = marks || {};
    return this;
  };
  World.prototype.setScenes = function (scenes) {
    this.scenes = scenes || [];
    return this;
  };
  World.prototype.compile = function () {
    var out = { id: "core", walk: [], covers: [], floors: [], labels: [] };
    var i;
    if (this.garden) {
      out.floors.push(this.garden.rect.toFloor(this.garden.color));
      out.mapW = this.garden.rect.w + this.garden.rect.x + 0.2;
      out.mapH = this.garden.rect.h + this.garden.rect.y + 0.2;
    }
    for (i = 0; i < this.buildings.length; i++) this.buildings[i].compilePart(out);
    if (!this.garden) {
      out.mapW = 40;
      out.mapH = 50;
    }
    out.landmarks = this.landmarks;
    out.scenes = this.scenes;
    out.ceilingM = this.ceilingM;
    if (this.ceilingSurfaces) out.ceilingSurfaces = this.ceilingSurfaces;
    out.topImage = this.topImage;
    out.grid = this.grid;
    out.source = this.source;
    if (this.grid) {
      out.topRect = {
        x: this.grid.originX,
        y: this.grid.originY,
        w: this.grid.cols * this.grid.cell,
        h: this.grid.rows * this.grid.cell,
      };
    }
    return out;
  };

  function fromCatalog(cat) {
    var scale = cat.mmToM;
    if (scale === undefined) scale = HALL_M / cat.hallWmm;
    if (typeof scale !== "number" || !Number.isFinite(scale) || scale <= 0) {
      throw new Error("Invalid map mmToM scale");
    }
    var sx = cat.xmin;
    var sy0 = cat.ymin;
    function R(mm) {
      return Rect.fromMm(mm, sx, sy0, scale);
    }
    var world = new World();
    var gardenW = (cat.xmax - cat.xmin) * scale + MARGIN * 2;
    var gardenH = (cat.ymax - cat.ymin) * scale + MARGIN * 2;
    world.setGarden(new Rect(0, 0, gardenW, gardenH));
    var i;
    var b;
    var buildings = cat.buildings || [];
    for (i = 0; i < buildings.length; i++) {
      var src = buildings[i];
      b = new Building(src.id, src.name);
      if (src.footprint) b.setFootprint(R(src.footprint));
      (src.floors || []).forEach(function (f) {
        b.addFloor(R(f), f.color);
      });
      (src.walk || []).forEach(function (w) {
        b.addWalk(R(w));
      });
      (src.walls || []).forEach(function (w) {
        b.addWall(R(w), w.tint, w.zh, w.zMin);
      });
      (src.glass || []).forEach(function (g) {
        b.addGlass(R(g), g.zh, g.zMin);
      });
      (src.windows || []).forEach(function (w) {
        b.addWindow(R(w), w.zh, w.zMin);
      });
      (src.doors || []).forEach(function (d) {
        var p = R({ x: d.hx, y: d.hy, w: 0.01, h: 0.01 });
        b.addDoor(p.x, p.y, d.len * scale, d.ang, d.zh, d.zMin);
      });
      (src.covers || []).forEach(function (c) {
        b.addCover(c.type, R(c), c.tint, c.zh, c.climb, c.zMin);
      });
      (src.labels || []).forEach(function (lb) {
        var p = R({ x: lb.x, y: lb.y, w: 0.01, h: 0.01 });
        b.addLabel(p.x, p.y, lb.text);
      });
      world.addBuilding(b);
    }
    if (cat.landmarks) {
      var lm = {};
      Object.keys(cat.landmarks).forEach(function (k) {
        var v = cat.landmarks[k];
        if (v && v.x != null) lm[k] = { x: MARGIN + (v.x - sx) * scale, y: MARGIN + (v.y - sy0) * scale };
        else lm[k] = v;
      });
      world.setLandmarks(lm);
    }
    world.setScenes(cat.scenes || []);
    world.ceilingM = cat.ceilingM;
    if (cat.ceilingSurfaces) world.ceilingSurfaces = cat.ceilingSurfaces.map(function (s) {
      var p = R(s);
      p.z = s.z;
      return p;
    });
    world.topImage = cat.topImage;
    world.source = cat.source;
    if (cat.grid) {
      var g = cat.grid;
      world.grid = {
        originX: MARGIN + (g.originMmX - sx) * scale,
        originY: MARGIN + (g.originMmY - sy0) * scale,
        cell: g.cellMm * scale,
        cols: g.cols,
        rows: g.rows,
        cells: g.cells,
      };
      if (g.heights) world.grid.heights = g.heights;
      if (g.zMins) world.grid.zMins = g.zMins;
      if (g.groundHeights) world.grid.groundHeights = g.groundHeights;
      if (g.slabs) world.grid.slabs = g.slabs;
    }
    return world;
  }

  function mergeOccupiedRects(grid) {
    if (!grid || !grid.cells || !grid.cols || !grid.rows) return [];
    var cols = grid.cols;
    var rows = grid.rows;
    var cells = grid.cells;
    var cell = grid.cell || 1;
    var ox = grid.originX || 0;
    var oy = grid.originY || 0;
    var used = new Uint8Array(cols * rows);
    var out = [];
    function occ(c, r) {
      var i = r * cols + c;
      return cells[i] !== 0 && !used[i];
    }
    var r;
    var c;
    for (r = 0; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        if (!occ(c, r)) continue;
        var w = 1;
        while (c + w < cols && occ(c + w, r)) w++;
        var h = 1;
        var grow = true;
        while (r + h < rows && grow) {
          var cc;
          for (cc = 0; cc < w; cc++) {
            if (!occ(c + cc, r + h)) {
              grow = false;
              break;
            }
          }
          if (grow) h++;
        }
        var rr;
        var cc2;
        for (rr = 0; rr < h; rr++) {
          for (cc2 = 0; cc2 < w; cc2++) used[(r + rr) * cols + (c + cc2)] = 1;
        }
        out.push({
          x: ox + c * cell,
          y: oy + r * cell,
          w: w * cell,
          h: h * cell,
        });
      }
    }
    return out;
  }

  var api = {
    HALL_M: HALL_M,
    MARGIN: MARGIN,
    Rect: Rect,
    DoorSpec: DoorSpec,
    LabelSpec: LabelSpec,
    Building: Building,
    World: World,
    fromCatalog: fromCatalog,
    mergeOccupiedRects: mergeOccupiedRects,
  };
  root.StudioMapModel = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
