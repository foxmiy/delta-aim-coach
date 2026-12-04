var assert = require("assert");
var mem = {};
global.localStorage = {
  getItem: function (k) {
    return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null;
  },
  setItem: function (k, v) {
    mem[k] = String(v);
  },
  removeItem: function (k) {
    delete mem[k];
  },
};
global.window = global;

var C = require("../content/curriculum.js");
var S = require("../js/score.js");
global.CURRICULUM = C;
global.CoachScore = S;
var Store = require("../js/store.js");

function fresh() {
  mem = {};
  return Store.load();
}

var state = fresh();
assert.strictEqual(state.beginner, null);
Store.startBeginner(state);
assert.strictEqual(state.beginner.route.length, C.BEGINNER_ROUTE.length);
assert.strictEqual(state.beginner.route[0], "prep-global");
assert.strictEqual(state.beginner.route[1], "recoil-ads");

var miss = Store.submit(state, "recoil-ads", { hit: "ge85", hs: "ge60", freq: ["none"] });
assert.strictEqual(miss.ok, false);

var ok = Store.submit(state, "recoil-ads", {
  hit: "ge85",
  hs: "lt20",
  freq: ["many", "none", "none"],
});
assert.strictEqual(ok.ok, true);
assert.strictEqual(ok.row.score, 65);
assert.ok(ok.row.evalLines.indexOf(C.byId["recoil-ads"].evalFocus.body) >= 0);

Store.submit(state, "recoil-ads", {
  hit: "ge85",
  hs: "ge60",
  freq: ["none", "none", "none"],
});
var curve = Store.stepCurve(state, "recoil-ads");
assert.strictEqual(curve.length, 1);
assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(curve[0].day));
var trend = Store.stepTrend(state, "recoil-ads");
assert.strictEqual(trend.length, 2);
assert.strictEqual(trend[1].score, 100);
assert.ok(trend[0].evalLines.indexOf(C.byId["recoil-ads"].evalFocus.body) >= 0);
var byDay = Store.stepHistoryByDay(state, "recoil-ads");
assert.strictEqual(byDay.length, 1);
assert.strictEqual(byDay[0].count, 2);

assert.strictEqual(state.beginner.route.length, 13);
Store.addAdvanced(state, "recoil-ads-open");
assert.strictEqual(state.beginner.route[2], "recoil-ads-open");
assert.strictEqual(state.beginner.route[3], "flick-toggle");
Store.markDone(state, "recoil-ads");
assert.ok(Store.isDone(state, "recoil-ads"));
Store.goToStep(state, "recoil-ads-open");
assert.strictEqual(state.beginner.route[state.beginner.index], "recoil-ads-open");

var sid = state.beginner.sessionId;
Store.restartBeginner(state);
assert.strictEqual(state.beginner, null);
assert.strictEqual(
  state.submissions.filter(function (x) { return x.sessionId === sid; }).length,
  0
);

mem[Store.KEY] = JSON.stringify({
  v: 1,
  beginner: { sessionId: "old", route: ["recoil-ads", "flick-toggle"], index: 1 },
  warmup: null,
  submissions: [],
  completed: [],
});
var migrated = Store.load();
assert.ok(migrated.beginner.route.indexOf("flick-hold") < 0);
assert.strictEqual(migrated.beginner.route[migrated.beginner.index], "flick-toggle");
assert.strictEqual(migrated.beginner.route[0], "prep-global");
assert.ok(migrated.beginner.route.indexOf("recoil-ads") > 0);

mem[Store.KEY] = JSON.stringify({
  v: 1,
  beginner: {
    sessionId: "old2",
    route: ["prep-global", "recoil-ads", "flick-toggle", "flick-pre-ads"],
    index: 3,
    done: ["flick-pre-ads"],
  },
  warmup: null,
  submissions: [],
  completed: [],
});
var dropped = Store.load();
assert.ok(dropped.beginner.route.indexOf("flick-pre-ads") < 0);
assert.strictEqual(dropped.beginner.route[dropped.beginner.index], "flick-toggle");

state = fresh();
Store.startBeginner(state);
Store.submit(state, "recoil-ads", {
  hit: "ge85",
  hs: "ge60",
  freq: ["none", "none", "none"],
});
Store.addAdvanced(state, "flick-hold");
assert.ok(state.beginner.route.indexOf("flick-hold") > state.beginner.route.indexOf("flick-toggle"));

var done = Store.completeBeginner(state);
assert.strictEqual(done.ok, true);
assert.ok(done.point);
assert.strictEqual(done.point.score, 100);
assert.strictEqual(state.beginner, null);
assert.strictEqual(Store.overviewCurve(state).length, 1);
assert.strictEqual(Store.overviewSessions(state).length, 1);
assert.strictEqual(Store.overviewSessions(state)[0].score, 100);
var layers = Store.moduleRadarLayers(state);
assert.strictEqual(layers.latest.length, C.MODULES.length);
assert.strictEqual(layers.latest.filter(function (a) { return a.id === "recoil"; })[0].score, 100);
assert.strictEqual(layers.past.filter(function (a) { return a.id === "recoil"; })[0].score, null);

Store.startBeginner(state);
Store.submit(state, "flick-toggle", {
  hit: "70-85",
  hs: "20-40",
  freq: ["none", "rare", "none"],
});
Store.completeBeginner(state);
layers = Store.moduleRadarLayers(state);
assert.strictEqual(layers.latest.filter(function (a) { return a.id === "recoil"; })[0].score, null);
assert.ok(layers.latest.filter(function (a) { return a.id === "flick"; })[0].score != null);
assert.strictEqual(layers.past.filter(function (a) { return a.id === "recoil"; })[0].score, 100);
assert.strictEqual(Store.overviewTrend(state).length, 2);

console.log("store tests ok");
