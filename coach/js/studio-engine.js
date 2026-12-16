(function (root) {
  var FPS = 30;
  var HEAD_M = 0.3;
  var PEEK_M = 0.28;
  var JUMP_S = 0.6;
  var JUMP_B = 1.0;
  var HOP_H = 1.0;
  var MAX_HP = 100;
  var DMG_HEAD = 34;
  var DMG_BODY = 20;
  var DMG_LIMB = 13;
  var FIRE_CD = 0.095;
  var BULLET_SPD = 72;
  var COLORS = [0x2f7a52, 0xc45c4a, 0x3b6ea5, 0xb8860b, 0x6b4c9a];

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function angNorm(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function wall(x, y, w, h, tint) {
    var o = { type: "wall", x: x, y: y, w: w, h: h };
    if (tint != null) o.tint = tint;
    return o;
  }
  function crate(x, y, w, h) {
    return { type: "crate", x: x, y: y, w: w, h: h };
  }
  function low(x, y, w, h) {
    return { type: "crate-low", x: x, y: y, w: w, h: h };
  }
  function glass(x, y, w, h) {
    return { type: "glass", x: x, y: y, w: w, h: h };
  }
  function win(x, y, w, h) {
    return { type: "window", x: x, y: y, w: w, h: h };
  }
  function pillar(x, y, w, h) {
    return { type: "pillar", x: x, y: y, w: w || 0.38, h: h || 0.38 };
  }
  function door(hx, hy, len, ang) {
    return { type: "door", hx: hx, hy: hy, len: len, ang: ang };
  }


  if (typeof require !== "undefined") {
    if (!root.StudioMapCatalog) root.StudioMapCatalog = require("./studio-map-catalog.js");
    if (!root.StudioMapModel) root.StudioMapModel = require("./studio-map-model.js");
  }
  var MAP_WORLD = root.StudioMapModel.fromCatalog(root.StudioMapCatalog);
  var COMPILED_MAP = MAP_WORLD.compile();
  var L = MAP_WORLD.landmarks;

  function presidentMap() {
    return COMPILED_MAP;
  }
  function coreMap() {
    return presidentMap();
  }
  function nearMap() {
    return presidentMap();
  }
  function farMap() {
    return presidentMap();
  }
  function pickMap() {
    return presidentMap();
  }

  function sceneList() {
    var w1 = L.westLane;
    var w2 = L.westLane2;
    var e1 = L.eastLane;
    var e2 = L.eastLane2;
    var foyer = L.foyer;
    var hallW = L.hallInW;
    var h2 = L.h2;
    var sw = L.hallSW;
    var pushYou = L.pushYou;
    var pushEn = L.pushEn;
    var elev = L.elev;
    return [
      {
        id: "west-hold",
        name: "西廊架点",
        you: [{ x: w1.x, y: w1.y, view: Math.PI / 2, attnX: w2.x, attnY: w2.y }],
        enemies: [
          {
            x: w2.x,
            y: w2.y,
            view: -Math.PI / 2,
            attnX: w1.x,
            attnY: w1.y,
            ai: "hold",
            lookX: w1.x,
            lookY: w1.y,
          },
        ],
      },
      {
        id: "door-hold",
        name: "正门架门",
        you: [{ x: foyer.x, y: foyer.y, view: -Math.PI / 2, attnX: sw.x, attnY: sw.y }],
        enemies: [
          {
            x: sw.x,
            y: sw.y,
            view: Math.PI / 2,
            attnX: foyer.x,
            attnY: foyer.y,
            ai: "hold",
            lookX: foyer.x,
            lookY: foyer.y,
          },
        ],
      },
      {
        id: "east-hold",
        name: "东廊对射",
        you: [{ x: e1.x, y: e1.y, view: -Math.PI / 2, attnX: e2.x, attnY: e2.y }],
        enemies: [
          {
            x: e2.x,
            y: e2.y,
            view: Math.PI / 2,
            attnX: e1.x,
            attnY: e1.y,
            ai: "hold",
            lookX: e1.x,
            lookY: e1.y,
          },
        ],
      },
      {
        id: "push",
        name: "进攻清房",
        you: [{ x: pushYou.x, y: pushYou.y, view: 0, attnX: pushEn.x, attnY: pushEn.y }],
        enemies: [
          {
            x: pushEn.x,
            y: pushEn.y,
            view: Math.PI,
            attnX: pushYou.x,
            attnY: pushYou.y,
            ai: "hold",
            lookX: pushYou.x,
            lookY: pushYou.y,
          },
          {
            x: e2.x,
            y: e2.y,
            view: -Math.PI / 2,
            attnX: elev.x,
            attnY: elev.y,
            ai: "attack",
            lookX: elev.x,
            lookY: elev.y,
          },
        ],
      },
      {
        id: "dual",
        name: "双通道交叉",
        you: [{ x: w1.x, y: w1.y, view: Math.PI / 2, attnX: w2.x, attnY: w2.y }],
        enemies: [
          {
            x: w2.x,
            y: w2.y,
            view: -Math.PI / 2,
            attnX: w1.x,
            attnY: w1.y,
            ai: "hold",
            lookX: w1.x,
            lookY: w1.y,
          },
          {
            x: hallW.x,
            y: hallW.y,
            view: Math.PI,
            attnX: h2.x,
            attnY: h2.y,
            ai: "hold",
            lookX: h2.x,
            lookY: h2.y,
          },
        ],
      },
    ];
  }


  function pickScene(id) {
    var list = sceneList();
    var i;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }

  function spawnOf() {
    var sc = pickScene("west-hold");
    return { you: sc.you[0], enemy: sc.enemies[0] };
  }

  function poseEyeZ(pose) {
    if (pose === "prone") return 0.32;
    if (pose === "crouch") return 0.95;
    if (pose === "jump") return 1.55 + HOP_H;
    return 1.55;
  }
  function poseBodyH(pose) {
    if (pose === "prone") return 0.32;
    if (pose === "crouch") return 1.05;
    return 1.72;
  }
  function hopHeightM(hop) {
    return (hop || 0) * HOP_H;
  }
  function hopHeightOf(op) {
    return hopHeightM(op && op.hop);
  }
  function defaultCeil(map) {
    return (map && map.ceilingM) || 2.4;
  }
  function coverZMin(c) {
    return c && c.zMin != null ? c.zMin : 0;
  }
  function coverH(c, map) {
    if (c && c.zh != null) return c.zh;
    if (!c) return 1.0;
    if ((c.type === "wall" || c.type === "pillar") && map && map.ceilingM) return map.ceilingM;
    if (c.type === "wall" || c.type === "pillar") return 2.4;
    if (c.type === "glass") return 2.2;
    if (c.type === "crate-high") return 1.9;
    if (c.type === "crate") return 1.15;
    if (c.type === "crate-low") return 0.55;
    if (c.type === "door") return 2.1;
    if (c.type === "door-low") return 0.9;
    if (c.type === "fence") return 1.05;
    if (c.type === "window") return 2.2;
    return 1.0;
  }
  function coverTop(c, map) {
    return coverZMin(c) + coverH(c, map);
  }
  function coverBlocks(c, pose, eyeZ, map) {
    if (!c || c.type === "fence" || c.type === "glass") return false;
    if (c.type === "window" && !(c.zMin > 0)) return false;
    var ez = eyeZ != null ? eyeZ : poseEyeZ(pose);
    var z0 = coverZMin(c);
    var z1 = coverTop(c, map);
    if (ez > z1 + 0.02) return false;
    if (z0 > 0.05 && ez < z0 - 0.02) return false;
    return true;
  }

  function coverSolid(c) {
    return (
      c.type === "wall" ||
      c.type === "crate" ||
      c.type === "crate-low" ||
      c.type === "crate-high" ||
      c.type === "glass" ||
      c.type === "pillar" ||
      c.type === "window"
    );
  }

  function hitsBox(x, y, r, b) {
    return x > b.x - r && x < b.x + b.w + r && y > b.y - r && y < b.y + b.h + r;
  }
  function circleHitsRect(x, y, r, b) {
    var nx = clamp(x, b.x, b.x + b.w);
    var ny = clamp(y, b.y, b.y + b.h);
    var dx = x - nx;
    var dy = y - ny;
    return dx * dx + dy * dy < r * r;
  }
  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
  function climbList(map) {
    if (map._climbs) return map._climbs;
    var list = [];
    var i;
    var c;
    for (i = 0; i < (map.covers || []).length; i++) {
      c = map.covers[i];
      if (c.climb) list.push(c);
    }
    map._climbs = list;
    return list;
  }
  function cellHasClimb(map, cc, rr) {
    var g = map.grid;
    if (!g) return false;
    var rect = { x: g.originX + cc * g.cell, y: g.originY + rr * g.cell, w: g.cell, h: g.cell };
    var list = climbList(map);
    var i;
    for (i = 0; i < list.length; i++) {
      if (rectsOverlap(rect, list[i])) return true;
    }
    return false;
  }
  function groundZAt(map, x, y) {
    var g = map.grid;
    if (!g || !g.groundHeights) return 0;
    var c = Math.floor((x - g.originX) / g.cell);
    var r = Math.floor((y - g.originY) / g.cell);
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return 0;
    return g.groundHeights[r * g.cols + c] || 0;
  }
  function supportZAt(map, x, y, r) {
    r = r == null ? 0.12 : r;
    var best = groundZAt(map, x, y);
    var list = climbList(map);
    var i;
    var c;
    var top;
    for (i = 0; i < list.length; i++) {
      c = list[i];
      if (!circleHitsRect(x, y, r, c)) continue;
      top = coverTop(c, map);
      if (top > best) best = top;
    }
    var g = map.grid;
    if (g && g.cells) {
      var c0 = Math.floor((x - r - g.originX) / g.cell);
      var c1 = Math.floor((x + r - g.originX) / g.cell);
      var r0 = Math.floor((y - r - g.originY) / g.cell);
      var r1 = Math.floor((y + r - g.originY) / g.cell);
      var cc;
      var rr;
      for (rr = r0; rr <= r1; rr++) {
        for (cc = c0; cc <= c1; cc++) {
          if (cc < 0 || rr < 0 || cc >= g.cols || rr >= g.rows) continue;
          var cx = g.originX + cc * g.cell;
          var cy = g.originY + rr * g.cell;
          var nx = clamp(x, cx, cx + g.cell);
          var ny = clamp(y, cy, cy + g.cell);
          var dx = x - nx;
          var dy = y - ny;
          if (dx * dx + dy * dy >= r * r) continue;
          if (g.cells[rr * g.cols + cc] !== 3) continue;
          if (!cellHasClimb(map, cc, rr)) continue;
          var z1 = g.heights ? g.heights[rr * g.cols + cc] || 0 : 0;
          if (z1 > best) best = z1;
        }
      }
    }
    return best;
  }
  function resolveCellSlab(map, cc, rr, val) {
    var g = map.grid;
    var idx = rr * g.cols + cc;
    var z0 = 0;
    var z1 = 0;
    if (g.zMins) z0 = g.zMins[idx] || 0;
    if (g.heights) z1 = g.heights[idx] || 0;
    if (z0 > 0.05 && z1 < z0 + 0.02) z1 = defaultCeil(map);
    var climbable = val === 3 && cellHasClimb(map, cc, rr);
    if ((val === 2 || val === 3) && z1 <= 0.02) {
      if (val === 3) {
        var rect = { x: g.originX + cc * g.cell, y: g.originY + rr * g.cell, w: g.cell, h: g.cell };
        var i;
        var c;
        var top;
        for (i = 0; i < (map.covers || []).length; i++) {
          c = map.covers[i];
          if (c.w == null) continue;
          if (!rectsOverlap(rect, c)) continue;
          top = coverTop(c, map);
          if (top > z1) z1 = top;
        }
      }
      if (z1 <= 0.02) {
        z1 = defaultCeil(map);
        z0 = 0;
      }
    }
    return { z0: z0, z1: z1, climbable: climbable };
  }
  function canPassSlab(z0, z1, foot, bodyTop, climbable, ground) {
    if (z1 <= (ground || 0) + 0.02) return true;
    if (bodyTop < z0 - 0.02) return true;
    if (climbable && z0 <= (ground || 0) + 0.08 && foot + 0.02 >= z1) return true;
    return false;
  }

  function onPad(pads, x, y) {
    var i;
    for (i = 0; i < pads.length; i++) {
      var b = pads[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return true;
    }
    return false;
  }

  function gridVal(map, x, y) {
    var g = map.grid;
    if (!g || !g.cells) return null;
    var c = Math.floor((x - g.originX) / g.cell);
    var r = Math.floor((y - g.originY) / g.cell);
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return 0;
    return g.cells[r * g.cols + c];
  }

  function blockedAt(map, x, y, r, opt) {
    var i;
    if (x < 0.15 || y < 0.15 || x > map.mapW - 0.15 || y > map.mapH - 0.15) return true;
    var hopH = (opt && opt.hopH) || 0;
    var standZ = opt && opt.standZ != null ? opt.standZ : groundZAt(map, x, y);
    var foot = standZ + hopH;
    var bodyTop = foot + poseBodyH(opt && opt.pose);
    if (map.grid && map.grid.cells) {
      var g = map.grid;
      var c0 = Math.floor((x - r - g.originX) / g.cell);
      var c1 = Math.floor((x + r - g.originX) / g.cell);
      var r0 = Math.floor((y - r - g.originY) / g.cell);
      var r1 = Math.floor((y + r - g.originY) / g.cell);
      var cc;
      var rr;
      for (rr = r0; rr <= r1; rr++) {
        for (cc = c0; cc <= c1; cc++) {
          var cx = g.originX + cc * g.cell;
          var cy = g.originY + rr * g.cell;
          var nx = clamp(x, cx, cx + g.cell);
          var ny = clamp(y, cy, cy + g.cell);
          var dx = x - nx;
          var dy = y - ny;
          if (dx * dx + dy * dy >= r * r) continue;
          var val;
          if (cc < 0 || rr < 0 || cc >= g.cols || rr >= g.rows) return true;
          val = g.cells[rr * g.cols + cc];
          if (val === 0) return true;
          if (g.groundHeights && foot + 0.24 < (g.groundHeights[rr * g.cols + cc] || 0)) return true;
          if (g.slabs) {
            var bands = g.slabs[rr * g.cols + cc] || [];
            if (!bands.length && (val === 2 || val === 3)) return true;
            for (var bi = 0; bi < bands.length; bi++) {
              if (!canPassSlab(bands[bi][0], bands[bi][1], foot, bodyTop, val === 3 && cellHasClimb(map, cc, rr), g.groundHeights ? g.groundHeights[rr * g.cols + cc] : 0)) return true;
            }
            continue;
          }
          if (val === 1 && !g.heights && !g.zMins) continue;
          var slab = resolveCellSlab(map, cc, rr, val);
          if (val === 1 && slab.z1 <= 0.02 && slab.z0 <= 0.05) continue;
          if (canPassSlab(slab.z0, slab.z1, foot, bodyTop, slab.climbable)) continue;
          return true;
        }
      }
      return false;
    }
    if (map.walk && map.walk.length && !onPad(map.walk, x, y)) return true;
    for (i = 0; i < (map.covers || []).length; i++) {
      var c = map.covers[i];
      if (!coverSolid(c)) continue;
      if (c.type === "window" && !(c.zMin > 0)) continue;
      if (!circleHitsRect(x, y, r, c)) continue;
      if (canPassSlab(coverZMin(c), coverTop(c, map), foot, bodyTop, !!c.climb)) continue;
      return true;
    }
    return false;
  }

  function tryMove(map, op, nx, ny) {
    var r = 0.12;
    function moveTo(x, y) {
      var ground = groundZAt(map, x, y);
      var stand = op.standZ || 0;
      if (!op.jumpDur && ground - stand > 0.24) return false;
      var opt = { hopH: hopHeightOf(op), standZ: op.jumpDur ? stand : Math.max(stand, ground), pose: op.pose };
      if (blockedAt(map, x, y, r, opt)) return false;
      op.x = x;
      op.y = y;
      if (!op.jumpDur && map.grid && map.grid.groundHeights) {
        var support = supportZAt(map, x, y, r);
        op.standZ = support <= stand + 0.02 ? support : ground;
      }
      return true;
    }
    if (moveTo(nx, ny)) return;
    moveTo(nx, op.y);
    moveTo(op.x, ny);
  }

  function rayAABB(ox, oy, dx, dy, b) {
    var tmin = 0;
    var tmax = 1e6;
    if (Math.abs(dx) < 1e-8) {
      if (ox < b.x || ox > b.x + b.w) return null;
    } else {
      var tx1 = (b.x - ox) / dx;
      var tx2 = (b.x + b.w - ox) / dx;
      tmin = Math.max(tmin, Math.min(tx1, tx2));
      tmax = Math.min(tmax, Math.max(tx1, tx2));
    }
    if (Math.abs(dy) < 1e-8) {
      if (oy < b.y || oy > b.y + b.h) return null;
    } else {
      var ty1 = (b.y - oy) / dy;
      var ty2 = (b.y + b.h - oy) / dy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));
    }
    if (tmax < tmin) return null;
    if (tmin > 0.05) return tmin;
    return null;
  }

  function doorHit(ox, oy, dx, dy, d) {
    var x2 = d.hx + Math.cos(d.ang) * d.len;
    var y2 = d.hy + Math.sin(d.ang) * d.len;
    var ex = x2 - d.hx;
    var ey = y2 - d.hy;
    var den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-6) return null;
    var t = ((d.hx - ox) * ey - (d.hy - oy) * ex) / den;
    var u = ((d.hx - ox) * dy - (d.hy - oy) * dx) / den;
    if (t > 0.05 && u >= 0 && u <= 1) return t;
    return null;
  }

  function clipLen(ox, oy, ang, maxLen, covers, pose, eyeZ) {
    var dx = Math.cos(ang);
    var dy = Math.sin(ang);
    var hit = maxLen;
    var i;
    for (i = 0; i < (covers || []).length; i++) {
      var c = covers[i];
      if (!coverBlocks(c, pose, eyeZ)) continue;
      var t = c.type.indexOf("door") === 0 ? doorHit(ox, oy, dx, dy, c) : rayAABB(ox, oy, dx, dy, c);
      if (t != null && t < hit) hit = t;
    }
    return hit;
  }

  function fovPts(ox, oy, ang, maxLen, covers, pose, eyeZ) {
    var spread = 0.26;
    var pts = [{ x: ox, y: oy }];
    var n = 16;
    var i;
    for (i = 0; i <= n; i++) {
      var a = ang - spread + (spread * 2 * i) / n;
      var len = clipLen(ox, oy, a, maxLen, covers, pose, eyeZ);
      pts.push({ x: ox + Math.cos(a) * len, y: oy + Math.sin(a) * len });
    }
    return pts;
  }

  function leanOffset(aimAng, peek) {
    var mag = PEEK_M * peek;
    return { x: Math.sin(aimAng) * mag, y: -Math.cos(aimAng) * mag };
  }

  function eyeOf(op) {
    var o = leanOffset(op.view, op.peek || 0);
    return { x: op.x + o.x, y: op.y + o.y };
  }

  function eyeHeight(op) {
    var h = 1.55;
    if (op.pose === "crouch") h = 0.95;
    if (op.pose === "prone") h = 0.32;
    return h + hopHeightOf(op) + (op.standZ || 0);
  }

  function poseTag(op) {
    var bits = [];
    if ((op.hp || 0) <= 0) bits.push("死");
    else if (op.pose === "jump" || (op.hop && op.hop > 0.08)) bits.push("跳");
    else if (op.pose === "prone") bits.push("趴");
    else if (op.pose === "crouch") bits.push("蹲");
    if (op.sprint) bits.push("跑");
    if (Math.abs(op.peek) > 0.35) bits.push("歪");
    if (op.ads) bits.push("镜");
    if (op.firing) bits.push("火");
    return bits.join("");
  }

  function lookDir(op) {
    var p = op.pitch || 0;
    var cy = Math.cos(p);
    return { x: Math.cos(op.view) * cy, y: Math.sin(op.view) * cy, z: Math.sin(p) };
  }

  function clipUp(map, x, y, eyeZ) {
    var indoor = map.grid && map.grid.cells ? gridVal(map, x, y) > 0 : onPad(map.walk || [], x, y);
    if (!indoor) return 1e6;
    if (map.ceilingSurfaces) {
      var nearest = 1e6;
      map.ceilingSurfaces.forEach(function (s) {
        if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h && s.z >= eyeZ) nearest = Math.min(nearest, s.z - eyeZ);
      });
      return Math.min(nearest, coverRay3(map, x, y, eyeZ, 0, 0, 1, 1e6));
    }
    return Math.max(0, defaultCeil(map) - eyeZ);
  }

  function hitboxes(op) {
    var hop = hopHeightOf(op) + (op.standZ || 0);
    var lean = leanOffset(op.view, op.peek || 0);
    var fx = Math.cos(op.view);
    var fy = Math.sin(op.view);
    var rx = -fy;
    var ry = fx;
    if ((op.hp || 0) <= 0 || op.pose === "prone") {
      return [
        { part: "head", x: op.x + fx * 0.58 + lean.x, y: op.y + fy * 0.58 + lean.y, z: 0.18 + hop, r: 0.13 },
        { part: "body", x: op.x + fx * 0.12, y: op.y + fy * 0.12, z: 0.16 + hop, r: 0.22 },
        { part: "limb", x: op.x - fx * 0.38, y: op.y - fy * 0.38, z: 0.12 + hop, r: 0.16 },
        { part: "limb", x: op.x + rx * 0.22, y: op.y + ry * 0.22, z: 0.12 + hop, r: 0.12 },
        { part: "limb", x: op.x - rx * 0.22, y: op.y - ry * 0.22, z: 0.12 + hop, r: 0.12 },
      ];
    }
    var crouch = op.pose === "crouch";
    var headZ = (crouch ? 1.05 : 1.56) + hop;
    var bodyZ = (crouch ? 0.72 : 1.12) + hop;
    var legZ = (crouch ? 0.32 : 0.42) + hop;
    return [
      { part: "head", x: op.x + lean.x, y: op.y + lean.y, z: headZ, r: 0.13 },
      { part: "body", x: op.x, y: op.y, z: bodyZ, r: crouch ? 0.26 : 0.28 },
      { part: "limb", x: op.x + rx * 0.22, y: op.y + ry * 0.22, z: bodyZ, r: 0.11 },
      { part: "limb", x: op.x - rx * 0.22, y: op.y - ry * 0.22, z: bodyZ, r: 0.11 },
      { part: "limb", x: op.x + rx * 0.1, y: op.y + ry * 0.1, z: legZ, r: 0.13 },
      { part: "limb", x: op.x - rx * 0.1, y: op.y - ry * 0.1, z: legZ, r: 0.13 },
    ];
  }

  function hitPart(op, x, y, z) {
    if (!op || (op.hp || 0) <= 0) return null;
    var boxes = hitboxes(op);
    var best = null;
    var bestD = 1e9;
    var rank = { head: 0, body: 1, limb: 2 };
    var i;
    for (i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      var dx = x - b.x;
      var dy = y - b.y;
      var dz = z - b.z;
      var d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > b.r * b.r) continue;
      if (!best || rank[b.part] < rank[best] || (b.part === best && d2 < bestD)) {
        best = b.part;
        bestD = d2;
      }
    }
    return best;
  }

  function raySlab3(ox, oy, oz, dx, dy, dz, x0, x1, y0, y1, z0, z1) {
    var tmin = -1e12;
    var tmax = 1e12;
    function slab(o, d, a, b) {
      if (Math.abs(d) < 1e-12) {
        if (o < a || o > b) {
          tmin = 1e12;
          tmax = -1e12;
        }
        return;
      }
      var t1 = (a - o) / d;
      var t2 = (b - o) / d;
      if (t1 > t2) {
        var tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
    }
    slab(ox, dx, x0, x1);
    slab(oy, dy, y0, y1);
    slab(oz, dz, z0, z1);
    if (tmax < tmin) return null;
    if (tmax < 0) return null;
    if (tmin < 0) return 0;
    return tmin;
  }
  function rayDoor3(ox, oy, oz, dx, dy, dz, d, map) {
    var ca = Math.cos(d.ang);
    var sa = Math.sin(d.ang);
    var tx = ox - d.hx;
    var ty = oy - d.hy;
    var lx = tx * ca + ty * sa;
    var ly = -tx * sa + ty * ca;
    var ldx = dx * ca + dy * sa;
    var ldy = -dx * sa + dy * ca;
    var thick = d.type === "door-low" ? 0.08 : 0.12;
    return raySlab3(
      lx,
      ly,
      oz,
      ldx,
      ldy,
      dz,
      0,
      d.len,
      -thick / 2,
      thick / 2,
      coverZMin(d),
      coverTop(d, map)
    );
  }
  function terrainRay3(g, ox, oy, oz, dx, dy, dz, maxLen) {
    var enter = 0, exit = maxLen;
    function clip(o, d, lo, hi) {
      if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
      var a = (lo - o) / d, b = (hi - o) / d;
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      return exit >= enter;
    }
    if (!clip(ox, dx, g.originX, g.originX + g.cols * g.cell) ||
        !clip(oy, dy, g.originY, g.originY + g.rows * g.cell)) return maxLen;
    var c = Math.floor((ox + dx * (enter + 1e-7) - g.originX) / g.cell);
    var r = Math.floor((oy + dy * (enter + 1e-7) - g.originY) / g.cell);
    var sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
    for (var n = 0; n <= g.cols + g.rows; n++) {
      if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) break;
      var x = g.originX + c * g.cell, y = g.originY + r * g.cell;
      var tx = Math.abs(dx) < 1e-9 ? Infinity : (x + (sx > 0 ? g.cell : 0) - ox) / dx;
      var ty = Math.abs(dy) < 1e-9 ? Infinity : (y + (sy > 0 ? g.cell : 0) - oy) / dy;
      if (g.cells[r * g.cols + c]) {
        var h = g.groundHeights[r * g.cols + c] || 0;
        var t = raySlab3(ox, oy, oz, dx, dy, dz, x, x + g.cell, y, y + g.cell, -1e6, h);
        if (t != null && t >= enter - 1e-7 && t <= Math.min(tx, ty, exit) + 1e-7) return t;
      }
      var next = Math.min(tx, ty);
      if (next > exit || !isFinite(next)) break;
      if (tx <= next + 1e-9) c += sx;
      if (ty <= next + 1e-9) r += sy;
      enter = next;
    }
    return maxLen;
  }
  function coverRay3(map, ox, oy, oz, dx, dy, dz, maxLen, mode) {
    var hit = maxLen;
    var i;
    var t;
    var c;
    for (i = 0; i < (map.covers || []).length; i++) {
      c = map.covers[i];
      if (c.type === "fence" || (mode === "vision" && c.type === "glass")) continue;
      if (c.type === "window" && !(c.zMin > 0)) continue;
      if (c.type.indexOf("door") === 0) t = rayDoor3(ox, oy, oz, dx, dy, dz, c, map);
      else {
        t = raySlab3(
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          c.x,
          c.x + c.w,
          c.y,
          c.y + c.h,
          coverZMin(c),
          coverTop(c, map)
        );
      }
      if (t == null || t >= hit || t < 0) continue;
      hit = t;
    }
    if (map.grid && map.grid.groundHeights) {
      hit = Math.min(hit, terrainRay3(map.grid, ox, oy, oz, dx, dy, dz, hit));
    } else if (dz < -1e-6) {
      var tg = -oz / dz;
      if (tg >= 0 && tg < hit) hit = tg;
    }
    var indoor = map.grid && map.grid.cells ? gridVal(map, ox, oy) > 0 : onPad(map.walk || [], ox, oy);
    if (dz > 1e-6 && map.ceilingSurfaces) {
      map.ceilingSurfaces.forEach(function (s) {
        var t = (s.z - oz) / dz;
        var x = ox + dx * t, y = oy + dy * t;
        if (t >= 0 && t < hit && x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) hit = t;
      });
    } else if (dz > 1e-6 && indoor) {
      var ceil = defaultCeil(map);
      var tc = (ceil - oz) / dz;
      if (tc >= 0 && tc < hit) hit = tc;
    }
    return hit;
  }

  function damageOf(part) {
    if (part === "head") return DMG_HEAD;
    if (part === "limb") return DMG_LIMB;
    return DMG_BODY;
  }

  function spawnShot(session, op) {
    var d = lookDir(op);
    var eye = eyeOf(op);
    var z = eyeHeight(op);
    session.bullets.push({
      x: eye.x + d.x * 0.38,
      y: eye.y + d.y * 0.38,
      z: z + d.z * 0.38,
      vx: d.x * BULLET_SPD,
      vy: d.y * BULLET_SPD,
      vz: d.z * BULLET_SPD,
      owner: op.id,
      life: 0.42,
    });
  }

  function applyHit(op, part) {
    op.hp = Math.max(0, (op.hp == null ? MAX_HP : op.hp) - damageOf(part));
    if (op.hp <= 0) {
      op.dead = true;
      op.firing = false;
      op.sprint = false;
      op.hop = 0;
      op.jumpDur = 0;
    }
  }

  function tickCombat(session, dt) {
    if (!session.bullets) session.bullets = [];
    var i;
    for (i = 0; i < session.ops.length; i++) {
      var op = session.ops[i];
      if (op.hp == null) op.hp = MAX_HP;
      op.shotCd = Math.max(0, (op.shotCd || 0) - dt);
      op.shotFlash = lerp(op.shotFlash || 0, 0, Math.min(1, 18 * dt));
      op.fireKick = lerp(op.fireKick || 0, 0, Math.min(1, 14 * dt));
      if (op.dead || op.hp <= 0) {
        op.firing = false;
        continue;
      }
      if (op.firing && op.shotCd <= 0) {
        op.shotCd = FIRE_CD;
        op.fireKick = 1;
        op.shotFlash = 1;
        op.pitch = clamp((op.pitch || 0) + (op.ads ? 0.032 : 0.05), -1.2, 1.2);
        spawnShot(session, op);
      }
    }
    var keep = [];
    for (i = 0; i < session.bullets.length; i++) {
      var b = session.bullets[i];
      var nx = b.x + b.vx * dt;
      var ny = b.y + b.vy * dt;
      var nz = b.z + b.vz * dt;
      var spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) || 1;
      var coverT = coverRay3(session.map, b.x, b.y, b.z, b.vx / spd, b.vy / spd, b.vz / spd, spd * dt + 0.04);
      if (coverT < spd * dt) continue;
      var hit = null;
      var j;
      var s;
      var steps = Math.max(4, Math.ceil(spd * dt / 0.07));
      for (s = 1; s <= steps && !hit; s++) {
        var t = s / steps;
        var px = b.x + (nx - b.x) * t;
        var py = b.y + (ny - b.y) * t;
        var pz = b.z + (nz - b.z) * t;
        for (j = 0; j < session.ops.length; j++) {
          var tgt = session.ops[j];
          if (tgt.id === b.owner) continue;
          var part = hitPart(tgt, px, py, pz);
          if (part) {
            hit = { op: tgt, part: part };
            break;
          }
        }
      }
      if (hit) {
        applyHit(hit.op, hit.part);
        continue;
      }
      b.x = nx;
      b.y = ny;
      b.z = nz;
      b.life -= dt;
      if (b.life > 0 && b.z > -0.2) keep.push(b);
    }
    session.bullets = keep;
  }

  function resetCombat(session) {
    session.bullets = [];
    var i;
    for (i = 0; i < session.ops.length; i++) {
      var op = session.ops[i];
      op.hp = MAX_HP;
      op.dead = false;
      op.shotCd = 0;
      op.shotFlash = 0;
      op.fireKick = 0;
    }
  }

  function makeOp(id, name, color, x, y, view, extra) {
    extra = extra || {};
    return {
      id: id,
      name: name,
      color: color,
      x: x,
      y: y,
      view: view || 0,
      side: extra.side || "you",
      ai: extra.ai || null,
      pitch: 0,
      pose: "stand",
      peek: 0,
      sprint: false,
      hop: 0,
      standZ: 0,
      firing: false,
      ads: false,
      fireKick: 0,
      shotCd: 0,
      shotFlash: 0,
      hp: MAX_HP,
      dead: false,
      attnX: x + 2,
      attnY: y,
      jumpT: 0,
      jumpDur: 0,
      jumpDist: 0,
      jumpX0: x,
      jumpY0: y,
      jumpZ0: 0,
      jumpLandZ: 0,
    };
  }

  function captureAction(op) {
    return {
      x: op.x,
      y: op.y,
      view: op.view,
      pitch: op.pitch || 0,
      pose: op.pose,
      peek: op.peek,
      sprint: op.sprint,
      hop: op.hop,
      standZ: op.standZ || 0,
      firing: !!op.firing,
      ads: !!op.ads,
    };
  }

  function captureAttn(op) {
    return { attnX: op.attnX, attnY: op.attnY };
  }

  function applyAction(op, sm) {
    if (!sm) return;
    op.x = sm.x;
    op.y = sm.y;
    op.view = sm.view;
    op.pitch = sm.pitch || 0;
    op.pose = sm.pose;
    op.peek = sm.peek;
    op.sprint = sm.sprint;
    op.hop = sm.hop;
    op.standZ = sm.standZ || 0;
    op.firing = !!sm.firing;
    op.ads = !!sm.ads;
  }

  function applyAttn(op, sm) {
    if (!sm) return;
    op.attnX = sm.attnX;
    op.attnY = sm.attnY;
  }

  function lastSample(track, frame) {
    var i;
    for (i = Math.min(frame, track.length - 1); i >= 0; i--) {
      if (track[i]) return track[i];
    }
    return null;
  }

  function lerpAction(a, b, t) {
    if (!a) return b;
    if (!b) return a;
    return {
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      view: a.view + angNorm(b.view - a.view) * t,
      pitch: lerp(a.pitch || 0, b.pitch || 0, t),
      pose: t < 0.5 ? a.pose : b.pose,
      peek: lerp(a.peek, b.peek, t),
      sprint: t < 0.5 ? a.sprint : b.sprint,
      hop: lerp(a.hop, b.hop, t),
      standZ: lerp(a.standZ || 0, b.standZ || 0, t),
      firing: t < 0.5 ? !!a.firing : !!b.firing,
      ads: t < 0.5 ? !!a.ads : !!b.ads,
    };
  }

  function sampleAt(track, clock) {
    if (!track) return null;
    var i = Math.floor(clock);
    var t = clock - i;
    var a = track[i] || lastSample(track, i);
    var b = track[i + 1];
    if (a && b) return lerpAction(a, b, t);
    return a || b;
  }

  function sampleAttnAt(track, clock) {
    if (!track) return null;
    var i = Math.floor(clock);
    var t = clock - i;
    var a = track[i] || lastSample(track, i);
    var b = track[i + 1];
    if (a && b) {
      return {
        attnX: lerp(a.attnX, b.attnX, t),
        attnY: lerp(a.attnY, b.attnY, t),
      };
    }
    return a || b;
  }

  function emptyTrack(n) {
    var a = [];
    var i;
    for (i = 0; i < n; i++) a.push(null);
    return a;
  }

  function emptyBundle(n) {
    return { action: emptyTrack(n), attn: emptyTrack(n) };
  }

  function findOp(session, id) {
    var i;
    for (i = 0; i < session.ops.length; i++) {
      if (session.ops[i].id === id) return session.ops[i];
    }
    return null;
  }

  function recordedCount(track) {
    var n = 0;
    var i;
    if (!track) return 0;
    for (i = 0; i < track.length; i++) if (track[i]) n++;
    return n;
  }

  function camMode(session) {
    if (session.recordMode === "attn") return "top";
    if (session.playing) return "top";
    return "fp";
  }

  function fillFromPlace(op, p) {
    op.attnX = p.attnX != null ? p.attnX : op.x + Math.cos(op.view) * 4;
    op.attnY = p.attnY != null ? p.attnY : op.y + Math.sin(op.view) * 4;
  }

  function spawnScene(session, scene) {
    session.ops = [];
    session.tracks = {};
    scene.you.forEach(function (p, i) {
      var id = i === 0 ? "you" : "ally" + i;
      var op = makeOp(
        id,
        i === 0 ? "绿" : "队友" + i,
        COLORS[i === 0 ? 0 : 2 + (i % 3)],
        p.x,
        p.y,
        p.view,
        { side: "you" }
      );
      fillFromPlace(op, p);
      op.standZ = groundZAt(session.map, op.x, op.y);
      session.ops.push(op);
      session.tracks[id] = emptyBundle(session.frames);
    });
    scene.enemies.forEach(function (p, i) {
      var id = i === 0 ? "enemy" : "enemy" + (i + 1);
      var name = scene.enemies.length > 1 ? "红" + (i + 1) : "红";
      var op = makeOp(id, name, COLORS[1], p.x, p.y, p.view, {
        side: "enemy",
        ai: { kind: p.ai || "hold", lookX: p.lookX, lookY: p.lookY },
      });
      fillFromPlace(op, p);
      op.standZ = groundZAt(session.map, op.x, op.y);
      session.ops.push(op);
      session.tracks[id] = emptyBundle(session.frames);
    });
    session.selectedId = session.ops[0].id;
    session.sceneId = scene.id;
  }

  function createSession(sceneId) {
    var map = presidentMap();
    var scene = pickScene(sceneId);
    var frames = FPS * 12;
    var session = {
      fps: FPS,
      frames: frames,
      frame: 0,
      clock: 0,
      playing: false,
      recording: false,
      recordMode: null,
      selectedId: "you",
      armedId: null,
      map: map,
      sceneId: scene.id,
      ops: [],
      tracks: {},
      bullets: [],
    };
    spawnScene(session, scene);
    return session;
  }

  function setDuration(session, seconds) {
    var frames = Math.max(FPS, Math.round(seconds * session.fps));
    var id;
    session.frames = frames;
    for (id in session.tracks) {
      var old = session.tracks[id];
      var neu = emptyBundle(frames);
      var i;
      for (i = 0; i < Math.min(old.action.length, frames); i++) {
        neu.action[i] = old.action[i];
        neu.attn[i] = old.attn[i];
      }
      session.tracks[id] = neu;
    }
    session.clock = Math.min(session.clock, frames - 1);
    session.frame = Math.floor(session.clock);
  }

  function addOp(session) {
    var n = session.ops.length;
    var id = "op" + n;
    while (findOp(session, id)) {
      n++;
      id = "op" + n;
    }
    var sp = spawnOf();
    var op = makeOp(id, "队友" + n, COLORS[n % COLORS.length], sp.you.x + 0.45 * n, sp.you.y, sp.you.view, {
      side: "you",
    });
    session.ops.push(op);
    session.tracks[id] = emptyBundle(session.frames);
    session.selectedId = id;
    return op;
  }

  function removeOp(session, id) {
    if (session.ops.length <= 1) return false;
    session.ops = session.ops.filter(function (o) {
      return o.id !== id;
    });
    delete session.tracks[id];
    if (session.selectedId === id) session.selectedId = session.ops[0].id;
    if (session.armedId === id) {
      session.armedId = null;
      session.recording = false;
      session.recordMode = null;
    }
    return true;
  }

  function syncFromTracks(session) {
    var i;
    for (i = 0; i < session.ops.length; i++) {
      var op = session.ops[i];
      var skipAction =
        session.recording &&
        session.recordMode === "action" &&
        (op.id === session.armedId || !!op.ai);
      var skipAttn = session.recording && session.recordMode === "attn" && op.id === session.armedId;
      var bundle = session.tracks[op.id];
      if (!skipAction) applyAction(op, sampleAt(bundle.action, session.clock));
      if (!skipAttn) applyAttn(op, sampleAttnAt(bundle.attn, session.clock));
    }
  }

  function seek(session, frame) {
    session.clock = clamp(frame, 0, session.frames - 1);
    session.frame = Math.floor(session.clock);
    var rec = session.recording;
    var mode = session.recordMode;
    session.recording = false;
    session.recordMode = null;
    syncFromTracks(session);
    session.recording = rec;
    session.recordMode = mode;
    if (frame <= 0) resetCombat(session);
    else session.bullets = [];
  }

  function play(session) {
    session.recording = false;
    session.recordMode = null;
    session.armedId = null;
    session.playing = true;
    if (session.clock >= session.frames - 1) {
      session.clock = 0;
      session.frame = 0;
    }
    if (session.clock === 0) resetCombat(session);
  }

  function firstPlayer(session) {
    var i;
    for (i = 0; i < session.ops.length; i++) {
      if (!session.ops[i].ai) return session.ops[i];
    }
    return session.ops[0];
  }

  function record(session, id, mode) {
    var op = findOp(session, id || session.selectedId);
    if (!op || (op.ai && mode !== "attn")) op = firstPlayer(session);
    if (!op) return;
    session.selectedId = op.id;
    session.armedId = op.id;
    session.recording = true;
    session.playing = false;
    session.recordMode = mode === "attn" ? "attn" : "action";
    if (session.clock >= session.frames - 1) {
      session.clock = 0;
      session.frame = 0;
    }
    if (session.clock === 0) resetCombat(session);
  }

  function stop(session) {
    session.recording = false;
    session.playing = false;
    session.recordMode = null;
    session.armedId = null;
  }

  function speedOf(op) {
    if (op.pose === "prone") return 0.7;
    if (op.pose === "crouch") return 1.1;
    if (op.ads) return 1.15;
    if (op.sprint) return 3.6;
    return 1.7;
  }

  function applyInput(session, op, input, dt) {
    if (!input || !op) return;
    if (input.lookDx) op.view = angNorm(op.view + input.lookDx);
    if (input.lookDy) op.pitch = clamp((op.pitch || 0) - input.lookDy, -1.2, 1.2);
    if (session.recordMode === "attn") {
      if (input.attnX != null) op.attnX = input.attnX;
      if (input.attnY != null) op.attnY = input.attnY;
      return;
    }
    if (op.dead || (op.hp != null && op.hp <= 0)) {
      op.firing = false;
      op.ads = false;
      op.sprint = false;
      return;
    }
    if (input.crouchToggle && op.jumpDur <= 0) {
      op.pose = op.pose === "crouch" ? "stand" : "crouch";
    }
    if (input.proneToggle && op.jumpDur <= 0) {
      op.pose = op.pose === "prone" ? "stand" : "prone";
    }
    if (input.pose === "stand" || input.pose === "crouch" || input.pose === "prone") {
      if (op.jumpDur <= 0) op.pose = input.pose;
    }
    op.firing = !!input.fire;
    op.ads = !!input.ads;
    var fwd = input.fwd || 0;
    var str = input.strafe || 0;
    if (input.sprint != null) op.sprint = !!input.sprint && op.pose === "stand" && op.jumpDur <= 0 && !op.ads;
    var peekT = 0;
    if (input.peekL) peekT += 1;
    if (input.peekR) peekT -= 1;
    if (peekT) op.peek = lerp(op.peek, peekT, Math.min(1, 8 * dt));
    else op.peek = lerp(op.peek, 0, Math.min(1, 10 * dt));
    if (op.jumpDur > 0) {
      op.jumpT += dt;
      var u = clamp(op.jumpT / op.jumpDur, 0, 1);
      var hopCurve = Math.sin(u * Math.PI);
      op.pose = "jump";
      op.sprint = false;
      var nx = lerp(op.jumpX0, op.jumpX0 + Math.cos(op.view) * op.jumpDist, u);
      var ny = lerp(op.jumpY0, op.jumpY0 + Math.sin(op.view) * op.jumpDist, u);
      var jumpZ0 = op.jumpZ0 || 0;
      var jumpLandZ = op.jumpLandZ || 0;
      op.standZ = lerp(jumpZ0, jumpLandZ, u);
      op.hop = hopCurve;
      tryMove(session.map, op, nx, ny);
      var support = supportZAt(session.map, op.x, op.y);
      var air = (op.standZ || 0) + hopHeightOf(op);
      if (u >= 0.5 && air <= support + 0.04) {
        op.standZ = support;
        op.hop = 0;
        op.jumpDur = 0;
        op.pose = "stand";
        return;
      }
      if (u >= 1) {
        op.jumpDur = 0;
        op.hop = 0;
        op.pose = "stand";
        op.standZ = support;
        return;
      }
      return;
    }
    var moving = Math.abs(fwd) > 0.1 || Math.abs(str) > 0.1 || op.sprint;
    if (input.jump) {
      if (op.pose === "crouch" || op.pose === "prone") {
        op.pose = "stand";
        op.sprint = false;
        return;
      }
      op.jumpDur = moving ? 0.9 : 0.65;
      op.jumpDist = moving ? JUMP_B : JUMP_S;
      op.jumpT = 0;
      op.jumpX0 = op.x;
      op.jumpY0 = op.y;
      op.jumpZ0 = op.standZ || 0;
      op.jumpLandZ = supportZAt(
        session.map,
        op.x + Math.cos(op.view) * op.jumpDist,
        op.y + Math.sin(op.view) * op.jumpDist
      );
      op.pose = "jump";
      return;
    }
    var mag = Math.sqrt(fwd * fwd + str * str);
    if (mag > 1) {
      fwd /= mag;
      str /= mag;
    }
    if (mag > 0.05) {
      var sp = speedOf(op);
      var fx = Math.cos(op.view);
      var fy = Math.sin(op.view);
      var rx = -fy;
      var ry = fx;
      tryMove(session.map, op, op.x + (fx * fwd + rx * str) * sp * dt, op.y + (fy * fwd + ry * str) * sp * dt);
    }
    if (op.standZ !== 0) {
      op.standZ = supportZAt(session.map, op.x, op.y);
    }
  }

  function los2d(map, op, tgt) {
    var eye = eyeOf(op);
    var dx = tgt.x - eye.x;
    var dy = tgt.y - eye.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 0.2) return true;
    var ang = Math.atan2(dy, dx);
    var pose = op.pose === "jump" ? "jump" : op.pose;
    return clipLen(eye.x, eye.y, ang, dist, map.covers, pose, eyeHeight(op)) >= dist - 0.25;
  }

  function nearestFoe(session, op) {
    var best = null;
    var bestD = 1e9;
    var i;
    for (i = 0; i < session.ops.length; i++) {
      var o = session.ops[i];
      if (o.id === op.id || o.dead || (o.hp != null && o.hp <= 0)) continue;
      if ((o.side || "you") === (op.side || "you")) continue;
      var d = Math.hypot(o.x - op.x, o.y - op.y);
      if (d < bestD) {
        best = o;
        bestD = d;
      }
    }
    return best;
  }

  function tickAi(session, op, dt) {
    if (!op.ai) return;
    if (op.dead || (op.hp != null && op.hp <= 0)) {
      op.firing = false;
      op.ads = false;
      op.sprint = false;
      return;
    }
    var lookX = op.ai.lookX != null ? op.ai.lookX : op.x + Math.cos(op.view);
    var lookY = op.ai.lookY != null ? op.ai.lookY : op.y + Math.sin(op.view);
    var holdAng = Math.atan2(lookY - op.y, lookX - op.x);
    var want = holdAng;
    var foe = nearestFoe(session, op);
    var see = false;
    var dist = 0;
    var ang = holdAng;
    var inHold = false;
    if (foe) {
      ang = Math.atan2(foe.y - op.y, foe.x - op.x);
      dist = Math.hypot(foe.x - op.x, foe.y - op.y);
      see = los2d(session.map, op, foe) && dist < 36;
      inHold = Math.abs(angNorm(ang - holdAng)) < 0.5;
      if (op.ai.kind === "attack") want = ang;
      else if (see && inHold) want = ang;
    }
    op.view += angNorm(want - op.view) * Math.min(1, 5 * dt);
    var aimed = Math.abs(angNorm(ang - op.view)) < 0.16;
    var engage = see && aimed && (op.ai.kind === "attack" || inHold);
    op.ads = engage && dist > 6;
    op.firing = engage;
    if (op.ai.kind === "attack" && foe && !(see && dist < 8)) {
      op.sprint = dist > 12 && op.pose === "stand";
      var sp = speedOf(op);
      var dx = foe.x - op.x;
      var dy = foe.y - op.y;
      var ox = op.x;
      var oy = op.y;
      if (Math.abs(dx) >= Math.abs(dy)) {
        tryMove(session.map, op, op.x + Math.sign(dx) * sp * dt, op.y);
        if (Math.abs(op.x - ox) < 0.004) tryMove(session.map, op, op.x, op.y + Math.sign(dy) * sp * dt);
      } else {
        tryMove(session.map, op, op.x, op.y + Math.sign(dy) * sp * dt);
        if (Math.abs(op.y - oy) < 0.004) tryMove(session.map, op, op.x + Math.sign(dx) * sp * dt, op.y);
      }
    } else {
      op.sprint = false;
    }
  }

  function liveTick(session, input, dt) {
    var live = null;
    if (session.recording) live = findOp(session, session.armedId);
    else if (!session.playing) live = findOp(session, session.selectedId);
    if (live && !live.ai) applyInput(session, live, input, dt);
    var i;
    if (!session.playing) {
      for (i = 0; i < session.ops.length; i++) {
        if (session.ops[i].ai) tickAi(session, session.ops[i], dt);
      }
    }
    tickCombat(session, dt);
  }

  function stamp(session) {
    var fi = Math.min(Math.floor(session.clock), session.frames - 1);
    session.frame = fi;
    if (!session.recording || !session.armedId) return;
    var op = findOp(session, session.armedId);
    if (!op || !session.tracks[op.id]) return;
    var bundle = session.tracks[op.id];
    if (session.recordMode === "attn") bundle.attn[fi] = captureAttn(op);
    else {
      bundle.action[fi] = captureAction(op);
      var i;
      for (i = 0; i < session.ops.length; i++) {
        var a = session.ops[i];
        if (!a.ai || a.id === op.id || !session.tracks[a.id]) continue;
        session.tracks[a.id].action[fi] = captureAction(a);
      }
    }
  }

  function advanceClock(session, dt) {
    if (!(session.playing || session.recording)) return;
    stamp(session);
    session.clock += dt * session.fps;
    if (session.clock >= session.frames - 1e-6) {
      session.clock = session.frames - 1;
      session.frame = session.frames - 1;
      stamp(session);
      syncFromTracks(session);
      stop(session);
      return;
    }
    session.frame = Math.min(Math.floor(session.clock), session.frames - 1);
    syncFromTracks(session);
  }

  function stepFrame(session, input) {
    var dt = 1 / session.fps;
    liveTick(session, input, dt);
    if (session.playing || session.recording) advanceClock(session, dt);
  }

  function normalizeBundle(src, frames) {
    var neu = emptyBundle(frames);
    var action = [];
    var attn = [];
    if (!src) src = {};
    if (Array.isArray(src)) action = src;
    else {
      action = src.action || [];
      attn = src.attn || [];
    }
    var i;
    for (i = 0; i < Math.min(action.length, frames); i++) {
      var sm = action[i];
      if (sm && sm.attnX != null && !attn[i]) {
        neu.attn[i] = { attnX: sm.attnX, attnY: sm.attnY };
      }
      neu.action[i] = sm
        ? {
            x: sm.x,
            y: sm.y,
            view: sm.view,
            pitch: sm.pitch || 0,
            pose: sm.pose,
            peek: sm.peek,
            sprint: sm.sprint,
            hop: sm.hop,
            standZ: sm.standZ || 0,
            firing: !!sm.firing,
            ads: !!sm.ads,
          }
        : null;
    }
    for (i = 0; i < Math.min(attn.length, frames); i++) neu.attn[i] = attn[i] || neu.attn[i];
    return neu;
  }

  function exportJSON(session) {
    var tracks = {};
    var id;
    for (id in session.tracks) tracks[id] = session.tracks[id];
    var src = session.map && session.map.source;
    return {
      fps: session.fps,
      frames: session.frames,
      map: "core",
      mapRevision: src && (src.geometryRevision || src.sourceHash || src.hash) || undefined,
      scene: session.sceneId,
      ops: session.ops.map(function (o) {
        return {
          id: o.id,
          name: o.name,
          color: o.color,
          x: o.x,
          y: o.y,
          view: o.view,
          side: o.side,
          ai: o.ai,
        };
      }),
      tracks: tracks,
    };
  }

  function importJSON(data) {
    if (!data || !data.tracks) return createSession("west-hold");
    var session = createSession(data.scene || "west-hold");
    session.fps = data.fps || FPS;
    setDuration(session, (data.frames || session.frames) / session.fps);
    if (data.ops && data.ops.length) {
      session.ops = data.ops.map(function (o, i) {
        return makeOp(o.id, o.name || "圆", o.color || COLORS[i % COLORS.length], o.x, o.y, o.view, {
          side: o.side || (o.ai ? "enemy" : "you"),
          ai: o.ai || null,
        });
      });
      session.tracks = {};
      session.ops.forEach(function (o) {
        session.tracks[o.id] = normalizeBundle(data.tracks[o.id], session.frames);
      });
      session.selectedId = session.ops[0].id;
    }
    seek(session, 0);
    return session;
  }

  var api = {
    FPS: FPS,
    HEAD_M: HEAD_M,
    PEEK_M: PEEK_M,
    JUMP_S: JUMP_S,
    JUMP_B: JUMP_B,
    HOP_H: HOP_H,
    hopHeightM: hopHeightM,
    MAX_HP: MAX_HP,
    DMG_HEAD: DMG_HEAD,
    DMG_BODY: DMG_BODY,
    DMG_LIMB: DMG_LIMB,
    createSession: createSession,
    setDuration: setDuration,
    addOp: addOp,
    removeOp: removeOp,
    seek: seek,
    play: play,
    record: record,
    stop: stop,
    stepFrame: stepFrame,
    liveTick: liveTick,
    advanceClock: advanceClock,
    applyInput: applyInput,
    captureAction: captureAction,
    lastSample: lastSample,
    sampleAt: sampleAt,
    recordedCount: recordedCount,
    findOp: findOp,
    exportJSON: exportJSON,
    importJSON: importJSON,
    eyeOf: eyeOf,
    eyeHeight: eyeHeight,
    poseTag: poseTag,
    fovPts: fovPts,
    clipLen: clipLen,
    coverBlocks: coverBlocks,
    camMode: camMode,
    nearMap: nearMap,
    farMap: farMap,
    coreMap: coreMap,
    presidentMap: presidentMap,
    sceneList: sceneList,
    pickScene: pickScene,
    tickAi: tickAi,
    blockedAt: blockedAt,
    coverH: coverH,
    coverZMin: coverZMin,
    coverTop: coverTop,
    coverRay3: coverRay3,
    lerpAction: lerpAction,
    supportZAt: supportZAt,
    groundZAt: groundZAt,
    clipUp: clipUp,
    gridVal: gridVal,
    lookDir: lookDir,
    hitPart: hitPart,
    hitboxes: hitboxes,
    tickCombat: tickCombat,
    resetCombat: resetCombat,
    spawnShot: spawnShot,
  };
  root.StudioEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
