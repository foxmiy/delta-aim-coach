var assert = require("assert");
require(require("path").join(process.env.STUDIO_MAP_DIR || require("path").resolve(__dirname, "../js"), "studio-map-catalog.js"));
require("../js/studio-map-model.js");
var E = require("../js/studio-engine.js");

var s = E.createSession("west-hold");
assert.strictEqual(s.ops.length, 2);
assert.ok(s.tracks.you.action);
assert.ok(s.tracks.you.attn);
assert.strictEqual(s.map.id, "core");
assert.ok(s.map.mapW > 30 && s.map.mapW < 80, "总裁盘七字廊");
assert.ok(s.map.mapH >= 46, "含浮力黑室两侧长廊");
assert.ok(s.map.topImage, "俯视铺模型图");
assert.ok(s.map.ceilingM > 4.2 && s.map.ceilingM < 5.2, "保留总裁源件最大构件高度，不等同统一净高");
assert.ok(s.map.floors.length === 1 && s.map.floors[0].color === 0x6f8f58, "地板只留花园");
var walkCells = 0;
var gi;
for (gi = 0; gi < s.map.grid.cells.length; gi++) if (s.map.grid.cells[gi] === 1) walkCells++;
assert.ok(walkCells > 2000, "七字廊与大厅可走格");
assert.ok(E.blockedAt(s.map, 0.5, 0.5, 0.12), "花园四层不可走");
if (s.map.source && s.map.source.sourceOnlyGeometry) {
  assert.strictEqual(s.map.source.semanticCompleteness.glass, false, "打印源缺少材质时必须声明未还原玻璃");
  assert.strictEqual(s.map.source.semanticCompleteness.doorLeaves, false, "打印源缺少门扇时必须声明未还原");
  assert.ok(!s.map.covers.some(function (c) { return c.type === "glass" || c.type === "door" || c.type === "window"; }), "不伪造门扇或把实心窗楣画成透明玻璃");
} else {
  assert.ok(s.map.covers.some(function (c) { return c.type === "glass"; }), "入口首个隔断为透明防弹玻璃");
  assert.ok(s.map.source.calibrations.doors.length >= 3, "三处站立门洞校正可追溯");
  assert.strictEqual(s.map.source.calibrations.glass.geometryChanged, false, "玻璃替换源实体材质，不恢复旧手摆长条");
  var entranceCat = globalThis.StudioMapCatalog;
  var entranceScale = 18.4 / entranceCat.hallWmm;
  var entranceX = 2 + (128 - entranceCat.xmin) * entranceScale;
  var entranceY = 2 + (154 - entranceCat.ymin) * entranceScale;
  var entranceEye = E.groundZAt(s.map, entranceX, entranceY) + 1.55;
  assert.ok(E.coverRay3(s.map, entranceX, entranceY, entranceEye, 0, 1, 0, 1.2, "vision") >= 1.19, "进门后的第一块横隔断可透视，不是后方竖构件");
  assert.ok(E.coverRay3(s.map, entranceX, entranceY, entranceEye, 0, 1, 0, 1.2) < 1, "同一块入口玻璃仍阻挡弹道");
}
assert.ok(
  s.map.covers.filter(function (c) {
    return c.type === "crate" || c.type === "crate-low" || c.type === "crate-high";
  }).length >= 8,
  "室内托盘箱和保险柜"
);
assert.ok(
  s.map.covers.some(function (c) {
    return c.type === "wall" && c.zh > 2.5 && (c.w > 4 || c.h > 4);
  }),
  "总裁室大厅围墙"
);
assert.ok(!s.map.covers.some(function (c) { return c.type === "fence"; }), "室内不拿屋顶花园当掩体");
assert.ok(!E.blockedAt(s.map, s.ops[0].x, s.ops[0].y, 0.12), "绿出生点可站");
assert.ok(!E.blockedAt(s.map, s.ops[1].x, s.ops[1].y, 0.12), "红出生点可站");
assert.ok(s.ops[1].ai && s.ops[1].ai.kind === "hold", "敌方默认架点 AI");
assert.ok(
  Math.abs(s.ops[0].x - s.ops[1].x) < 0.2 || Math.abs(s.ops[0].y - s.ops[1].y) < 0.2,
  "架点和自己在同一通道"
);
var seeLen = E.clipLen(s.ops[0].x, s.ops[0].y, Math.PI / 2, 24, s.map.covers, "stand");
assert.ok(seeLen > 10, "西廊能看到对面架点");
var westX = s.ops[0].x;
var Lm = s.map.landmarks;
assert.ok(!E.blockedAt(s.map, Lm.westLane.x, Lm.westLane.y, 0.12), "长廊可走");
assert.ok(E.blockedAt(s.map, Lm.elev.x, Lm.elev.y, 0.12), "大厅中间电梯挡住");
assert.ok(!E.blockedAt(s.map, Lm.h2.x, Lm.h2.y, 0.12), "H2 口外可走");
assert.ok(!E.blockedAt(s.map, Lm.hallInW.x, Lm.hallInW.y, 0.12), "H2 口进大厅中部");
assert.ok(!E.blockedAt(s.map, Lm.h4.x, Lm.h4.y, 0.12), "H4 口可走");
assert.ok(!E.blockedAt(s.map, Lm.buoyLane.x, Lm.buoyLane.y, 0.12), "浮力廊可站");
assert.ok(!E.blockedAt(s.map, Lm.blackLane.x, Lm.blackLane.y, 0.12), "黑室廊可站");
function reachable(map, a, b, verifyWalk) {
  var g = map.grid;
  function cell(p) {
    return [Math.floor((p.x - g.originX) / g.cell), Math.floor((p.y - g.originY) / g.cell)];
  }
  var start = cell(a);
  var goal = cell(b);
  if (E.blockedAt(map, a.x, a.y, 0.12) || E.blockedAt(map, b.x, b.y, 0.12)) return false;
  var seen = {};
  var q = [start];
  seen[start[0] + "," + start[1]] = true;
  var qi = 0;
  while (qi < q.length) {
    var cur = q[qi++];
    if (cur[0] === goal[0] && cur[1] === goal[1]) {
      if (verifyWalk) {
        var path = [b];
        for (var step = cur; step; step = step[2]) {
          path.push({ x: g.originX + (step[0] + 0.5) * g.cell, y: g.originY + (step[1] + 0.5) * g.cell });
        }
        path.push(a);
        path.reverse();
        var walking = E.createSession("west-hold");
        walking.map = map;
        var walker = walking.ops[0];
        walker.x = a.x;
        walker.y = a.y;
        walker.standZ = E.groundZAt(map, a.x, a.y);
        for (var pi = 1; pi < path.length; pi++) {
          var target = path[pi];
          for (var frame = 0; frame < 40; frame++) {
            var distance = Math.hypot(target.x - walker.x, target.y - walker.y);
            if (distance < .002) break;
            walker.view = Math.atan2(target.y - walker.y, target.x - walker.x);
            E.applyInput(walking, walker, { fwd: 1 }, Math.min(.016, distance / 1.7));
          }
          if (Math.hypot(target.x - walker.x, target.y - walker.y) > .01 || walker.pose !== "stand") return false;
        }
      }
      return true;
    }
    var d;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (d = 0; d < 4; d++) {
      var nc = cur[0] + dirs[d][0];
      var nr = cur[1] + dirs[d][1];
      if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
      var wx = g.originX + (nc + 0.5) * g.cell;
      var wy = g.originY + (nr + 0.5) * g.cell;
      if (E.blockedAt(map, wx, wy, 0.12)) continue;
      var prevX = g.originX + (cur[0] + 0.5) * g.cell;
      var prevY = g.originY + (cur[1] + 0.5) * g.cell;
      if (Math.abs(E.groundZAt(map, wx, wy) - E.groundZAt(map, prevX, prevY)) > 0.24) continue;
      var k = nc + "," + nr;
      if (seen[k]) continue;
      seen[k] = true;
      q.push([nc, nr, cur]);
    }
  }
  return false;
}
assert.ok(reachable(s.map, Lm.westLane, Lm.buoyLane), "西廊通浮力廊");
assert.ok(reachable(s.map, Lm.eastLane, Lm.blackLane), "东廊通黑室廊");
assert.ok(Lm.buoyInterior && reachable(s.map, Lm.westLane, Lm.buoyInterior, true), "站立从西廊进入浮力门内区域");
assert.strictEqual(s.map.source.seams.black.roomInteriorAvailable, false, "东侧源房间是封块，完整室内目标尚未满足");
assert.ok(!Lm.blackInterior, "不伪造东侧房间可进落点");
assert.ok(reachable(s.map, Lm.westLane, Lm.westStairApproach, true), "西廊经源连接段站立到楼梯口前");
assert.ok(reachable(s.map, Lm.eastLane, Lm.eastStairApproach, true), "东廊经源连接段站立到楼梯口前");
assert.ok(Lm.presidentDoorOutside && reachable(s.map, Lm.presidentDoorOutside, Lm.presidentDoorInside, true), "总裁室中央门洞可站立贯穿");
if (Lm.presidentDoorOutside) {
  var doorX = 2 + (128 - globalThis.StudioMapCatalog.xmin) * 18.4 / globalThis.StudioMapCatalog.hallWmm;
  for (var doorY = 15; doorY <= 18; doorY += .1) {
    var worldY = 2 + (doorY + 128 - globalThis.StudioMapCatalog.ymin) * 18.4 / globalThis.StudioMapCatalog.hallWmm;
    assert.ok(!E.blockedAt(s.map, doorX, worldY, .12), "中央门洞站姿净空 y=" + doorY);
  }
  [-1, 1].forEach(function (side) {
    var catalog = globalThis.StudioMapCatalog;
    var scale = 18.4 / catalog.hallWmm;
    var a = { x: 2 + (128 + side * 18 - catalog.xmin) * scale, y: 2 + (151 - catalog.ymin) * scale };
    var b = { x: 2 + (128 + side * 23 - catalog.xmin) * scale, y: a.y };
    assert.ok(reachable(s.map, a, b, true), "总裁室侧门可站立贯穿 " + side);
  });
}
var elv = s.map.covers.filter(function (c) {
  return c.tint === 0x2a2c30 && Lm.elev.x >= c.x && Lm.elev.x <= c.x + c.w && Lm.elev.y >= c.y && Lm.elev.y <= c.y + c.h;
})[0];
assert.ok(elv && E.coverTop(elv) > 2.5 && E.coverTop(elv) < 3.0, "电梯源实体顶高约2.7m，不拉伸到4.33m");
var lows = s.map.covers.filter(function (c) { return c.type === "crate-low"; });
assert.ok(lows.length >= 4 && lows.every(function (c) { return c.zh > 0 && c.zh < 1; }), "低掩体保留实测高度");
assert.ok(lows.some(function (c) { return c.climb; }), "低掩体有可攀支撑面");
var highs = s.map.covers.filter(function (c) { return c.type === "crate-high"; });
assert.ok(highs.length >= 1 && highs.every(function (c) { return !c.climb; }), "高柜跳不上去");
lows.concat(highs).forEach(function (c) {
  ["stand", "crouch", "prone", "jump"].forEach(function (pose) {
    var eye = E.eyeHeight({ pose: pose, hop: pose === "jump" ? 1 : 0 });
    var bottom = E.coverZMin(c);
    var top = E.coverTop(c);
    if (Math.min(Math.abs(eye - bottom), Math.abs(eye - top)) < 0.05) return;
    assert.strictEqual(E.coverBlocks(c, pose, eye), eye >= bottom && eye <= top, "遮挡取决于实测高度而不是箱子类型");
  });
});
var youEye = E.eyeHeight({ pose: "stand" });
if (s.map.ceilingSurfaces) {
  assert.strictEqual(s.map.source.semanticCompleteness.ceiling, false, "源开顶尚未完成室内顶面还原");
  assert.strictEqual(E.clipUp(s.map, Lm.hallInW.x, Lm.hallInW.y, youEye), E.coverRay3(s.map, Lm.hallInW.x, Lm.hallInW.y, youEye, 0, 0, 1, 1e6), "开顶时上视只截真实结构，不补造统一顶面");
} else {
  assert.ok(E.clipUp(s.map, Lm.hallInW.x, Lm.hallInW.y, youEye) <= s.map.ceilingM - youEye + 0.1, "上视截到天花板");
}

var you = E.findOp(s, "you");
var x0 = you.x;
var y0 = you.y;
E.applyInput(s, you, { fwd: 1 }, 0.2);
assert.ok(Math.hypot(you.x - x0, you.y - y0) > 0.05, "W 沿视角前进");

you.view = 0;
you.x = westX;
you.y = 8.0;
E.applyInput(s, you, { lookDx: 0.3 }, 0.016);
assert.ok(Math.abs(you.view - 0.3) < 1e-6, "鼠标增量转视角");

you.jumpDur = 0;
you.hop = 0;
you.pose = "stand";
E.applyInput(s, you, { jump: true }, 0.016);
assert.strictEqual(you.jumpDist, E.JUMP_S, "站着跳是小跳");
you.jumpDur = 0;
you.hop = 0;
you.pose = "stand";
E.applyInput(s, you, { jump: true, fwd: 1 }, 0.016);
assert.strictEqual(you.jumpDist, E.JUMP_B, "跑动跳是大跳");

s = E.createSession("west-hold");
you = E.findOp(s, "you");
you.view = 0;
E.record(s, "you", "action");
var i;
for (i = 0; i < 30; i++) E.stepFrame(s, { fwd: 1 });
E.stop(s);
assert.ok(E.recordedCount(s.tracks.you.action) >= 29, "第一轨写下了动作帧");
assert.strictEqual(E.recordedCount(s.tracks.you.attn), 0, "录动作不写注意力");
assert.ok(E.recordedCount(s.tracks.enemy.action) >= 20, "录自己时敌方 AI 自动进轨");

var youStart = s.tracks.you.action[0].x;
E.seek(s, 0);
var action0 = JSON.stringify(s.tracks.you.action.slice(0, 15));
E.record(s, "you", "attn");
assert.strictEqual(E.camMode(s), "top");
for (i = 0; i < 10; i++) E.stepFrame(s, { attnX: westX, attnY: 8 + i * 0.1 });
E.stop(s);
assert.ok(E.recordedCount(s.tracks.you.attn) >= 9, "补录注意力");
assert.strictEqual(JSON.stringify(s.tracks.you.action.slice(0, 15)), action0, "补注意力不改动作轨");

E.seek(s, 0);
E.play(s);
assert.strictEqual(E.camMode(s), "top", "播放标记仍是俯视合成");
for (i = 0; i < 15; i++) E.stepFrame(s, {});
assert.ok(E.findOp(s, "you").x > youStart, "合成播放含第一轨");

var json = E.exportJSON(s);
var s2 = E.importJSON(json);
assert.ok(E.recordedCount(s2.tracks.you.action) >= 29);
assert.ok(E.recordedCount(s2.tracks.you.attn) >= 9);

assert.ok(E.sceneList().length >= 5, "多种场景");
var door = E.createSession("door-hold");
assert.strictEqual(door.sceneId, "door-hold");
assert.ok(!E.blockedAt(door.map, door.ops[0].x, door.ops[0].y, 0.12), "正门绿可站");
assert.ok(!E.blockedAt(door.map, door.ops[1].x, door.ops[1].y, 0.12), "正门红可站");
E.sceneList().forEach(function (scene) {
  var start = E.createSession(scene.id);
  start.ops.forEach(function (op) {
    assert.ok(!E.blockedAt(start.map, op.x, op.y, 0.12), scene.id + " " + op.id + " 出生点有身体余量");
    var eye = E.eyeOf(op);
    var eyeZ = E.eyeHeight(op);
    var inside = start.map.covers.some(function (c) {
      if (c.w == null || c.h == null || c.type === "window" || c.type === "fence") return false;
      var bottom = c.zMin || 0;
      return eye.x > c.x && eye.x < c.x + c.w && eye.y > c.y && eye.y < c.y + c.h &&
        eyeZ > bottom && eyeZ < bottom + E.coverH(c);
    });
    assert.ok(!inside, scene.id + " " + op.id + " 第一人称眼睛不能在渲染障碍内部");
    var viewLen = E.coverRay3(start.map, eye.x, eye.y, eyeZ, Math.cos(op.view), Math.sin(op.view), 0, 2);
    assert.ok(viewLen > 0.35, scene.id + " " + op.id + " 初始视角不能紧贴障碍");
    if (!op.ai) {
      var openRays = 0;
      for (var ray = -4; ray <= 4; ray++) {
        var angle = op.view + ray * 0.065;
        if (E.coverRay3(start.map, eye.x, eye.y, eyeZ, Math.cos(angle), Math.sin(angle), 0, 2) >= 1.2) openRays++;
      }
      assert.ok(openRays >= 5, scene.id + " " + op.id + " 玩家开局应能看到至少 1.2m 空间");
      var attention = Math.atan2(op.attnY - op.y, op.attnX - op.x);
      assert.ok(Math.abs(angWrap(attention - op.view)) <= Math.PI / 4, scene.id + " " + op.id + " 初始朝向不能背对预瞄目标");
    }
  });
});

var push = E.createSession("push");
assert.strictEqual(push.ops.length, 3, "进攻清房 1v2");
assert.ok(push.ops.filter(function (o) { return o.ai && o.ai.kind === "attack"; }).length >= 1);

assert.strictEqual(E.camMode(E.createSession("west-hold")), "fp", "操作默认第一人称");

var added = E.addOp(s);
assert.ok(!added.ai, "加的是队友");
assert.ok(s.tracks[added.id].action);
assert.ok(E.removeOp(s, added.id));

s = E.createSession("west-hold");
you = E.findOp(s, "you");
you.peek = 0;
E.applyInput(s, you, { peekL: true }, 0.2);
assert.ok(you.peek > 0.2, "Q 左探");
E.applyInput(s, you, { crouchToggle: true }, 0.016);
assert.strictEqual(you.pose, "crouch", "C 蹲");
E.applyInput(s, you, { crouchToggle: true }, 0.016);
assert.strictEqual(you.pose, "stand", "C 再按站起");
E.applyInput(s, you, { proneToggle: true }, 0.016);
assert.strictEqual(you.pose, "prone", "Z 趴");
E.applyInput(s, you, { fire: true, ads: true }, 0.05);
assert.ok(you.firing, "开火");
assert.ok(you.ads, "开镜");

s = E.createSession("west-hold");
you = E.findOp(s, "you");
you.view = Math.PI / 2;
you.x = Lm.westLane.x;
you.y = Lm.westLane.y;
you.pose = "stand";
E.liveTick(s, { fire: true, ads: true }, 0.016);
assert.ok(you.fireKick > 0, "后坐");
assert.ok(s.bullets.length >= 1, "开火出弹");

you.pose = "crouch";
you.jumpDur = 0;
you.hop = 0;
E.applyInput(s, you, { jump: true }, 0.016);
assert.strictEqual(you.pose, "stand", "蹲着跳是站起");
assert.strictEqual(you.jumpDur, 0, "蹲着不能直接跳");
you.pose = "prone";
E.applyInput(s, you, { jump: true }, 0.016);
assert.strictEqual(you.pose, "stand", "趴着跳是站起");
assert.strictEqual(you.jumpDur, 0, "趴着不能直接跳");

s = E.createSession("west-hold");
E.record(s, "you", "action");
for (i = 0; i < 8; i++) E.stepFrame(s, { fire: true, ads: true });
E.stop(s);
assert.ok(s.tracks.you.action[0].firing, "开火写入动作轨");
assert.ok(s.tracks.you.action[0].ads, "开镜写入动作轨");

s = E.createSession("west-hold");
you = E.findOp(s, "you");
var en = E.findOp(s, "enemy");
you.x = Lm.westLane.x;
you.y = Lm.westLane.y;
en.x = Lm.westLane.x;
en.y = Lm.westLane.y + 1.9;
function shootPart(part, n) {
  E.resetCombat(s);
  you.x = Lm.westLane.x;
  you.y = Lm.westLane.y;
  en.x = Lm.westLane.x;
  en.y = Lm.westLane.y + 1.9;
  en.pose = "stand";
  var box = E.hitboxes(en).filter(function (b) { return b.part === part; })[0];
  var k;
  for (k = 0; k < n; k++) {
    s.bullets.push({ x: box.x, y: box.y - 0.04, z: box.z, vx: 0, vy: 40, vz: 0, owner: "you", life: 1 });
    E.tickCombat(s, 0.02);
  }
}
shootPart("head", 3);
assert.ok(en.hp <= 0, "三枪头死");
shootPart("body", 5);
assert.ok(en.hp <= 0, "五枪身子死");
shootPart("limb", 8);
assert.ok(en.hp <= 0, "八枪四肢死");
shootPart("head", 2);
assert.ok(en.hp > 0, "两枪头没死");

s = E.createSession("west-hold");
en = E.findOp(s, "enemy");
var holdX = en.x;
var holdView = en.view;
for (i = 0; i < 40; i++) E.liveTick(s, {}, 0.05);
assert.ok(Math.hypot(en.x - holdX, 0) < 0.2, "架点 AI 不乱跑");
assert.ok(Math.abs(angWrap(en.view - holdView)) < 0.5, "架点仍朝来路");
function angWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

s = E.createSession("push");
var atk = s.ops.filter(function (o) { return o.ai && o.ai.kind === "attack"; })[0];
you = E.findOp(s, "you");
you.x = door.ops[0].x;
you.y = door.ops[0].y;
var d0 = Math.hypot(atk.x - you.x, atk.y - you.y);
for (i = 0; i < 80; i++) E.liveTick(s, {}, 0.05);
var d1 = Math.hypot(atk.x - you.x, atk.y - you.y);
assert.ok(d1 < d0 - 0.4, "进攻 AI 会靠近");

console.log("studio tests ok");
