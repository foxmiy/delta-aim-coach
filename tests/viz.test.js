var assert = require("assert");
var Viz = require("../js/viz.js");
var C = require("../content/curriculum.js");

assert.ok(Viz.board({ clip: "peek-mix", lines: true }).indexOf("<svg") >= 0);
assert.ok(Viz.board({ clip: "peek-mix" }).indexOf("viz-stage") >= 0);
assert.ok(Viz.board({ clip: "peek-mix" }).indexOf("点图重播") >= 0);
assert.ok(Viz.board({ clip: "combo-loop" }, 0.55).indexOf("查阅关键帧") >= 0);
assert.strictEqual(Viz.board(null), "");

function dist(ax, ay, bx, by) {
  var dx = bx - ax;
  var dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

function typesOf(clip, t) {
  return Viz.scene(clip, t).covers.map(function (c) {
    return c.type;
  });
}
var kinds = typesOf("peek-mix", 0.5);
["wall", "door", "door-low", "crate", "crate-low", "fence"].forEach(function (k) {
  assert.ok(kinds.indexOf(k) >= 0, "有" + k);
});

var sc = Viz.scene("peek-mix", 0.5);
assert.ok(sc.you && sc.enemy, "双方");
assert.ok(typeof sc.youAim === "number" && typeof sc.enAim === "number", "双方朝向");
assert.ok(Viz.still("peek-mix", 0.5).split("<polygon").length >= 3, "双方可视区");
assert.ok(sc.scale > 20, "近点比例尺");
var far = Viz.scene("live-nest", 0.5);
assert.ok(far.scale < sc.scale - 4, "远点地图更大所以比例更小");

function jumpSpan(clip) {
  var a = null;
  var b = null;
  var i;
  for (i = 0; i <= 100; i++) {
    var s = Viz.scene(clip, i / 100);
    if (s.you.pose !== "jump") continue;
    if (!a) a = s;
    b = s;
  }
  assert.ok(a && b, clip + " 有跳跃");
  return dist(a.you.xm, a.you.ym, b.you.xm, b.you.ym);
}
assert.ok(Math.abs(jumpSpan("move-kit") - 1) < 0.12, "大跳约 1 米");
assert.ok(Math.abs(jumpSpan("peek-mix") - 0.6) < 0.12, "小跳约 0.6 米");
var jumpStill = Viz.still("move-kit", 0.28);
assert.ok(jumpStill.indexOf("opacity=") >= 0, "跳跃阴影");
assert.ok(jumpStill.indexOf(">跳<") >= 0, "跳跃头顶字");

var pre = Viz.scene("move-kit", 0.2);
var land = Viz.scene("move-kit", 0.36);
var want = Math.atan2(land.you.ym - pre.you.ym, land.you.xm - pre.you.xm);
var dang = Math.atan2(Math.sin(pre.youAim - want), Math.cos(pre.youAim - want));
assert.ok(Math.abs(dang) < 0.45, "跳之前先转向目标方向");
assert.ok(pre.you.tag.indexOf("跑") >= 0, "起跳前疾跑头顶字");

C.STEPS.forEach(function (st) {
  if (!st.viz) return;
  var html = Viz.still(st.viz.clip, 0.4);
  assert.ok(html.indexOf("<svg") >= 0, st.id + " still");
  assert.ok(html.indexOf("circle") >= 0, st.id + " 干员圆");
  assert.ok(html.indexOf("polygon") >= 0, st.id + " 可视区");
  assert.ok(html.indexOf("stroke-dasharray") >= 0, st.id + " 注意力虚线");
  assert.ok(html.indexOf("#c2410c") >= 0, st.id + " 准星");
});
var stand = Viz.still("peek-mix", 0.72);
assert.ok(stand.indexOf("闪身枪") >= 0, "站立闪身枪");
assert.ok(stand.indexOf("<circle") >= 0, "站立是圆");
var crouch = Viz.still("stand-crouch", 0.78);
assert.ok(crouch.indexOf("蹲下闪身枪") >= 0, "蹲下标题");
assert.ok((crouch.match(/<ellipse/g) || []).length >= 2, "蹲=地面+身体椭圆");
assert.ok((crouch.match(/<circle/g) || []).length >= 2, "蹲=头圆");
assert.ok(crouch.indexOf(">蹲<") >= 0, "蹲头顶字");
var blocked = Viz.still("stand-crouch", 0.78);
assert.ok(blocked.indexOf("挡住了") >= 0, "蹲下未出角则挡住");
var blk = Viz.scene("stand-crouch", 0.78);
assert.ok(blk.youMid < blk.youLen - 2, "蹲下准星碰到箱子");
var crouchPeek = Viz.scene("stand-crouch", 0.99);
assert.ok(crouchPeek.youMid > 40, "蹲探头准星绕开箱子");
assert.ok(crouchPeek.eye.y > 130, "蹲探头走箱子下沿");
assert.ok(crouchPeek.you.tag.indexOf("歪") >= 0, "歪头头顶字");
var peek = Viz.scene("peek-mix", 0.72);
assert.strictEqual(peek.you.pose, "stand");
var hidden = Viz.scene("peek-mix", 0.15);
assert.ok(hidden.youMid < hidden.youLen - 2, "不探头时准星碰到遮挡");
assert.ok(Math.abs(hidden.eye.x - hidden.you.x) < 4, "不探头眼睛在身上");
assert.ok(hidden.look && hidden.look.y < 50, "探头注意力在门");
var boxed = Viz.scene("peek-mix", 0.72);
assert.ok(boxed.youMid < 40, "不探头看人时准星停在箱子");
var out = Viz.scene("peek-mix", 0.82);
assert.ok(out.you.peek > 0.5, "闪身是探头");
assert.ok(out.youMid > boxed.youMid + 40, "探头后准星绕开箱子");
var lean = dist(out.eye.x, out.eye.y, out.you.x, out.you.y);
assert.ok(lean > 6 && lean < 16, "歪头是小幅延伸");
var ax = Math.cos(out.youAim);
var ay = Math.sin(out.youAim);
var lx = out.eye.x - out.you.x;
var ly = out.eye.y - out.you.y;
assert.ok(Math.abs(ax * lx + ay * ly) < 5, "歪头与可视区垂直");
assert.ok(Viz.still("peek-mix", 0.82).indexOf("stroke-dasharray") >= 0, "虚线圆圈歪头");
assert.ok(Viz.still("peek-mix", 0.82).indexOf(">歪<") >= 0, "歪头顶字");
assert.ok(dist(out.enemy.x, out.enemy.y, 307, 102) < 80, "对面在掩体后");
assert.ok(Math.abs(lean / out.scale - 0.28) < 0.05, "歪头延伸约 0.28 米");
assert.ok(out.scale * 0.3 > 6 && out.scale * 0.3 < 14, "近点头圆约 0.3 米");
var prone = Viz.still("move-kit", 0.5);
assert.ok(prone.indexOf("游龙步过点") >= 0, "趴下标题");
assert.ok((prone.match(/<ellipse/g) || []).length >= 4, "趴=地面+俩腿+身体");
assert.ok(prone.indexOf(">趴<") >= 0, "趴头顶字");
assert.strictEqual(Viz.scene("move-kit", 0.5).you.pose, "prone");
assert.ok(C.byId["peek-drill"].viz.lines);
console.log("viz tests ok");
