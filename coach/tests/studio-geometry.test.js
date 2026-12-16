var assert = require("assert");
var Model = require("../js/studio-map-model.js");
require(require("path").join(process.env.STUDIO_MAP_DIR || require("path").resolve(__dirname, "../js"), "studio-map-catalog.js"));
var E = require("../js/studio-engine.js");

function approx(a, b, eps) {
  assert.ok(Math.abs(a - b) < (eps || 1e-6), a + " != " + b);
}
function visFoot(op) {
  return (op.standZ || 0) + E.hopHeightM(op.hop);
}
function assertFootStep(prev, op, dt) {
  var f = visFoot(op);
  var df = Math.abs(f - prev);
  assert.ok(df < 0.28, "脚底每帧有界 dt=" + dt + " df=" + df + " foot=" + f);
  var cap = E.captureAction(op);
  approx(f, (cap.standZ || 0) + E.hopHeightM(cap.hop), 0.001);
  return f;
}

function synthMap(covers, extra) {
  extra = extra || {};
  return {
    id: "synth",
    mapW: extra.mapW || 20,
    mapH: extra.mapH || 20,
    walk: extra.walk || [{ x: 0, y: 0, w: 20, h: 20 }],
    covers: covers || [],
    floors: extra.floors || [],
    ceilingM: extra.ceilingM != null ? extra.ceilingM : 4.7,
    grid: extra.grid || null,
  };
}

function lowBox(x, y, zh, climb) {
  return { type: "crate-low", x: x, y: y, w: 1, h: 1, zh: zh, climb: !!climb };
}

function highBox(x, y, zh) {
  return { type: "crate-high", x: x, y: y, w: 1, h: 1, zh: zh };
}

var cat = {
  hallWmm: 18.4,
  xmin: 0,
  ymin: 0,
  xmax: 20,
  ymax: 20,
  ceilingM: 4.7,
  source: { kind: "3mf", plate: "top_12", mmToM: 1 },
  buildings: [
    {
      id: "core",
      name: "t",
      walls: [{ x: 0, y: 0, w: 0.3, h: 4, zh: 4.7, tint: 0x111111 }],
      covers: [
        { type: "crate-low", x: 2, y: 2, w: 1, h: 1, zh: 0.7, climb: true },
        { type: "crate-high", x: 4, y: 2, w: 1, h: 1, zh: 1.9 },
        { type: "window", x: 6, y: 2, w: 1.2, h: 0.2, zMin: 1.2, zh: 1.0 },
      ],
      glass: [{ x: 8, y: 0, w: 2, h: 0.1, zh: 2.2 }],
      windows: [{ x: 8, y: 2, w: 1, h: 0.2, zMin: 2.0, zh: 2.7 }],
      doors: [{ hx: 3, hy: 0.5, len: 1.2, ang: 0, zh: 2.1, zMin: 0 }],
    },
  ],
  grid: {
    originMmX: 0,
    originMmY: 0,
    cellMm: 1,
    cols: 4,
    rows: 1,
    cells: [1, 3, 3, 2],
    heights: [0, 0.7, 1.9, 4.7],
    zMins: [0, 0, 0, 0],
  },
};

var metricCat = JSON.parse(JSON.stringify(cat));
metricCat.mmToM = .5;
metricCat.grid.groundHeights = [0, .25, -.1, 0];
metricCat.grid.slabs = { 1: [[.25, .95]] };
var metricMap = Model.fromCatalog(metricCat).compile();
approx(metricMap.grid.cell, .5);
approx(metricMap.covers.filter(function (c) { return c.type === "crate-low"; })[0].x, 3);
approx(metricMap.covers.filter(function (c) { return c.type === "crate-low"; })[0].zh, .7);
approx(metricMap.grid.groundHeights[1], .25);
assert.deepStrictEqual(metricMap.grid.slabs[1], [[.25, .95]], "米制高度不能跟水平比例重复缩放");
[0, -1, NaN, Infinity, null, "0.5"].forEach(function (value) {
  var invalid = Object.assign({}, cat, { mmToM: value });
  assert.throws(function () { Model.fromCatalog(invalid); }, /mmToM/, "显式无效比例不能静默退回18.4米");
});
var compiled = Model.fromCatalog(cat).compile();
assert.ok(compiled.source && compiled.source.kind === "3mf", "source 可追溯");
assert.ok(compiled.source.plate === "top_12");
var lows = compiled.covers.filter(function (c) {
  return c.type === "crate-low";
});
assert.strictEqual(lows.length, 1);
approx(lows[0].zh, 0.7);
assert.ok(lows[0].climb);
assert.ok(lows[0].zMin == null || lows[0].zMin === 0);
var lintelWin = compiled.covers.filter(function (c) {
  return c.type === "window" && c.zMin > 0;
});
assert.ok(lintelWin.length >= 1, "窗楣 zMin 保留");
approx(lintelWin[0].zMin, 2.0);
approx(lintelWin[0].zh, 2.7);
approx(E.coverZMin(lintelWin[0]), 2.0);
approx(E.coverTop(lintelWin[0]), 4.7);
approx(E.coverH(lintelWin[0]), 2.7);
var door = compiled.covers.filter(function (c) {
  return c.type === "door";
})[0];
assert.ok(door);
approx(door.zh, 2.1);
assert.strictEqual(door.zMin, 0, "zMin=0 保留");
assert.ok(compiled.grid.heights && compiled.grid.heights.length === compiled.grid.cells.length);
assert.ok(compiled.grid.zMins && compiled.grid.zMins.length === compiled.grid.cells.length);
approx(compiled.grid.heights[1], 0.7);

var oldCat = {
  hallWmm: 18.4,
  xmin: 0,
  ymin: 0,
  xmax: 10,
  ymax: 10,
  buildings: [{ id: "a", name: "a", covers: [{ type: "crate", x: 1, y: 1, w: 1, h: 1 }] }],
};
var oldMap = Model.fromCatalog(oldCat).compile();
assert.ok(oldMap.covers.length >= 1, "旧 catalog 无新字段仍可编");
assert.ok(!oldMap.grid);
approx(E.coverZMin(oldMap.covers[0]), 0);
approx(E.coverH(oldMap.covers[0]), 1.15);
approx(E.coverTop(oldMap.covers[0]), 1.15);

var low = lowBox(5, 5, 0.7, true);
assert.strictEqual(E.coverBlocks(low, "stand"), false, "站立看见矮箱顶");
assert.strictEqual(E.coverBlocks(low, "prone"), true, "趴下被 0.7 箱挡住");
assert.strictEqual(E.coverBlocks(low, "crouch", 0.5), true, "眼高 0.5 被 0.7 箱挡住");
assert.strictEqual(E.coverBlocks(low, "crouch", 0.95), false, "蹲眼 0.95 高于 0.7 箱");
var high = highBox(5, 5, 1.9);
assert.strictEqual(E.coverBlocks(high, "stand"), true, "站立被高柜挡住");
assert.strictEqual(E.coverBlocks(high, "jump"), false, "跳起眼高超过 1.9 柜");

var losMap = synthMap([low]);
var standEye = E.eyeHeight({ pose: "stand", hop: 0, standZ: 0 });
var proneEye = E.eyeHeight({ pose: "prone", hop: 0, standZ: 0 });
var losStand = E.clipLen(5.5, 4.2, Math.PI / 2, 4, losMap.covers, "stand", standEye);
assert.ok(losStand > 3.5, "站立视线越过矮箱 " + losStand);
var losProne = E.clipLen(5.5, 4.2, Math.PI / 2, 4, losMap.covers, "prone", proneEye);
assert.ok(losProne < 1.2, "趴下视线撞矮箱 " + losProne);

var footMap = synthMap([lowBox(3, 3, 0.7, true), highBox(6, 3, 1.9)]);
assert.ok(E.blockedAt(footMap, 3.5, 3.5, 0.12, { standZ: 0, hopH: 0.2, pose: "stand" }), "脚底 0.2 不能穿 0.7 箱");
assert.ok(
  !E.blockedAt(footMap, 3.5, 3.5, 0.12, { standZ: 0, hopH: 0.75, pose: "jump" }),
  "脚底 0.75 且 climb 可越过 0.7"
);
assert.ok(
  E.blockedAt(footMap, 6.5, 3.5, 0.12, { standZ: 0, hopH: 0.75, pose: "jump" }),
  "脚底 0.75 不能穿 1.9 高柜"
);
assert.ok(E.blockedAt(footMap, 6.5, 3.5, 0.12, { standZ: 0, hopH: 1.0, pose: "jump" }), "高柜无 climb，跳高也穿不过");
assert.ok(!E.blockedAt(footMap, 1, 1, 0.12), "空地可走");

var noClimb = synthMap([lowBox(3, 3, 0.7, false)]);
assert.ok(
  E.blockedAt(noClimb, 3.5, 3.5, 0.12, { standZ: 0, hopH: 0.75, pose: "jump" }),
  "未标 climb 不攀"
);

var gridMap = synthMap([lowBox(1, 0, 0.7, true)], {
  grid: {
    originX: 0,
    originY: 0,
    cell: 1,
    cols: 4,
    rows: 1,
    cells: [1, 3, 3, 2],
    heights: [0, 0.7, 1.9, 4.7],
    zMins: [0, 0, 0, 0],
  },
});
assert.ok(!E.blockedAt(gridMap, 0.5, 0.5, 0.12), "grid 走格");
assert.ok(E.blockedAt(gridMap, 1.5, 0.5, 0.12, { hopH: 0.2, pose: "stand" }), "grid 0.7 箱脚底 0.2 挡住");
assert.ok(
  !E.blockedAt(gridMap, 1.5, 0.5, 0.12, { hopH: 0.75, pose: "jump" }),
  "grid 0.7 箱 climb 脚底 0.75 可过"
);
assert.ok(E.blockedAt(gridMap, 2.5, 0.5, 0.12, { hopH: 0.75, pose: "jump" }), "grid 1.9 无 climb 不可过");
assert.ok(E.blockedAt(gridMap, 3.5, 0.5, 0.12, { hopH: 1, pose: "jump" }), "grid 墙不可过");
var stacked = synthMap([
  { type: "crate-low", x: 1, y: 1, w: 1.2, h: 1.2, zh: 0.5, climb: true },
  { type: "crate-low", x: 1.1, y: 1.1, w: 1, h: 1, zh: 0.7, climb: true },
]);
approx(E.supportZAt(stacked, 1.6, 1.6, 0.04), 0.7);

var lintel = { type: "wall", x: 2, y: 2, w: 1.5, h: 0.3, zMin: 1.2, zh: 1.5 };
var walkLintel = { type: "wall", x: 2, y: 2, w: 1.5, h: 0.3, zMin: 2.0, zh: 2.7 };
var winMap = synthMap([lintel]);
assert.ok(
  !E.blockedAt(synthMap([walkLintel]), 2.7, 2.15, 0.12, { standZ: 0, hopH: 0, pose: "stand" }),
  "窗下可走，身体低于窗楣"
);
assert.ok(E.coverBlocks(lintel, "stand", 1.55), "眼高落在窗楣厚度内则挡视线");
assert.ok(!E.coverBlocks(lintel, "crouch", 0.95), "蹲眼在窗楣之下可看见");
var upLen = E.clipLen(1.5, 2.15, 0, 5, winMap.covers, "stand", 1.55);
assert.ok(upLen < 1.2, "水平视线撞窗楣 " + upLen);
var underLen = E.clipLen(1.5, 2.15, 0, 5, winMap.covers, "crouch", 0.95);
assert.ok(underLen > 4, "低于窗楣的水平视线穿过 " + underLen);

var box = { type: "crate", x: 4, y: 4, w: 2, h: 2, zh: 1.0 };
var rayMap = synthMap([box]);
var tHit = E.coverRay3(rayMap, 3, 5, 0.5, 1, 0, 0, 10);
assert.ok(tHit > 0.9 && tHit < 1.2, "水平射线打到箱子 " + tHit);
var tMiss = E.coverRay3(rayMap, 3, 5, 1.2, 1, 0, 0, 10);
assert.ok(tMiss > 9, "高于箱子顶的水平射线穿过 " + tMiss);
var tVert = E.coverRay3(rayMap, 5, 5, 2, 0, 0, -1, 10);
assert.ok(tVert > 0.9 && tVert < 1.15, "竖直向下打到箱顶 " + tVert);
var tInside = E.coverRay3(rayMap, 5, 5, 0.5, 1, 0, 0, 10);
assert.ok(tInside < 0.05, "起点在盒内立即命中 " + tInside);
var tSkew = E.coverRay3(rayMap, 3, 5, 1.4, 1, 0, -0.5, 10);
assert.ok(tSkew > 0.5 && tSkew < 3, "先入平面再进 Z 区间 " + tSkew);
var tSkewMiss = E.coverRay3(rayMap, 3, 5, 1.4, 1, 0, 0.2, 10);
assert.ok(tSkewMiss > 9, "斜向上始终在顶面之上 " + tSkewMiss);

var doorC = { type: "door", hx: 8, hy: 4, len: 1.6, ang: Math.PI / 2, zh: 2.1 };
var doorMap = synthMap([doorC]);
var tDoor = E.coverRay3(doorMap, 8.0, 3, 1.0, 0, 1, 0, 10);
assert.ok(tDoor > 0.8 && tDoor < 1.3, "旋转门薄盒挡住水平弹 " + tDoor);
var tDoorOver = E.coverRay3(doorMap, 8.0, 3, 2.3, 0, 1, 0, 10);
assert.ok(tDoorOver > 9, "高于门扇的射线穿过 " + tDoorOver);
var tDoorSide = E.coverRay3(doorMap, 8.4, 3.0, 1.0, -1, 0, 0, 10);
assert.ok(tDoorSide > 9, "门是薄盒不是无限平面 " + tDoorSide);

var ceilHit = E.coverRay3(rayMap, 1, 1, 1.0, 0, 0, 1, 10);
assert.ok(ceilHit > 3.5 && ceilHit < 4.0, "上视打到天花板 " + ceilHit);
var indoorEye = 1.55;
assert.ok(E.clipUp(rayMap, 1, 1, indoorEye) <= 4.7 - indoorEye + 0.1);

var a = {
  x: 0,
  y: 0,
  view: 0,
  pitch: 0,
  pose: "stand",
  peek: 0,
  sprint: false,
  hop: 0,
  standZ: 0,
  firing: false,
  ads: false,
};
var b = {
  x: 0,
  y: 0,
  view: 0,
  pitch: 0,
  pose: "stand",
  peek: 0,
  sprint: false,
  hop: 0,
  standZ: 0.7,
  firing: false,
  ads: false,
};
var mid = E.lerpAction(a, b, 0.5);
approx(mid.standZ, 0.35);
var track = [null, null];
track[0] = a;
track[1] = b;
var sampled = E.sampleAt(track, 0.5);
approx(sampled.standZ, 0.35);

var s = E.createSession("west-hold");
var you = E.findOp(s, "you");
var crate = lowBox(4, 8, 0.7, true);
s.map = synthMap([crate]);
you.x = 4.5;
you.y = 7.2;
you.view = Math.PI / 2;
you.pose = "stand";
you.standZ = 0;
you.hop = 0;
you.jumpDur = 0;
E.applyInput(s, you, { jump: true, fwd: 1 }, 0.016);
assert.ok(you.jumpDur > 0, "起跳");
var n = 0;
var prevFoot = visFoot(you);
while (you.jumpDur > 0 && n < 120) {
  E.applyInput(s, you, { fwd: 1 }, 1 / 30);
  n++;
  prevFoot = assertFootStep(prevFoot, you, 1 / 30);
}
assert.ok(n < 120, "跳跃结束");
approx(you.standZ, 0.7, 0.05);
assert.ok(you.y > 7.6, "落到矮箱上 y=" + you.y);
var eyeOn = E.eyeHeight(you);
assert.ok(eyeOn > 2.1, "站上矮箱后眼高含 standZ " + eyeOn);

you.view = -Math.PI / 2;
var yBox = you.y;
for (n = 0; n < 40; n++) E.applyInput(s, you, { fwd: 1 }, 0.05);
assert.ok(you.y < yBox - 0.4, "从矮箱走下 y=" + you.y);
approx(you.standZ, 0, 0.05);

var hopPeak = E.HOP_H || 1;
assert.ok(hopPeak >= 0.95 && hopPeak <= 1.05, "跳跃顶高约 1m");
var peakEye = E.eyeHeight({ pose: "stand", hop: 1, standZ: 0 });
approx(peakEye, 1.55 + hopPeak, 0.02);
approx(E.hopHeightM(1), hopPeak);
approx(E.coverH({ type: "wall" }, { ceilingM: 4.331 }), 4.331);
approx(E.coverTop({ type: "wall" }, { ceilingM: 4.331 }), 4.331);

var wall0 = synthMap([], {
  ceilingM: 4.331,
  grid: {
    originX: 0,
    originY: 0,
    cell: 1,
    cols: 2,
    rows: 1,
    cells: [1, 2],
    heights: [0, 0],
    zMins: [0, 0],
  },
});
assert.ok(!E.blockedAt(wall0, 0.5, 0.5, 0.12), "走格");
assert.ok(E.blockedAt(wall0, 1.5, 0.5, 0.12), "val2+height0 墙始终挡");
assert.ok(E.blockedAt(wall0, 1.5, 0.5, 0.12, { hopH: 1, pose: "jump" }), "height0 墙跳高也挡");

var cover0 = synthMap([], {
  ceilingM: 4.331,
  grid: {
    originX: 0,
    originY: 0,
    cell: 1,
    cols: 2,
    rows: 1,
    cells: [1, 3],
    heights: [0, 0],
    zMins: [0, 0],
  },
});
assert.ok(E.blockedAt(cover0, 1.5, 0.5, 0.12, { hopH: 0.75, pose: "jump" }), "val3+height0 无 climb 不穿");

var lintelG = synthMap([], {
  ceilingM: 4.7,
  grid: {
    originX: 0,
    originY: 0,
    cell: 1,
    cols: 2,
    rows: 1,
    cells: [1, 1],
    heights: [0, 4.7],
    zMins: [0, 2],
  },
});
assert.ok(!E.blockedAt(lintelG, 1.5, 0.5, 0.12, { pose: "stand" }), "站立过窗楣格");
assert.ok(
  E.blockedAt(lintelG, 1.5, 0.5, 0.12, { hopH: 1, pose: "jump" }),
  "跳跃头撞窗楣格"
);
var zMinOnly = synthMap([], {
  ceilingM: 4.7,
  grid: {
    originX: 0,
    originY: 0,
    cell: 1,
    cols: 2,
    rows: 1,
    cells: [1, 1],
    zMins: [0, 2],
  },
});
assert.ok(!E.blockedAt(zMinOnly, 1.5, 0.5, 0.12, { pose: "stand" }), "仅 zMins 站立过窗楣");
assert.ok(
  E.blockedAt(zMinOnly, 1.5, 0.5, 0.12, { hopH: 1, pose: "jump" }),
  "仅 zMins 跳跃头撞到天花板"
);

var lintelC = { type: "wall", x: 2, y: 2, w: 1.5, h: 0.3, zMin: 1.2, zh: 1.5 };
var lintelRay = synthMap([lintelC]);
var tLint = E.coverRay3(lintelRay, 1.5, 2.15, 1.55, 1, 0, 0, 10);
assert.ok(tLint > 0.4 && tLint < 1.2, "coverRay3 打到窗楣 " + tLint);
var tUnder = E.coverRay3(lintelRay, 1.5, 2.15, 0.95, 1, 0, 0, 10);
assert.ok(tUnder > 9, "低于窗楣的弹穿过 " + tUnder);

var prodClimb = synthMap([lowBox(1, 1, 0.7, true)], {
  grid: {
    originX: 0,
    originY: 0,
    cell: 1,
    cols: 3,
    rows: 3,
    cells: [1, 1, 1, 1, 3, 1, 1, 1, 1],
  },
});
assert.ok(E.blockedAt(prodClimb, 1.5, 1.5, 0.12, { hopH: 0.2, pose: "stand" }), "无heights 仍靠 climb 挡住矮箱");
assert.ok(
  !E.blockedAt(prodClimb, 1.5, 1.5, 0.12, { hopH: 0.75, pose: "jump" }),
  "生产 grid 无 heights 可攀"
);
approx(E.supportZAt(prodClimb, 1.5, 1.5), 0.7);

var bothSup = synthMap([lowBox(1, 1, 0.7, true)], {
  grid: {
    originX: 0,
    originY: 0,
    cell: 1,
    cols: 3,
    rows: 3,
    cells: [1, 1, 1, 1, 3, 1, 1, 1, 1],
    heights: [0, 0, 0, 0, 0.7, 0, 0, 0, 0],
    zMins: [0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
});
approx(E.supportZAt(bothSup, 1.5, 1.5), 0.7, 0.02);

you.x = 4.5;
you.y = 8.5;
you.view = -Math.PI / 2;
you.pose = "stand";
you.standZ = 0.7;
you.hop = 0;
you.jumpDur = 0;
E.applyInput(s, you, { jump: true, fwd: 1 }, 0.016);
assert.ok(you.jumpDur > 0, "从箱上起跳");
var offSeen = false;
n = 0;
prevFoot = visFoot(you);
while (you.jumpDur > 0 && n < 120) {
  E.applyInput(s, you, { fwd: 1 }, 1 / 30);
  n++;
  prevFoot = assertFootStep(prevFoot, you, 1 / 30);
  if (you.y < 7.95) {
    offSeen = true;
    assert.ok(
      you.standZ < 0.15 || you.hop > 0.08,
      "离支撑不 hop≈0 却挂箱高 hop=" + you.hop + " standZ=" + you.standZ
    );
    var capAir = E.captureAction(you);
    approx(E.eyeHeight(you), 1.55 + E.hopHeightM(capAir.hop) + (capAir.standZ || 0), 0.04);
  }
}
assert.ok(offSeen, "跳离箱子");
approx(you.standZ, 0, 0.05);
approx(you.hop, 0, 0.05);
var capLand = E.captureAction(you);
approx(capLand.standZ, 0, 0.05);
approx(E.eyeHeight(you), 1.55, 0.08);
assert.ok(!E.supportZAt(s.map, you.x, you.y), "落地无支撑");

function ceilCoversCell(rects, grid, col, row) {
  var cx = grid.originX + (col + 0.5) * grid.cell;
  var cy = grid.originY + (row + 0.5) * grid.cell;
  var i;
  for (i = 0; i < rects.length; i++) {
    var p = rects[i];
    if (cx >= p.x && cx < p.x + p.w && cy >= p.y && cy < p.y + p.h) return true;
  }
  return false;
}
function assertCeilFootprint(grid, msg) {
  var rects = Model.mergeOccupiedRects(grid);
  var r;
  var c;
  var occN = 0;
  var area = 0;
  rects.forEach(function (p) {
    area += p.w * p.h;
  });
  for (r = 0; r < grid.rows; r++) {
    for (c = 0; c < grid.cols; c++) {
      var occ = grid.cells[r * grid.cols + c] !== 0;
      if (occ) occN++;
      var hit = ceilCoversCell(rects, grid, c, r);
      if (occ) assert.ok(hit, (msg || "天花") + " 应盖住非0格 c=" + c + " r=" + r);
      else assert.ok(!hit, (msg || "天花") + " 不得盖花园格 c=" + c + " r=" + r);
    }
  }
  approx(area, occN * grid.cell * grid.cell);
  return rects;
}

var ceilC = {
  originX: 2,
  originY: 3,
  cell: 0.5,
  cols: 4,
  rows: 3,
  cells: [2, 1, 1, 2, 3, 0, 0, 1, 2, 1, 3, 2],
};
var ceilRects = assertCeilFootprint(ceilC, "C形室内");
assert.ok(ceilRects.length >= 2, "C 形天花不能合成整块 AABB");
assert.ok(
  ceilCoversCell(ceilRects, ceilC, 0, 1),
  "天花含家具/墙格而不是只铺 walk"
);
assertCeilFootprint(
  { originX: 0, originY: 0, cell: 1, cols: 3, rows: 1, cells: [1, 1, 1] },
  "走道条"
);
assert.strictEqual(
  Model.mergeOccupiedRects({
    originX: 0,
    originY: 0,
    cell: 1,
    cols: 2,
    rows: 2,
    cells: [0, 0, 0, 0],
  }).length,
  0,
  "全花园无天花"
);
assert.deepStrictEqual(Model.mergeOccupiedRects(null), []);
assert.deepStrictEqual(Model.mergeOccupiedRects({}), []);

var terrainMap = synthMap([], { grid: {
  originX: 1, originY: 1, cell: .5, cols: 4, rows: 3,
  cells: [1,1,1,1, 1,1,1,1, 1,1,1,1],
  groundHeights: [0,.2,.4,.6, 0,.2,.4,.6, 0,.2,.4,.6],
  slabs: {"2": [[2.8,3.0]], "6": [[2.8,3.0]], "10": [[2.8,3.0]]}
} });
approx(E.groundZAt(terrainMap, 2.25, 1.75), .4);
assert.ok(!E.blockedAt(terrainMap, 2.25, 1.75, .1), "抬高地面不是从零开始的家具墙");
assert.ok(E.blockedAt(terrainMap, 2.25, 1.75, .1, {standZ:.4, hopH:1}), "台阶上跳跃仍受独立窗楣区间阻挡");
var terrainSession = E.createSession("west-hold");
terrainSession.map = terrainMap;
var terrainOp = terrainSession.ops[0];
terrainOp.x=1.25; terrainOp.y=1.75; terrainOp.view=0; terrainOp.standZ=0;
for (var ti=0;ti<16;ti++) E.applyInput(terrainSession,terrainOp,{fwd:1},.016);
assert.ok(terrainOp.x>1.6 && terrainOp.standZ>=.2, "行走自动沿真实小台阶抬脚");
var openRoof = synthMap([]);
openRoof.ceilingSurfaces=[];
assert.strictEqual(E.clipUp(openRoof, 2,2,1.55), 1e6, "开顶源几何不伪造统一天花");
approx(E.coverRay3(openRoof,2,2,1.55,0,0,1,10),10);
var terrainCat=JSON.parse(JSON.stringify(cat));
terrainCat.grid.groundHeights=[0,.2,.4,.6];
terrainCat.grid.slabs={"2":[[2.8,3]]};
terrainCat.ceilingSurfaces=[];
var terrainCompiled=Model.fromCatalog(terrainCat).compile();
assert.deepStrictEqual(terrainCompiled.grid.groundHeights,[0,.2,.4,.6]);
assert.deepStrictEqual(terrainCompiled.grid.slabs,{"2":[[2.8,3]]});
assert.deepStrictEqual(terrainCompiled.ceilingSurfaces,[]);

var pane = {type:"glass",x:3,y:2,w:.1,h:2,zMin:0,zh:2.2};
var glassMap = synthMap([pane]);
approx(E.clipLen(2,3,0,4,glassMap.covers,"stand",1.55),4);
assert.ok(E.blockedAt(glassMap,3.05,3,.12),"透明玻璃不能穿人");
approx(E.coverRay3(glassMap,2,3,1.55,1,0,0,4),1);
approx(E.coverRay3(glassMap,2,3,1.55,1,0,0,4,"vision"),4);
var supportMap = synthMap([{type:"crate-low",x:2,y:2,w:2,h:2,zMin:.4,zh:.6,climb:true}],{grid:{
  originX:1,originY:1,cell:1,cols:5,rows:5,cells:Array(25).fill(1),groundHeights:Array(25).fill(.4),
  slabs:{"6":[[.4,1]],"7":[[.4,1]],"11":[[.4,1]],"12":[[.4,1]]}
}});
supportMap.grid.cells[6]=supportMap.grid.cells[7]=supportMap.grid.cells[11]=supportMap.grid.cells[12]=3;
var supportSession=E.createSession("west-hold");supportSession.map=supportMap;
var supportOp=supportSession.ops[0];supportOp.x=2.5;supportOp.y=2.5;supportOp.view=0;supportOp.standZ=1;
E.applyInput(supportSession,supportOp,{fwd:1},.016);
approx(supportOp.standZ,1,.001);

var lowerMap = synthMap([], {grid:{originX:1,originY:1,cell:1,cols:5,rows:5,
  cells:Array(25).fill(1),groundHeights:Array(25).fill(-.105),slabs:{}}});
var lowerSession=E.createSession("west-hold");lowerSession.map=lowerMap;
var lowerOp=lowerSession.ops[0];lowerOp.x=2.5;lowerOp.y=2.5;lowerOp.view=0;lowerOp.standZ=-.105;
E.applyInput(lowerSession,lowerOp,{jump:true},.016);
for(var lowerFrame=0;lowerFrame<60;lowerFrame++) E.applyInput(lowerSession,lowerOp,{},.016);
approx(lowerOp.standZ,-.105,.001);
approx(E.coverRay3(lowerMap,2.5,2.5,1,0,0,-1,4),1.105,.001);
approx(E.coverRay3(lowerMap,2.5,2.5,1,1,0,-1,4),1.105,.001);
approx(E.coverRay3(lowerMap,.5,2.5,1,1,0,-1,4),1.105,.001);
lowerMap.grid.groundHeights[7]=.4;
approx(E.coverRay3(lowerMap,2.5,2.5,.2,1,0,0,4),.5,.001);
lowerMap.grid.groundHeights[7]=-.105;
lowerMap.grid.cells[6]=2;lowerMap.grid.slabs[6]=[[-.105,-.02]];
assert.ok(E.blockedAt(lowerMap,2.5,2.5,.12),"低于基准面的实体仍挡人");
delete lowerMap.grid.slabs[6];
assert.ok(E.blockedAt(lowerMap,2.5,2.5,.12),"缺少区间的结构障碍不能静默放行");

function assertRenderedSlabs(map) {
  var g = map.grid;
  if (!g || !g.slabs) return;
  var bins = Array.from({ length: g.cells.length }, function () { return []; });
  map.covers.forEach(function (b) {
    if (b.type === "ground" || b.w == null) return;
    var c0 = Math.max(0, Math.ceil((b.x - g.originX) / g.cell - 0.5));
    var c1 = Math.min(g.cols, Math.ceil((b.x + b.w - g.originX) / g.cell - 0.5));
    var r0 = Math.max(0, Math.ceil((b.y - g.originY) / g.cell - 0.5));
    var r1 = Math.min(g.rows, Math.ceil((b.y + b.h - g.originY) / g.cell - 0.5));
    for (var r = r0; r < r1; r++) for (var c = c0; c < c1; c++) bins[r * g.cols + c].push([E.coverZMin(b), E.coverTop(b)]);
  });
  function union(list) {
    list.sort(function (a, b) { return a[0] - b[0]; });
    var out = [];
    list.forEach(function (p) {
      var last = out[out.length - 1];
      if (last && p[0] <= last[1] + 1e-5) last[1] = Math.max(last[1], p[1]);
      else out.push(p.slice());
    });
    return out;
  }
  bins.forEach(function (list, index) {
    var rendered = union(list);
    var collision = union((g.slabs[index] || []).map(function (p) { return p.slice(); }));
    assert.strictEqual(rendered.length, collision.length, "每个格的实体段数一致 " + index);
    rendered.forEach(function (p, i) {
      approx(p[0], collision[i][0], .025);
      approx(p[1], collision[i][1], .025);
    });
  });
}
assertRenderedSlabs(E.presidentMap());

console.log("studio-geometry tests ok");
