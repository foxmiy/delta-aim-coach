var assert = require("assert");
var C = require("../content/curriculum.js");

var required = [
  "id",
  "moduleId",
  "kind",
  "hasShots",
  "name",
  "purpose",
  "prep",
  "procedure",
  "phoneOps",
  "standard",
  "notes",
  "errors",
  "threshold",
  "evalHints",
  "warmup",
];

assert.strictEqual(C.BEGINNER_ROUTE.length, 6);
assert.deepStrictEqual(C.BEGINNER_ROUTE, [
  "prep-global",
  "recoil-ads",
  "track-fire",
  "peek-drill",
  "combo-loop",
  "live-nest",
]);
C.BEGINNER_ROUTE.forEach(function (id) {
  assert.ok(C.byId[id], id);
  assert.ok(C.byId[id].kind === "intro" || C.byId[id].kind === "base", id);
});
assert.strictEqual(C.byId["prep-global"].name, "靶场准备");
assert.ok(C.PRINCIPLES.join("").indexOf("先打准") >= 0);
assert.ok(C.PRINCIPLES.join("").indexOf("宁慢勿快") < 0);

assert.deepStrictEqual(
  C.MODULES.map(function (m) {
    return m.name;
  }),
  ["压枪定位", "跟枪走射", "闪身身位", "综合", "实战"]
);

C.STEPS.forEach(function (st) {
  required.forEach(function (k) {
    assert.ok(st[k] !== undefined && st[k] !== null, st.id + " missing " + k);
  });
  if (st.kind === "intro") {
    assert.strictEqual(st.hasShots, false);
    assert.strictEqual(st.errors.length, 0);
    return;
  }
  assert.ok(st.errors.length >= 1 && st.errors.length <= 3, st.id + " errors");
  assert.ok(st.warmup.standard, st.id + " warmup.standard");
  assert.ok(st.purpose.length >= 12 && st.purpose.indexOf("。") >= 0, st.id + " purpose");
  if (st.hasShots) {
    assert.ok(st.evalFocus, st.id + " evalFocus");
    ["both", "body", "miss", "mid"].forEach(function (k) {
      assert.ok(st.evalFocus[k] && st.evalFocus[k].length >= 12, st.id + " evalFocus." + k);
    });
  }
  st.evalHints.forEach(function (h) {
    if (h.kind === "freq") assert.ok(st.errors.indexOf(h.error) >= 0, st.id + " hint " + h.error);
    assert.ok(h.text && h.text.length >= 8, st.id + " hint too short " + h.text);
  });
});

C.MODULES.forEach(function (m) {
  var block = C.warmupBlock(m.id);
  assert.ok(block.standard.length, m.id + " warmup standard");
});

assert.ok(!C.byId["flick-pre-ads"]);
assert.ok(!C.byId["peek-flash"]);
assert.ok(!C.byId["peek-flash-on"]);
assert.ok(!C.byId["attack-peek"]);
assert.ok(C.PREP_GLOBAL.join("").indexOf("固定或移动") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("红薯窝") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("护甲选六套") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("烽火地带") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("红狼") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("探头打开") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("开火垂直") >= 0);

var peek = C.byId["peek-drill"];
assert.ok(peek.notes.indexOf("橙线") >= 0);
assert.ok(peek.notes.indexOf("红线") >= 0);
assert.ok(peek.notes.indexOf("蓝线") >= 0);
assert.ok(peek.procedure.indexOf("连续探头") >= 0);
assert.ok(peek.procedure.indexOf("小跳") >= 0);
assert.ok(peek.procedure.indexOf("闪身枪") >= 0);
assert.ok(peek.viz && peek.viz.clip === "peek-mix");
assert.ok(peek.viz.lines);

var combo = C.byId["combo-loop"];
assert.ok(combo.procedure.indexOf("小碎步") >= 0);
assert.ok(combo.procedure.indexOf("探") >= 0);
assert.ok(combo.procedure.indexOf("闪身枪") >= 0);
assert.ok(combo.procedure.indexOf("大跳") >= 0);
assert.ok(combo.procedure.indexOf("爆闪") >= 0);
assert.ok(combo.prep.indexOf("关掉辅助瞄准") >= 0);

var live = C.byId["live-nest"];
assert.strictEqual(live.hasShots, false);
assert.ok(live.prep.indexOf("打开辅助瞄准") >= 0);
assert.ok(live.procedure.indexOf("急促") >= 0);

var move = C.byId["peek-move"];
assert.strictEqual(move.hasShots, false);
assert.ok(move.purpose.indexOf("规避") >= 0 || move.procedure.indexOf("游龙") >= 0);
assert.ok(move.procedure.indexOf("瞬间接小碎步") >= 0);
assert.ok(move.purpose.indexOf("取消趴下") < 0);
assert.ok(move.phoneOps.indexOf("只点轮盘") >= 0);

C.STEPS.forEach(function (st) {
  var blob = JSON.stringify(st);
  assert.ok(blob.indexOf("扔爆") < 0, st.id + " 不应写成扔爆闪");
  assert.ok(blob.indexOf("闪光弹") < 0, st.id + " 不应写成闪光弹");
  assert.ok(blob.indexOf("闪光灯") < 0, st.id + " 描述用爆闪，不用闪光灯");
  assert.ok(blob.indexOf("滑回") < 0, st.id + " 烽火地带不要写成滑回");
  assert.ok(blob.indexOf("滑走") < 0 || st.prep.indexOf("不要滑走") >= 0 || st.phoneOps.indexOf("不要滑走") >= 0, st.id);
});

assert.ok(C.ARSENAL.length >= 10);
assert.ok(C.LOOP.length >= 5);
assert.ok(C.STEP_ALIAS["flick-toggle"] === "recoil-ads");
assert.ok(C.STEP_ALIAS["attack-quiet"] === "peek-move");
console.log("curriculum tests ok");
