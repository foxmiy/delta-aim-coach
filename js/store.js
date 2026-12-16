(function (root) {
  var KEY = "delta-aim-coach-v1";
  var S = root.CoachScore;
  var C = root.CURRICULUM;

  function empty() {
    return { v: 1, beginner: null, warmup: null, submissions: [], completed: [] };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return empty();
      var data = JSON.parse(raw);
      if (!data || data.v !== 1 || !Array.isArray(data.submissions) || !Array.isArray(data.completed)) {
        return empty();
      }
      if (!data.beginner) data.beginner = null;
      if (!data.warmup) data.warmup = null;
      syncBeginnerRoute(data);
      return data;
    } catch (e) {
      return empty();
    }
  }

  function save(state) {
    localStorage.setItem(KEY, JSON.stringify(state));
  }

  function uid() {
    return "s-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function kindOf(stepId) {
    var st = C.byId[stepId];
    return st ? st.kind : "base";
  }

  function lastIndexOfModule(route, moduleId) {
    var last = -1;
    for (var i = 0; i < route.length; i++) {
      var st = C.byId[route[i]];
      if (st && st.moduleId === moduleId) last = i;
    }
    return last;
  }

  function syncBeginnerRoute(state) {
    if (!state || !state.beginner || !C.BEGINNER_ROUTE) return state;
    if (!Array.isArray(state.beginner.done)) state.beginner.done = [];
    var bases = C.BEGINNER_ROUTE.slice();
    var route = state.beginner.route || [];
    var cur = route[state.beginner.index];
    if (C.STEP_ALIAS && C.STEP_ALIAS[cur]) cur = C.STEP_ALIAS[cur];
    if (cur && !C.byId[cur]) cur = C.BEGINNER_ROUTE[0];
    var keepAdv = {};
    for (var i = 0; i < route.length; i++) {
      var st = C.byId[route[i]];
      if (!st || st.kind !== "advanced") continue;
      if (route[i] === cur || state.beginner.done.indexOf(route[i]) >= 0) keepAdv[route[i]] = true;
    }
    var next = [];
    for (var b = 0; b < bases.length; b++) {
      next.push(bases[b]);
      var mod = C.byId[bases[b]] && C.byId[bases[b]].moduleId;
      var adv = C.advancedOf(mod);
      for (var a = 0; a < adv.length; a++) {
        if (keepAdv[adv[a].id] && next.indexOf(adv[a].id) < 0) next.push(adv[a].id);
      }
    }
    state.beginner.route = next;
    var ni = cur ? next.indexOf(cur) : 0;
    state.beginner.index = ni >= 0 ? ni : 0;
    save(state);
    return state;
  }

  function startBeginner(state) {
    state.beginner = {
      sessionId: uid(),
      route: C.BEGINNER_ROUTE.slice(),
      index: 0,
      done: [],
    };
    save(state);
    return state;
  }

  function markDone(state, stepId) {
    if (!state.beginner || !stepId) return state;
    if (!state.beginner.done) state.beginner.done = [];
    if (state.beginner.done.indexOf(stepId) < 0) state.beginner.done.push(stepId);
    save(state);
    return state;
  }

  function isDone(state, stepId) {
    if (!state.beginner) return false;
    if (state.beginner.done && state.beginner.done.indexOf(stepId) >= 0) return true;
    var sid = state.beginner.sessionId;
    for (var i = 0; i < state.submissions.length; i++) {
      if (state.submissions[i].sessionId === sid && state.submissions[i].stepId === stepId) return true;
    }
    return false;
  }

  function goToStep(state, stepId) {
    var st = C.byId[stepId];
    if (!state.beginner || !st) return state;
    if (st.kind === "advanced") addAdvanced(state, stepId);
    var i = state.beginner.route.indexOf(stepId);
    if (i < 0) return state;
    state.beginner.index = i;
    save(state);
    return state;
  }

  function restartBeginner(state) {
    if (state.beginner) {
      var sid = state.beginner.sessionId;
      state.submissions = state.submissions.filter(function (x) {
        return x.sessionId !== sid;
      });
    }
    state.beginner = null;
    save(state);
    return state;
  }

  function startWarmup(state) {
    state.warmup = { index: 0 };
    save(state);
    return state;
  }

  function restartWarmup(state) {
    state.warmup = null;
    save(state);
    return state;
  }

  function addAdvanced(state, stepId) {
    var st = C.byId[stepId];
    if (!state.beginner || !st || st.kind !== "advanced") return state;
    var route = state.beginner.route;
    if (route.indexOf(stepId) >= 0) return state;
    var insertAt = lastIndexOfModule(route, st.moduleId);
    if (insertAt < 0) insertAt = route.length - 1;
    route.splice(insertAt + 1, 0, stepId);
    save(state);
    return state;
  }

  function setBeginnerIndex(state, index) {
    if (!state.beginner) return state;
    var max = state.beginner.route.length - 1;
    if (index < 0) index = 0;
    if (index > max) index = max;
    state.beginner.index = index;
    save(state);
    return state;
  }

  function setWarmupIndex(state, index) {
    if (!state.warmup) return state;
    var max = C.MODULES.length - 1;
    if (index < 0) index = 0;
    if (index > max) index = max;
    state.warmup.index = index;
    save(state);
    return state;
  }

  function submit(state, stepId, bands) {
    if (!state.beginner) return { ok: false, reason: "no-session" };
    var st = C.byId[stepId];
    if (!st) return { ok: false, reason: "no-step" };
    if (state.beginner.route.indexOf(stepId) < 0) return { ok: false, reason: "not-in-route" };
    if (st.hasShots && (!bands.hit || !bands.hs)) return { ok: false, reason: "missing-rate" };
    if (!bands.freq || bands.freq.length !== st.errors.length) return { ok: false, reason: "missing-freq" };
    for (var i = 0; i < bands.freq.length; i++) {
      if (S.freqScore(bands.freq[i]) == null) return { ok: false, reason: "missing-freq" };
    }
    var score = S.stepScore(st.hasShots, bands.hit, bands.hs, bands.freq);
    if (score == null) return { ok: false, reason: "score" };
    var ev = S.buildEval(st, bands);
    var row = {
      sessionId: state.beginner.sessionId,
      stepId: stepId,
      kind: st.kind,
      at: new Date().toISOString(),
      bands: {
        hit: bands.hit || null,
        hs: bands.hs || null,
        freq: bands.freq.slice(),
      },
      score: score,
      evalShort: ev.short,
      evalLines: ev.lines.slice(),
    };
    state.submissions.push(row);
    save(state);
    return { ok: true, row: row };
  }

  function nextBeginner(state) {
    if (!state.beginner) return { done: false };
    if (state.beginner.index >= state.beginner.route.length - 1) return { done: true };
    state.beginner.index += 1;
    save(state);
    return { done: false, index: state.beginner.index };
  }

  function completeBeginner(state) {
    if (!state.beginner) return { ok: false };
    var sid = state.beginner.sessionId;
    var route = state.beginner.route.slice();
    var rows = state.submissions.filter(function (x) {
      return x.sessionId === sid;
    });
    var point = null;
    if (rows.length) {
      var means = S.sessionStepMeans(rows, route, kindOf);
      var score = S.overviewScore(means.base, means.adv);
      if (score != null) {
        point = { sessionId: sid, at: new Date().toISOString(), day: S.localDay(new Date()), score: score };
        state.completed.push(point);
      }
    }
    state.beginner = null;
    save(state);
    return { ok: true, point: point };
  }

  function nextWarmup(state) {
    if (!state.warmup) return { done: false };
    if (state.warmup.index >= C.MODULES.length - 1) return { done: true };
    state.warmup.index += 1;
    save(state);
    return { done: false, index: state.warmup.index };
  }

  function completeWarmup(state) {
    state.warmup = null;
    save(state);
    return state;
  }

  function stepHistory(state, stepId) {
    return state.submissions
      .filter(function (x) {
        return x.stepId === stepId;
      })
      .slice()
      .sort(function (a, b) {
        return a.at < b.at ? 1 : -1;
      });
  }

  function stepHistoryByDay(state, stepId) {
    var rows = stepHistory(state, stepId);
    var groups = {};
    var order = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var day = S.localDay(r.at);
      if (!groups[day]) {
        groups[day] = { day: day, scores: [], evalShort: r.evalShort || "" };
        order.push(day);
      }
      groups[day].scores.push(r.score);
    }
    return order.map(function (day) {
      var g = groups[day];
      var s = 0;
      for (var i = 0; i < g.scores.length; i++) s += g.scores[i];
      return {
        day: g.day,
        score: Math.round(s / g.scores.length),
        count: g.scores.length,
        evalShort: g.evalShort,
      };
    });
  }

  function stepCurve(state, stepId) {
    var items = state.submissions
      .filter(function (x) {
        return x.stepId === stepId;
      })
      .map(function (x) {
        return { day: S.localDay(x.at), score: x.score };
      });
    return S.averageByDay(items).sort(function (a, b) {
      return a.day < b.day ? -1 : 1;
    });
  }

  function evalLinesOf(row) {
    if (row.evalLines && row.evalLines.length) return row.evalLines.slice();
    if (row.evalShort) return [row.evalShort];
    var st = C.byId[row.stepId];
    if (st && row.bands) return S.buildEval(st, row.bands).lines.slice();
    return [];
  }

  function stepTrend(state, stepId) {
    return state.submissions
      .filter(function (x) {
        return x.stepId === stepId;
      })
      .slice()
      .sort(function (a, b) {
        return a.at < b.at ? -1 : 1;
      })
      .map(function (x) {
        return {
          day: S.localDay(x.at),
          score: x.score,
          at: x.at,
          evalLines: evalLinesOf(x),
        };
      });
  }

  function overviewCurve(state) {
    var items = state.completed.map(function (x) {
      return { day: x.day || S.localDay(x.at), score: x.score };
    });
    return S.averageByDay(items).sort(function (a, b) {
      return a.day < b.day ? -1 : 1;
    });
  }

  function overviewTrend(state) {
    return state.completed.slice().sort(function (a, b) {
      return a.at < b.at ? -1 : 1;
    }).map(function (x) {
      return { day: x.day || S.localDay(x.at), score: x.score, at: x.at };
    });
  }

  function overviewSessions(state) {
    return state.completed
      .slice()
      .sort(function (a, b) {
        return a.at < b.at ? 1 : -1;
      })
      .slice(0, 12);
  }

  function rowsOfSession(state, sid) {
    var out = [];
    for (var i = 0; i < state.submissions.length; i++) {
      if (state.submissions[i].sessionId === sid) out.push(state.submissions[i]);
    }
    return out;
  }

  function moduleScoresFromRows(rows) {
    return C.MODULES.map(function (m) {
      var base = [];
      var adv = [];
      for (var i = 0; i < rows.length; i++) {
        var st = C.byId[rows[i].stepId];
        if (!st || st.moduleId !== m.id) continue;
        if (st.kind === "advanced") adv.push(rows[i].score);
        else base.push(rows[i].score);
      }
      return { id: m.id, name: m.name, score: S.overviewScore(base, adv) };
    });
  }

  function moduleRadarLayers(state) {
    var empty = C.MODULES.map(function (m) {
      return { id: m.id, name: m.name, score: null };
    });
    var sessions = state.completed.slice().sort(function (a, b) {
      return a.at < b.at ? -1 : 1;
    }).filter(function (c) {
      return rowsOfSession(state, c.sessionId).length > 0;
    });
    if (!sessions.length) return { past: empty, latest: empty };
    var latest = moduleScoresFromRows(rowsOfSession(state, sessions[sessions.length - 1].sessionId));
    if (sessions.length === 1) return { past: empty, latest: latest };
    var buckets = C.MODULES.map(function () {
      return [];
    });
    for (var i = 0; i < sessions.length - 1; i++) {
      var sc = moduleScoresFromRows(rowsOfSession(state, sessions[i].sessionId));
      for (var m = 0; m < sc.length; m++) if (sc[m].score != null) buckets[m].push(sc[m].score);
    }
    var past = C.MODULES.map(function (mod, i) {
      var nums = buckets[i];
      var s = 0;
      for (var n = 0; n < nums.length; n++) s += nums[n];
      return { id: mod.id, name: mod.name, score: nums.length ? Math.round(s / nums.length) : null };
    });
    return { past: past, latest: latest };
  }

  function moduleRadar(state) {
    return moduleRadarLayers(state).latest;
  }

  function exportJson(state) {
    return JSON.stringify(state, null, 2);
  }

  function importJson(raw) {
    var data = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!data || data.v !== 1 || !Array.isArray(data.submissions) || !Array.isArray(data.completed)) {
      throw new Error("backup-invalid");
    }
    if (!data.beginner) data.beginner = null;
    if (!data.warmup) data.warmup = null;
    save(data);
    return data;
  }

  root.CoachStore = {
    KEY: KEY,
    empty: empty,
    load: load,
    save: save,
    startBeginner: startBeginner,
    restartBeginner: restartBeginner,
    startWarmup: startWarmup,
    restartWarmup: restartWarmup,
    addAdvanced: addAdvanced,
    markDone: markDone,
    isDone: isDone,
    goToStep: goToStep,
    setBeginnerIndex: setBeginnerIndex,
    setWarmupIndex: setWarmupIndex,
    submit: submit,
    nextBeginner: nextBeginner,
    completeBeginner: completeBeginner,
    nextWarmup: nextWarmup,
    completeWarmup: completeWarmup,
    stepHistory: stepHistory,
    stepHistoryByDay: stepHistoryByDay,
    stepCurve: stepCurve,
    stepTrend: stepTrend,
    overviewCurve: overviewCurve,
    overviewTrend: overviewTrend,
    overviewSessions: overviewSessions,
    moduleRadar: moduleRadar,
    moduleRadarLayers: moduleRadarLayers,
    exportJson: exportJson,
    importJson: importJson,
    kindOf: kindOf,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.CoachStore;
})(typeof window !== "undefined" ? window : globalThis);
