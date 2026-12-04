(function (root) {
  var RATE = { lt50: 20, "50-70": 50, "70-85": 75, ge85: 100 };
  var HS = { lt20: 20, "20-40": 50, "40-60": 75, ge60: 100 };
  var FREQ = { none: 100, rare: 60, many: 20 };
  var RATE_LABEL = { lt50: "50%以下", "50-70": "50–70", "70-85": "70–85", ge85: "85%以上" };
  var HS_LABEL = { lt20: "20%以下", "20-40": "20–40", "40-60": "40–60", ge60: "60%以上" };
  var FREQ_LABEL = { none: "无", rare: "很少", many: "多" };
  var RATE_ORDER = ["lt50", "50-70", "70-85", "ge85"];
  var HS_ORDER = ["lt20", "20-40", "40-60", "ge60"];
  var FREQ_ORDER = ["none", "rare", "many"];

  function mean(nums) {
    if (!nums.length) return null;
    var s = 0;
    for (var i = 0; i < nums.length; i++) s += nums[i];
    return s / nums.length;
  }

  function rateScore(band) {
    if (!Object.prototype.hasOwnProperty.call(RATE, band)) return null;
    return RATE[band];
  }

  function hsScore(band) {
    if (!Object.prototype.hasOwnProperty.call(HS, band)) return null;
    return HS[band];
  }

  function freqScore(band) {
    if (!Object.prototype.hasOwnProperty.call(FREQ, band)) return null;
    return FREQ[band];
  }

  function stepScore(hasShots, hit, hs, freqs) {
    if (!freqs || !freqs.length) return null;
    var fScores = [];
    for (var i = 0; i < freqs.length; i++) {
      var f = freqScore(freqs[i]);
      if (f == null) return null;
      fScores.push(f);
    }
    var fMean = mean(fScores);
    if (!hasShots) return Math.round(fMean);
    var h = rateScore(hit);
    var b = hsScore(hs);
    if (h == null || b == null) return null;
    return Math.round(0.3 * h + 0.3 * b + 0.4 * fMean);
  }

  function overviewScore(baseScores, advScores) {
    var base = mean(baseScores || []);
    var adv = mean(advScores || []);
    if (base == null && adv == null) return null;
    if (adv == null) return Math.round(base);
    if (base == null) return Math.round(adv);
    return Math.round(0.8 * base + 0.2 * adv);
  }

  function localDay(iso) {
    var d = iso instanceof Date ? iso : new Date(iso);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1);
    var day = String(d.getDate());
    if (m.length < 2) m = "0" + m;
    if (day.length < 2) day = "0" + day;
    return y + "-" + m + "-" + day;
  }

  function formatDayLabel(day) {
    var p = String(day || "").split("-");
    if (p.length !== 3) return String(day || "");
    return Number(p[1]) + "月" + Number(p[2]) + "日";
  }

  function formatOverviewLabel(day, days) {
    var label = formatDayLabel(day);
    var y = String(day || "").split("-")[0];
    var showYear = false;
    for (var i = 0; i < (days || []).length; i++) {
      if (String(days[i] || "").split("-")[0] !== y) {
        showYear = true;
        break;
      }
    }
    return showYear ? y + "年" + label : label;
  }

  function formatTrendLabel(day, days) {
    var p = String(day || "").split("-");
    if (p.length !== 3) return String(day || "");
    var showYear = false;
    for (var i = 0; i < (days || []).length; i++) {
      if (String(days[i] || "").split("-")[0] !== p[0]) {
        showYear = true;
        break;
      }
    }
    var md = Number(p[1]) + "/" + Number(p[2]);
    return showYear ? String(p[0]).slice(2) + "/" + md : md;
  }

  var TREND_SCALES = ["year", "month", "week", "day", "session"];
  var TREND_SCALE_LABEL = {
    year: "按年平均",
    month: "按月平均",
    week: "按周平均",
    day: "按日平均",
    session: "按局",
  };

  function weekStartDay(day) {
    var p = String(day || "").split("-");
    if (p.length !== 3) return String(day || "");
    var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var wd = dt.getDay();
    dt.setDate(dt.getDate() - (wd === 0 ? 6 : wd - 1));
    return localDay(dt);
  }

  function trendKey(day, scale) {
    var p = String(day || "").split("-");
    if (scale === "year") return p[0] || String(day || "");
    if (scale === "month") return p.length >= 2 ? p[0] + "-" + p[1] : String(day || "");
    if (scale === "week") return weekStartDay(day);
    return String(day || "");
  }

  function formatScaleLabel(key, scale, keys) {
    if (scale === "year") return String(key || "");
    if (scale === "month") {
      var mp = String(key || "").split("-");
      var showYear = false;
      for (var i = 0; i < (keys || []).length; i++) {
        if (String(keys[i] || "").split("-")[0] !== mp[0]) {
          showYear = true;
          break;
        }
      }
      if (mp.length < 2) return String(key || "");
      return showYear ? String(mp[0]).slice(2) + "/" + Number(mp[1]) : Number(mp[1]) + "月";
    }
    if (scale === "week") return formatTrendLabel(key, keys) + "周";
    return formatTrendLabel(key, keys);
  }

  function uniqueLines(parts) {
    var seen = {};
    var out = [];
    for (var i = 0; i < (parts || []).length; i++) {
      var t = String(parts[i] || "").trim();
      if (!t || seen[t]) continue;
      seen[t] = true;
      out.push(t);
      if (out.length >= 3) break;
    }
    return out;
  }

  function pointEvalLines(p) {
    if (p && p.evalLines && p.evalLines.length) return p.evalLines;
    if (p && p.evalShort) return [p.evalShort];
    return [];
  }

  function trendBuckets(points, scale) {
    var list = points || [];
    if (!list.length) return [];
    if (!scale || scale === "session") {
      return list.map(function (p) {
        return {
          day: p.day,
          score: p.score,
          count: 1,
          scale: "session",
          evalLines: uniqueLines(pointEvalLines(p)),
        };
      });
    }
    var groups = {};
    var order = [];
    for (var i = 0; i < list.length; i++) {
      var k = trendKey(list[i].day, scale);
      if (!groups[k]) {
        groups[k] = [];
        order.push(k);
      }
      groups[k].push(list[i]);
    }
    return order.map(function (k) {
      var items = groups[k];
      var scores = [];
      var lines = [];
      for (var j = 0; j < items.length; j++) {
        scores.push(items[j].score);
        lines = lines.concat(pointEvalLines(items[j]));
      }
      return {
        day: k,
        score: Math.round(mean(scores)),
        count: items.length,
        scale: scale,
        evalLines: uniqueLines(lines),
      };
    });
  }

  function capTrend(buckets, max) {
    var list = buckets || [];
    var cap = max || 7;
    if (list.length <= cap) return list.slice();
    var keep = cap - 1;
    var head = list.slice(0, list.length - keep);
    var tail = list.slice(list.length - keep);
    var scores = [];
    var count = 0;
    var lines = [];
    for (var i = 0; i < head.length; i++) {
      scores.push(head[i].score);
      count += head[i].count || 1;
      lines = lines.concat(head[i].evalLines || []);
    }
    return [
      {
        day: head[0].day,
        score: Math.round(mean(scores)),
        count: count,
        scale: head[0].scale,
        past: true,
        evalLines: uniqueLines(lines),
      },
    ].concat(tail);
  }

  function averageByDay(items) {
    var groups = {};
    var order = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!groups[it.day]) {
        groups[it.day] = [];
        order.push(it.day);
      }
      groups[it.day].push(it.score);
    }
    var out = [];
    for (var j = 0; j < order.length; j++) {
      out.push({ day: order[j], score: Math.round(mean(groups[order[j]])) });
    }
    return out;
  }

  function sessionStepMeans(submissions, routeIds, kindOf) {
    var byStep = {};
    for (var i = 0; i < submissions.length; i++) {
      var s = submissions[i];
      if (!byStep[s.stepId]) byStep[s.stepId] = [];
      byStep[s.stepId].push(s.score);
    }
    var base = [];
    var adv = [];
    var seen = routeIds || Object.keys(byStep);
    for (var j = 0; j < seen.length; j++) {
      var id = seen[j];
      if (!byStep[id]) continue;
      var m = mean(byStep[id]);
      if (kindOf(id) === "advanced") adv.push(m);
      else base.push(m);
    }
    return { base: base, adv: adv };
  }

  function hintText(hints, kind, band, error) {
    for (var i = 0; i < (hints || []).length; i++) {
      var h = hints[i];
      if (h.kind !== kind) continue;
      if (kind === "freq") {
        if (h.error === error && h.band === band) return h.text;
      } else if (h.band === band) return h.text;
    }
    return "";
  }

  function ratesOk(hasShots, bands) {
    if (!hasShots) return true;
    return RATE_ORDER.indexOf(bands.hit) >= 2 && HS_ORDER.indexOf(bands.hs) >= 2;
  }

  function errorsOk(step, bands) {
    var errors = step.errors || [];
    var freq = (bands && bands.freq) || [];
    for (var i = 0; i < errors.length; i++) {
      if (freq[i] && freq[i] !== "none") return false;
    }
    return true;
  }

  function hitWeak(band) {
    return band === "lt50" || band === "50-70";
  }

  function hsWeak(band) {
    return band === "lt20" || band === "20-40";
  }

  function rateComboLine(step, bands) {
    var hints = step.evalHints || [];
    var focus = step.evalFocus || {};
    var hit = bands.hit;
    var hs = bands.hs;
    if (!hit && !hs) return "";
    var hitW = hitWeak(hit);
    var hsW = hsWeak(hs);
    if (!hitW && !hsW) return "";
    var hitHint = hintText(hints, "hit", hit);
    var hsHint = hintText(hints, "hs", hs);
    if (hitW && hsW) {
      if (hit === "50-70" && hs === "20-40" && focus.mid) return focus.mid;
      if (focus.both) return focus.both;
      if (hitHint && hsHint && hitHint !== hsHint) return hitHint + hsHint;
      if (hsHint) {
        if (hit === "lt50" && hs === "lt20") return "命中和爆头都低。" + hsHint;
        if (hit === "lt50") return "打空多，爆头也偏低。" + hsHint;
        if (hs === "lt20") return "能打中一些但几乎没爆头。" + hsHint;
        return "命中和爆头都一般。" + hsHint;
      }
      if (hitHint) return hitHint;
      if (hit === "lt50" && hs === "lt20") return "命中和爆头都低，先把准星贴在头上，眼睛盯头再开火。";
      if (hit === "lt50") return "打空多、爆头也偏低，先贴稳再打，眼睛盯头。";
      if (hs === "lt20") return "能打中一些但几乎没爆头，眼睛盯着头，贴住再开火。";
      return "命中和爆头都一般，准星贴头再打，不要边滑边开火。";
    }
    if (hsW) return focus.body || hsHint || (hs === "lt20" ? "打中了但不是头，眼睛盯着头再开火。" : "命中可以，爆头还不够，把准星抵在头线上。");
    if (hitHint) return hitHint;
    if (focus.miss) return focus.miss;
    if (hit === "lt50") return "命中不够稳，先贴准再开火，宁少勿多。";
    return "爆头还行，命中不够稳，贴住再打，少做多余动作。";
  }

  function errorLine(step, error, band) {
    var hints = step.evalHints || [];
    var exact = hintText(hints, "freq", band, error);
    var manyText = hintText(hints, "freq", "many", error);
    if (band === "many") return exact || manyText || "「" + error + "」还很多，按这一关的标准改。";
    if (band === "rare") {
      if (exact) return exact;
      if (manyText) return "偶尔还有「" + error + "」。" + manyText;
      return "偶尔还有「" + error + "」，下一轮盯紧。";
    }
    return "";
  }

  function buildEval(step, bands) {
    bands = bands || {};
    var lines = [];
    function add(text) {
      if (!text || lines.indexOf(text) >= 0) return;
      if (lines.length >= 3) return;
      lines.push(text);
    }
    if (ratesOk(step.hasShots, bands) && errorsOk(step, bands)) {
      return { lines: [], short: "" };
    }
    var errors = step.errors || [];
    var many = [];
    var rare = [];
    for (var e = 0; e < errors.length; e++) {
      var fb = bands.freq && bands.freq[e];
      if (fb === "many") many.push(errors[e]);
      else if (fb === "rare") rare.push(errors[e]);
    }
    for (var m = 0; m < many.length; m++) add(errorLine(step, many[m], "many"));
    var hasRates = !!(step.hasShots || bands.hit || bands.hs);
    if (hasRates) add(rateComboLine(step, bands));
    for (var r = 0; r < rare.length; r++) add(errorLine(step, rare[r], "rare"));
    return { lines: lines, short: lines[0] || "" };
  }

  var api = {
    RATE: RATE,
    HS: HS,
    FREQ: FREQ,
    RATE_LABEL: RATE_LABEL,
    HS_LABEL: HS_LABEL,
    FREQ_LABEL: FREQ_LABEL,
    RATE_ORDER: RATE_ORDER,
    HS_ORDER: HS_ORDER,
    FREQ_ORDER: FREQ_ORDER,
    rateScore: rateScore,
    hsScore: hsScore,
    freqScore: freqScore,
    stepScore: stepScore,
    overviewScore: overviewScore,
    localDay: localDay,
    formatDayLabel: formatDayLabel,
    formatOverviewLabel: formatOverviewLabel,
    formatTrendLabel: formatTrendLabel,
    TREND_SCALES: TREND_SCALES,
    TREND_SCALE_LABEL: TREND_SCALE_LABEL,
    weekStartDay: weekStartDay,
    formatScaleLabel: formatScaleLabel,
    uniqueLines: uniqueLines,
    trendBuckets: trendBuckets,
    capTrend: capTrend,
    averageByDay: averageByDay,
    sessionStepMeans: sessionStepMeans,
    buildEval: buildEval,
  };

  root.CoachScore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
