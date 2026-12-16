var assert = require("assert");
var C = require("../content/curriculum.js");
var S = require("../js/score.js");

function freqCombos(n) {
  var out = [[]];
  for (var i = 0; i < n; i++) {
    var next = [];
    for (var a = 0; a < out.length; a++) {
      for (var b = 0; b < S.FREQ_ORDER.length; b++) {
        next.push(out[a].concat([S.FREQ_ORDER[b]]));
      }
    }
    out = next;
  }
  return out;
}

function isPass(st, hit, hs, freq) {
  if (st.hasShots) {
    if (S.RATE_ORDER.indexOf(hit) < 2 || S.HS_ORDER.indexOf(hs) < 2) return false;
  }
  for (var i = 0; i < freq.length; i++) if (freq[i] !== "none") return false;
  return true;
}

function coversMany(st, ev, err) {
  var text = ev.lines.join("\n");
  if (text.indexOf(err) >= 0) return true;
  for (var i = 0; i < (st.evalHints || []).length; i++) {
    var h = st.evalHints[i];
    if (h.kind === "freq" && h.error === err && h.band === "many" && h.text && text.indexOf(h.text) >= 0) {
      return true;
    }
  }
  return false;
}

var comboTotal = 0;
var passTotal = 0;

C.STEPS.forEach(function (st) {
  if (st.kind === "intro") return;
  var freqs = freqCombos(st.errors.length);
  var hits = st.hasShots ? S.RATE_ORDER : [null];
  var hss = st.hasShots ? S.HS_ORDER : [null];
  hits.forEach(function (hit) {
    hss.forEach(function (hs) {
      freqs.forEach(function (freq) {
        comboTotal++;
        var bands = { freq: freq };
        if (st.hasShots) {
          bands.hit = hit;
          bands.hs = hs;
        }
        var ev = S.buildEval(st, bands);
        var pass = isPass(st, hit, hs, freq);
        var key = st.id + " " + (hit || "-") + "/" + (hs || "-") + " " + freq.join(",");
        if (pass) {
          passTotal++;
          assert.deepStrictEqual(ev.lines, [], "达标应无提示 " + key);
        } else {
          assert.ok(ev.lines.length >= 1, "未达标应有评价 " + key);
          ev.lines.forEach(function (line) {
            assert.ok(line.indexOf("再来一遍") < 0, key);
            assert.ok(line.indexOf("边滑边开火") < 0, key);
          });
        }
        for (var e = 0; e < st.errors.length; e++) {
          if (freq[e] === "many") {
            assert.ok(coversMany(st, ev, st.errors[e]), "多必须进评价 " + key + " " + st.errors[e]);
          }
        }
      });
    });
  });
});

assert.ok(comboTotal >= 2000, "穷举组合数 " + comboTotal);
assert.ok(passTotal >= 20, "达标组合数 " + passTotal);
console.log("eval enum tests ok", comboTotal, "combos");
