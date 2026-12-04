var assert = require("assert");
var S = require("../js/score.js");

assert.strictEqual(S.stepScore(true, "ge85", "ge60", ["none", "none", "none"]), 100);
assert.strictEqual(S.stepScore(true, "lt50", "lt20", ["many", "many", "many"]), 20);
assert.strictEqual(S.hsScore("ge60"), 100);
assert.strictEqual(S.hsScore("lt20"), 20);
assert.strictEqual(S.stepScore(false, null, null, ["none", "rare", "many"]), 60);
assert.strictEqual(S.overviewScore([80, 80], [20]), 68);
assert.strictEqual(S.overviewScore([80], []), 80);
assert.strictEqual(S.overviewScore([], [50]), 50);
assert.strictEqual(S.overviewScore([], []), null);

var means = S.sessionStepMeans(
  [
    { stepId: "a", score: 80 },
    { stepId: "a", score: 100 },
    { stepId: "b", score: 40 },
  ],
  ["a", "b"],
  function (id) {
    return id === "b" ? "advanced" : "base";
  }
);
assert.strictEqual(means.base[0], 90);
assert.strictEqual(means.adv[0], 40);

var step = {
  errors: ["上漂", "压过头", "按死"],
  evalHints: [
    { kind: "hs", band: "lt20", text: "盯头" },
    { kind: "freq", error: "上漂", band: "many", text: "开火同时往回抵" },
  ],
};
var ev = S.buildEval(step, { hit: "ge85", hs: "lt20", freq: ["many", "none", "none"] });
assert.deepStrictEqual(ev.lines, ["开火同时往回抵", "盯头"]);
var full = S.buildEval(
  {
    hasShots: true,
    errors: ["上漂", "压过头", "按死扫"],
    evalHints: [
      { kind: "hs", band: "lt20", text: "眼睛盯着头，先瞄好再开火。" },
      { kind: "freq", error: "上漂", band: "many", text: "开火的同时往回压。" },
    ],
  },
  { hit: "50-70", hs: "20-40", freq: ["rare", "none", "none"] }
);
assert.ok(full.lines.some(function (l) { return l.indexOf("命中和爆头都一般") >= 0; }));
assert.ok(full.lines.some(function (l) { return l.indexOf("上漂") >= 0; }));
assert.ok(full.lines.indexOf("这一轮按本关标准再来一遍。") < 0);
var good = S.buildEval(
  { hasShots: true, errors: ["上漂"], evalHints: [] },
  { hit: "ge85", hs: "ge60", freq: ["none"] }
);
assert.deepStrictEqual(good.lines, []);
var C = require("../content/curriculum.js");
var recoil = C.byId["recoil-ads"];
assert.deepStrictEqual(
  S.buildEval(recoil, { hit: "ge85", hs: "ge60", freq: ["none", "none", "none"] }).lines,
  []
);
assert.deepStrictEqual(
  S.buildEval(recoil, { hit: "70-85", hs: "40-60", freq: ["none", "none", "none"] }).lines,
  []
);
var bodyOnly = S.buildEval(recoil, { hit: "ge85", hs: "lt20", freq: ["none", "none", "none"] });
assert.strictEqual(bodyOnly.lines[0], recoil.evalFocus.body);
assert.ok(bodyOnly.lines.indexOf("这一轮按本关标准再来一遍。") < 0);
var missShot = S.buildEval(recoil, { hit: "lt50", hs: "ge60", freq: ["none", "none", "none"] });
assert.strictEqual(missShot.lines[0], recoil.evalFocus.miss);
var mix = S.buildEval(recoil, { hit: "ge85", hs: "ge60", freq: ["many", "rare", "none"] });
assert.ok(mix.lines.some(function (l) { return l.indexOf("往回压") >= 0; }));
assert.ok(mix.lines.some(function (l) { return l.indexOf("压过头") >= 0; }));
var noFire = C.byId["track-no-fire"];
assert.deepStrictEqual(S.buildEval(noFire, { freq: ["none", "none", "none"] }).lines, []);
assert.ok(
  S.buildEval(noFire, { freq: ["many", "none", "none"] }).lines.some(function (l) {
    return l.indexOf("眼睛盯着头") >= 0;
  })
);
C.STEPS.forEach(function (st) {
  if (!st.hasShots) return;
  var none = st.errors.map(function () {
    return "none";
  });
  var mid = S.buildEval(st, { hit: "50-70", hs: "20-40", freq: none });
  assert.strictEqual(mid.lines[0], st.evalFocus.mid, st.id + " mid");
  var body = S.buildEval(st, { hit: "ge85", hs: "lt20", freq: none });
  assert.strictEqual(body.lines[0], st.evalFocus.body, st.id + " body");
  var miss = S.buildEval(st, { hit: "lt50", hs: "ge60", freq: none });
  assert.strictEqual(miss.lines[0], st.evalFocus.miss, st.id + " miss");
  var both = S.buildEval(st, { hit: "lt50", hs: "lt20", freq: none });
  assert.strictEqual(both.lines[0], st.evalFocus.both, st.id + " both");
});
var peekMid = S.buildEval(C.byId["peek-crouch"], {
  hit: "50-70",
  hs: "20-40",
  freq: ["none", "none", "none"],
});
assert.ok(peekMid.lines[0].indexOf("蹲探") >= 0 || peekMid.lines[0].indexOf("收回") >= 0);
assert.ok(peekMid.lines[0].indexOf("边滑边开火") < 0);

var days = S.averageByDay([
  { day: "2026-12-04", score: 80 },
  { day: "2026-12-04", score: 100 },
  { day: "2026-12-05", score: 40 },
]);
assert.deepStrictEqual(days, [
  { day: "2026-12-04", score: 90 },
  { day: "2026-12-05", score: 40 },
]);
assert.strictEqual(S.formatDayLabel("2026-12-04"), "12月4日");
assert.strictEqual(S.formatDayLabel("2026-12-04").indexOf(":"), -1);
assert.strictEqual(S.formatOverviewLabel("2026-12-04", ["2026-11-30", "2026-12-04"]), "12月4日");
assert.strictEqual(S.formatOverviewLabel("2025-12-28", ["2025-12-28", "2026-12-04"]), "2025年12月28日");
assert.strictEqual(S.formatTrendLabel("2026-12-04", ["2026-12-04", "2026-11-30"]), "12/4");
assert.strictEqual(S.formatTrendLabel("2025-12-28", ["2025-12-28", "2026-12-04"]), "25/12/28");
assert.strictEqual(S.weekStartDay("2026-12-04"), "2026-11-30");
assert.strictEqual(S.weekStartDay("2025-12-28"), "2025-12-22");
var zoomPts = [
  { day: "2025-12-28", score: 41 },
  { day: "2026-11-30", score: 48 },
  { day: "2026-12-01", score: 52 },
  { day: "2026-12-04", score: 58 },
  { day: "2026-12-04", score: 63 },
];
var byDay = S.trendBuckets(zoomPts, "day");
assert.strictEqual(byDay.length, 4);
assert.strictEqual(byDay[3].score, 61);
assert.strictEqual(byDay[3].count, 2);
var byWeek = S.trendBuckets(zoomPts, "week");
assert.strictEqual(byWeek.length, 2);
assert.strictEqual(byWeek[0].day, "2025-12-22");
assert.strictEqual(byWeek[1].day, "2026-11-30");
assert.strictEqual(byWeek[1].count, 4);
assert.strictEqual(byWeek[1].score, 55);
var byMonth = S.trendBuckets(zoomPts, "month");
assert.strictEqual(byMonth.length, 3);
assert.strictEqual(byMonth[0].day, "2025-12");
assert.strictEqual(S.trendBuckets(zoomPts, "year").length, 2);
assert.strictEqual(S.trendBuckets(zoomPts, "session").length, 5);
assert.strictEqual(S.formatScaleLabel("2026-12", "month", ["2025-12", "2026-12"]), "26/12");
assert.strictEqual(S.formatScaleLabel("2026-12", "month", ["2026-11", "2026-12"]), "12月");
assert.strictEqual(S.formatScaleLabel("2026", "year", ["2025", "2026"]), "2026");
assert.strictEqual(S.formatScaleLabel("2026-11-30", "week", ["2025-12-22", "2026-11-30"]), "26/11/30周");
var eight = [
  { day: "2025-12-28", score: 41 },
  { day: "2026-11-30", score: 48 },
  { day: "2026-12-01", score: 52 },
  { day: "2026-12-02", score: 55 },
  { day: "2026-12-03", score: 57 },
  { day: "2026-12-04", score: 58 },
  { day: "2026-12-04", score: 58 },
  { day: "2026-12-04", score: 63 },
];
var withEval = [
  { day: "2025-12-28", score: 41, evalLines: ["先瞄后打。"] },
  { day: "2026-11-30", score: 48, evalLines: ["先瞄后打。"] },
  { day: "2026-12-01", score: 52, evalLines: ["开火同时压。"] },
];
var yearEval = S.trendBuckets(withEval, "year");
assert.ok(yearEval[0].evalLines.indexOf("先瞄后打。") >= 0);
assert.ok(yearEval[1].evalLines.indexOf("开火同时压。") >= 0);
var eightEval = eight.map(function (p, i) {
  return { day: p.day, score: p.score, evalLines: [i < 2 ? "过往建议。" : "最近建议。"] };
});
var capped = S.capTrend(S.trendBuckets(eightEval, "session"), 7);
assert.strictEqual(capped.length, 7);
assert.strictEqual(capped[0].past, true);
assert.strictEqual(capped[0].score, 45);
assert.strictEqual(capped[0].count, 2);
assert.ok(capped[0].evalLines.indexOf("过往建议。") >= 0);
assert.strictEqual(capped[6].score, 63);
assert.strictEqual(S.capTrend(S.trendBuckets(zoomPts, "session"), 7).length, 5);

console.log("score tests ok");
