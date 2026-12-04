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

assert.strictEqual(C.BEGINNER_ROUTE.length, 13);
C.BEGINNER_ROUTE.forEach(function (id) {
  assert.ok(C.byId[id], id);
  assert.ok(C.byId[id].kind === "intro" || C.byId[id].kind === "base", id);
});
assert.strictEqual(C.BEGINNER_ROUTE[0], "prep-global");
assert.strictEqual(C.byId["prep-global"].name, "靶场准备");
assert.ok(C.byId["prep-global"].purpose.indexOf("靶场") >= 0);
assert.ok(C.PRINCIPLES.join("").indexOf("先打准") >= 0);
assert.ok(C.PRINCIPLES.join("").indexOf("宁慢勿快") < 0);
assert.strictEqual(C.BEGINNER_ROUTE[1], "recoil-ads");
assert.strictEqual(C.BEGINNER_ROUTE[2], "flick-toggle");
assert.ok(C.BEGINNER_ROUTE.indexOf("flick-hold") < 0);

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

assert.ok(C.byId["flick-hold"].kind === "advanced");
assert.ok(!C.byId["flick-pre-ads"]);
assert.ok(C.PREP_GLOBAL.join("").indexOf("固定或移动") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("实战再开") >= 0);
assert.ok(C.byId["preaim-cover"].prep.indexOf("115") < 0);
assert.ok(C.MODULES.filter(function (m) { return m.id === "preaim"; })[0].assist.indexOf("建议关") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("六套靶") < 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("护甲选六套") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("第 1～5") < 0);
assert.ok(C.byId["preaim-cover"].purpose.indexOf("对面打不到") >= 0);
assert.ok(C.byId["preaim-cover"].procedure.indexOf("切去打另一个人") >= 0);
assert.ok(C.byId["preaim-cover"].standard.indexOf("血条边缘") < 0);
assert.ok(C.byId["peek-crouch"].standard.indexOf("三点一线") < 0);
assert.ok(C.byId["peek-stand"].standard.indexOf("三点一线") < 0);
assert.ok(C.byId["track-30-nofire"].purpose.indexOf("一半") < 0);
assert.ok(C.byId["attack-peek"].name === "综合过点");
assert.ok(C.byId["attack-peek"].purpose.indexOf("身法") >= 0);
assert.ok(C.byId["attack-peek"].procedure.indexOf("极限身位") >= 0);
assert.ok(C.byId["attack-peek"].procedure.indexOf("袋鼠跳") >= 0);
assert.ok(C.byId["attack-combo"].name === "综合连点");
assert.ok(C.byId["attack-jump"].name === "综合小跳");
assert.ok(C.byId["attack-jump"].errors.indexOf("当成滑走") >= 0);
assert.ok(C.byId["attack-wide"].name === "综合大跳");
assert.ok(C.byId["attack-wide"].purpose.indexOf("脱离") >= 0);
assert.ok(C.byId["attack-wide"].procedure.indexOf("出掩体") >= 0);
assert.ok(C.byId["attack-wide"].errors.indexOf("走出再跳") >= 0);
assert.ok(C.byId["attack-roo"].name === "袋鼠跳");
assert.ok(C.byId["attack-roo"].purpose.indexOf("脱离") >= 0);
assert.ok(C.byId["attack-roo"].purpose.indexOf("进阶") >= 0);
assert.ok(C.byId["attack-roo"].purpose.indexOf("空地") < 0);
assert.ok(C.byId["attack-roo"].prep.indexOf("综合大跳") >= 0);
assert.ok(C.byId["attack-dragon"].name === "游龙步");
assert.ok(C.byId["attack-dragon"].purpose.indexOf("规避") >= 0);
assert.ok(C.byId["attack-dragon"].purpose.indexOf("取消趴下") < 0);
assert.ok(C.byId["attack-dragon"].procedure.indexOf("瞬间接小碎步") >= 0);
assert.ok(C.byId["attack-dragon"].errors.indexOf("没接小碎步") >= 0);
assert.ok(C.byId["attack-dragon"].errors.indexOf("没跑就蹲趴") < 0);
assert.ok(C.byId["attack-quiet"].name === "小碎步");
assert.strictEqual(C.byId["attack-quiet"].hasShots, false);
assert.ok(C.byId["attack-quiet"].prep.indexOf("靶场没有对面脚步") >= 0);
assert.ok(C.byId["attack-quiet"].phoneOps.indexOf("只点轮盘") >= 0);
assert.ok(C.byId["attack-quiet"].phoneOps.indexOf("探头") >= 0);
assert.ok(C.byId["attack-quiet"].errors.indexOf("按住轮盘") >= 0);
assert.ok(C.byId["attack-quiet"].errors.indexOf("冲刺出声") < 0);
assert.ok(C.byId["attack-dragon"].procedure.indexOf("点轮盘") >= 0);
assert.ok(C.byId["attack-dragon"].prep.indexOf("没有真子弹") >= 0);
assert.ok(C.byId["flick-hold"].errors.indexOf("滑着就开火") >= 0);
assert.ok(C.byId["flick-hold"].errors.indexOf("滑幅过大") < 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("烽火地带") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("红狼") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("探头打开") >= 0);
assert.ok(C.PREP_GLOBAL.join("").indexOf("开火垂直") >= 0);
assert.ok(C.byId["recoil-ads"].notes.indexOf("左右修") >= 0);
assert.ok(C.byId["track-no-fire"].prep.indexOf("慢档") >= 0);
assert.ok(C.byId["preaim-cover"].notes.indexOf("撞墙") >= 0);
assert.ok(C.byId["attack-dragon"].phoneOps.indexOf("单独") >= 0);
assert.ok(C.byId["preaim-switch"].name === "多目标闪身");
assert.ok(C.byId["preaim-switch"].moduleId === "peek");
assert.ok(C.byId["preaim-slide"].kind === "base");
assert.ok(C.byId["preaim-slide"].moduleId === "preaim");
assert.ok(C.BEGINNER_ROUTE.indexOf("preaim-slide") >= 0);
assert.ok(C.byId["preaim-shoulder"].kind === "advanced");
assert.ok(C.byId["peek-swap"].moduleId === "preaim");
assert.deepStrictEqual(
  C.MODULES.map(function (m) {
    return m.name;
  }),
  ["压枪", "定位", "跟枪", "走射", "闪身", "身位", "综合"]
);
C.STEPS.forEach(function (st) {
  var blob = JSON.stringify(st);
  assert.ok(blob.indexOf("扔爆") < 0, st.id + " 不应写成扔爆闪");
  assert.ok(blob.indexOf("扔完") < 0, st.id + " 不应写成扔完");
  assert.ok(blob.indexOf("闪光弹") < 0, st.id + " 不应写成闪光弹");
  assert.ok(blob.indexOf("闪光灯") < 0, st.id + " 描述用爆闪，不用闪光灯");
  assert.ok(blob.indexOf("滑回") < 0, st.id + " 烽火地带不要写成滑回");
});
assert.ok(C.byId["peek-flash"].purpose.indexOf("轮廓") >= 0);
assert.ok(C.byId["peek-flash"].purpose.indexOf("达不到致盲") >= 0);
assert.ok(C.byId["peek-flash-on"].purpose.indexOf("致盲") >= 0);
assert.ok(C.byId["peek-flash-on"].procedure.indexOf("贴到头") >= 0);
assert.ok(C.byId["peek-flash"].phoneOps.indexOf("爆闪") >= 0);
assert.ok(C.byId["preaim-chain"].notes.indexOf("先开只模糊轮廓") >= 0);
console.log("curriculum tests ok");
