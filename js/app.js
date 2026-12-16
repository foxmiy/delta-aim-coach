(function () {
  var C = window.CURRICULUM;
  var S = window.CoachScore;
  var N = window.CoachNotes;
  var Store = window.CoachStore;
  var Viz = window.PeekViz;
  var app = document.getElementById("app");
  var state = Store.load();
  var overlay = null;
  var form = { hit: null, hs: null, freq: [] };
  var missing = {};
  var lastEval = null;
  var mqTimer = null;
  var trendScale = "day";
  var radarMode = "latest";
  var radarRaf = 0;
  var radarPlayData = null;
  var radarPlayDone = false;

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseHash() {
    var h = (location.hash || "#/").replace(/^#/, "");
    var parts = h.split("/").filter(Boolean);
    if (!parts.length) return { page: "home" };
    if (parts[0] === "guide") return { page: "guide" };
    if (parts[0] === "beginner") return { page: "beginner", stepId: parts[1] || "" };
    if (parts[0] === "warmup") return { page: "warmup", blockId: parts[1] || "" };
    return { page: "home" };
  }

  function go(hash) {
    if (location.hash !== hash) location.hash = hash;
    else render();
  }

  function currentBeginnerStep() {
    if (!state.beginner) return null;
    return C.byId[state.beginner.route[state.beginner.index]] || null;
  }

  function ensureBeginner() {
    if (!state.beginner) Store.startBeginner(state);
  }

  function warmupIndex(blockId) {
    if (blockId) {
      for (var n = 0; n < C.MODULES.length; n++) if (C.MODULES[n].id === blockId) return n;
    }
    return 0;
  }

  function resetForm(step) {
    form = { hit: null, hs: null, freq: step ? step.errors.map(function () { return null; }) : [] };
    missing = {};
  }

  function chips(kind, key, order, labels, selected, miss) {
    var html = '<div class="field' + (miss ? " missing" : "") + '" data-field="' + esc(key) + '">';
    html += '<div class="lab">' + esc(kind) + (miss ? " · 未选" : "") + "</div><div class=\"chips\">";
    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      html +=
        '<button type="button" class="chip" data-pick="' +
        esc(key) +
        '" data-val="' +
        esc(id) +
        '" aria-pressed="' +
        (selected === id ? "true" : "false") +
        '">' +
        esc(labels[id]) +
        "</button>";
    }
    return html + "</div></div>";
  }

  function spark(points, emptyText) {
    if (!points.length) return '<p class="chart-empty">' + esc(emptyText || "还没有点。") + "</p>";
    var w = 320,
      h = 148,
      padL = 32,
      padR = 14,
      padT = 16,
      padB = 24;
    var innerW = w - padL - padR,
      innerH = h - padT - padB;
    function yOf(score) {
      return padT + ((100 - score) / 100) * innerH;
    }
    var pts = [];
    for (var i = 0; i < points.length; i++) {
      var x = padL + (points.length === 1 ? innerW / 2 : (i * innerW) / (points.length - 1));
      pts.push(x + "," + yOf(points[i].score));
    }
    var yTicks = [100, 50, 0];
    var grid = "";
    for (var t = 0; t < yTicks.length; t++) {
      var yy = yOf(yTicks[t]);
      grid +=
        '<line x1="' +
        padL +
        '" y1="' +
        yy +
        '" x2="' +
        (w - padR) +
        '" y2="' +
        yy +
        '" stroke="#ece6d8"></line>';
      grid +=
        '<text x="' +
        (padL - 6) +
        '" y="' +
        (yy + 3) +
        '" text-anchor="end" fill="#6d6458" font-size="10">' +
        yTicks[t] +
        "</text>";
    }
    var dots = "";
    var labels = "";
    for (var j = 0; j < points.length; j++) {
      var xy = pts[j].split(",");
      var px = Number(xy[0]);
      var py = Number(xy[1]);
      dots += '<circle cx="' + px + '" cy="' + py + '" r="3.5" fill="#1c6b45"></circle>';
      labels +=
        '<text x="' +
        px +
        '" y="' +
        (py - 8) +
        '" text-anchor="middle" fill="#1c6b45" font-size="10">' +
        esc(String(points[j].score)) +
        "</text>";
      labels +=
        '<text x="' +
        px +
        '" y="' +
        (h - 6) +
        '" text-anchor="middle" fill="#6d6458" font-size="10">' +
        esc(S.formatDayLabel(points[j].day)) +
        "</text>";
    }
    return (
      '<svg class="chart" viewBox="0 0 ' +
      w +
      " " +
      h +
      '" role="img" aria-label="按日进步曲线，纵轴 0 到 100">' +
      grid +
      '<line x1="' +
      padL +
      '" y1="' +
      padT +
      '" x2="' +
      padL +
      '" y2="' +
      (h - padB) +
      '" stroke="#d7d0c2"></line>' +
      '<line x1="' +
      padL +
      '" y1="' +
      (h - padB) +
      '" x2="' +
      (w - padR) +
      '" y2="' +
      (h - padB) +
      '" stroke="#d7d0c2"></line>' +
      '<polyline fill="none" stroke="#1c6b45" stroke-width="2" points="' +
      pts.join(" ") +
      '"></polyline>' +
      dots +
      labels +
      "</svg>"
    );
  }

  function stopRadarPlay() {
    if (radarRaf) {
      cancelAnimationFrame(radarRaf);
      radarRaf = 0;
    }
  }

  function radarEase(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function radarAxisScore(past, latest, i, t) {
    var p = past[i] && past[i].score != null ? past[i].score : null;
    var n = latest[i] && latest[i].score != null ? latest[i].score : null;
    if (p == null && n == null) return null;
    if (p == null) return n;
    if (n == null) return p;
    return p + (n - p) * t;
  }

  function radarRgb(t) {
    return {
      r: Math.round(212 + (28 - 212) * t),
      g: Math.round(160 + (107 - 160) * t),
      b: Math.round(23 + (69 - 23) * t),
      a: (0.28 + (0.2 - 0.28) * t).toFixed(2),
    };
  }

  function radarPoints(arr, xy, n) {
    var pts = [];
    for (var i = 0; i < n; i++) {
      var sc = arr[i] && arr[i].score != null ? arr[i].score : null;
      if (sc == null) continue;
      var p = xy(i, sc / 100);
      pts.push(p[0] + "," + p[1]);
    }
    return pts.join(" ");
  }

  function paintRadar(t, showPast) {
    var d = radarPlayData;
    if (!d) return;
    var poly = document.getElementById("radar-poly");
    var pastEl = document.getElementById("radar-past");
    var pastBg = document.getElementById("radar-past-bg");
    if (!poly) return;
    var n = d.n;
    var pts = [];
    var col = radarRgb(t);
    var stroke = "rgb(" + col.r + "," + col.g + "," + col.b + ")";
    var fill = "rgba(" + col.r + "," + col.g + "," + col.b + "," + col.a + ")";
    for (var i = 0; i < n; i++) {
      var sc = radarAxisScore(d.past, d.latest, i, t);
      var dot = document.getElementById("radar-dot-" + i);
      var num = document.getElementById("radar-num-" + i);
      if (sc == null) {
        if (dot) dot.setAttribute("display", "none");
        if (num) num.setAttribute("display", "none");
        continue;
      }
      var p = d.xy(i, sc / 100);
      var lab = d.xy(i, 1.18);
      pts.push(p[0] + "," + p[1]);
      if (dot) {
        dot.setAttribute("display", "");
        dot.setAttribute("cx", p[0]);
        dot.setAttribute("cy", p[1]);
        dot.setAttribute("fill", stroke);
      }
      if (num) {
        num.setAttribute("display", "");
        num.setAttribute("x", lab[0]);
        num.setAttribute("y", lab[1]);
        num.setAttribute("fill", "#1f1b16");
        num.textContent = String(Math.round(sc));
      }
    }
    poly.setAttribute("points", pts.join(" "));
    poly.setAttribute("fill", fill);
    poly.setAttribute("stroke", stroke);
    var pastPts = showPast && d.hasPast ? radarPoints(d.past, d.xy, n) : "";
    function showDashed(el) {
      if (!el) return;
      if (pastPts) {
        el.setAttribute("points", pastPts);
        el.setAttribute("display", "");
      } else {
        el.setAttribute("display", "none");
      }
    }
    showDashed(pastBg);
    showDashed(pastEl);
    var cap = document.getElementById("radar-cap");
    if (cap) {
      if (showPast) cap.textContent = "虚线是过往平均，实线是最近一次";
      else cap.textContent = t < 1 ? "过往 → 现在" : "最近一次";
    }
  }

  function startRadarPlay() {
    stopRadarPlay();
    if (!radarPlayData || !radarPlayData.hasPast) {
      paintRadar(1, false);
      return;
    }
    if (radarPlayDone) {
      paintRadar(1, true);
      return;
    }
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      radarPlayDone = true;
      paintRadar(1, true);
      return;
    }
    var t0 = performance.now();
    var dur = 1400;
    function frame(now) {
      var u = Math.min(1, (now - t0) / dur);
      paintRadar(radarEase(u), false);
      if (u < 1) {
        radarRaf = requestAnimationFrame(frame);
      } else {
        radarRaf = 0;
        radarPlayDone = true;
        paintRadar(1, true);
      }
    }
    paintRadar(0, false);
    radarRaf = requestAnimationFrame(frame);
  }

  function radar(layers, emptyText) {
    var latest = layers && layers.latest ? layers.latest : layers || [];
    var past = layers && layers.past ? layers.past : [];
    var has = false;
    var hasPast = false;
    var i;
    for (i = 0; i < latest.length; i++) if (latest[i].score != null) has = true;
    for (i = 0; i < past.length; i++) {
      if (past[i].score != null) {
        has = true;
        hasPast = true;
      }
    }
    var names = latest.length ? latest : past;
    if (!names.length) {
      names = C.MODULES.map(function (m) {
        return { id: m.id, name: m.name, score: null };
      });
    }
    var w = 320,
      h = 286,
      cx = 160,
      cy = 132,
      r = 70,
      n = names.length;
    function ang(i) {
      return -Math.PI / 2 + (i * 2 * Math.PI) / n;
    }
    function xy(i, t) {
      return [Math.round((cx + Math.cos(ang(i)) * r * t) * 10) / 10, Math.round((cy + Math.sin(ang(i)) * r * t) * 10) / 10];
    }
    function ring(t) {
      var pts = [];
      for (var k = 0; k < n; k++) pts.push(xy(k, t).join(","));
      return pts.join(" ");
    }
    var grid = "";
    [0.5, 1].forEach(function (t) {
      grid += '<polygon points="' + ring(t) + '" fill="none" stroke="#ece6d8"></polygon>';
    });
    var spokes = "";
    var nameLabels = "";
    var live = "";
    if (has) {
      live = '<polygon id="radar-poly" stroke-width="2.5" stroke-linejoin="round"></polygon>';
      live +=
        '<polygon id="radar-past-bg" fill="none" stroke="#fffdf8" stroke-width="4.5" stroke-dasharray="8 6" stroke-linecap="round" stroke-linejoin="round" display="none"></polygon>';
      live +=
        '<polygon id="radar-past" fill="none" stroke="#8a6410" stroke-width="2.2" stroke-dasharray="8 6" stroke-linecap="round" stroke-linejoin="round" display="none"></polygon>';
    }
    for (var j = 0; j < n; j++) {
      var end = xy(j, 1);
      spokes += '<line x1="' + cx + '" y1="' + cy + '" x2="' + end[0] + '" y2="' + end[1] + '" stroke="#ece6d8"></line>';
      var lab = xy(j, 1.44);
      nameLabels +=
        '<text x="' +
        lab[0] +
        '" y="' +
        lab[1] +
        '" text-anchor="middle" dominant-baseline="middle" fill="#6d6458" font-size="10">' +
        esc(names[j].name) +
        "</text>";
      if (has) {
        live += '<circle id="radar-dot-' + j + '" r="3.5"></circle>';
        live +=
          '<text id="radar-num-' +
          j +
          '" class="radar-num" text-anchor="middle" dominant-baseline="middle" font-size="11" font-weight="700"></text>';
      }
    }
    radarPlayData = has ? { past: past, latest: latest, n: n, hasPast: hasPast, xy: xy } : null;
    var playOn = has && hasPast && radarMode === "play";
    var modes = "";
    if (has && hasPast) {
      modes =
        '<div class="radar-modes">' +
        '<button type="button" data-act="radar-latest" aria-pressed="' +
        (playOn ? "false" : "true") +
        '">最近一次</button>' +
        '<button type="button" data-act="radar-play" aria-pressed="' +
        (playOn ? "true" : "false") +
        '">过往到现在</button></div>';
    }
    var legend = playOn ? '<p class="radar-legend" id="radar-cap">过往平均</p>' : "";
    return (
      modes +
      '<svg class="chart radar" viewBox="0 0 ' +
      w +
      " " +
      h +
      '" role="img" aria-label="五节评分">' +
      grid +
      spokes +
      live +
      nameLabels +
      "</svg>" +
      legend
    );
  }

  function trendView(points) {
    var scales = S.TREND_SCALES;
    var idx = scales.indexOf(trendScale);
    if (idx < 0) idx = scales.indexOf("day");
    var scale = scales[idx];
    var buckets = points && points.length ? S.capTrend(S.trendBuckets(points, scale), 7) : [];
    return { scale: scale, idx: idx, buckets: buckets };
  }

  function histBucketLabel(bucket, scale, keys) {
    if (bucket.past) return "过往";
    if (scale === "day" || scale === "session") return S.formatDayLabel(bucket.day);
    if (scale === "year") return String(bucket.day) + "年";
    return S.formatScaleLabel(bucket.day, scale, keys);
  }

  function sparkTrend(points, emptyText, ariaLabel) {
    var view = trendView(points || []);
    var idx = view.idx;
    var scale = view.scale;
    var buckets = view.buckets;
    var n = buckets.length;
    var w = 320,
      h = 168,
      padL = 40,
      padR = 18,
      padT = 18,
      padB = 36;
    var plotL = padL + 12;
    var plotR = w - padR - 12;
    var innerH = h - padT - padB;
    function xOf(i) {
      return n === 1 ? (plotL + plotR) / 2 : plotL + (i * (plotR - plotL)) / (n - 1);
    }
    function yOf(score) {
      return padT + ((100 - score) / 100) * innerH;
    }
    var keys = [];
    var i;
    for (i = 0; i < n; i++) keys.push(buckets[i].day);
    var yTicks = [100, 50, 0];
    var grid = "";
    for (var t = 0; t < yTicks.length; t++) {
      var yy = yOf(yTicks[t]);
      grid +=
        '<line x1="' +
        padL +
        '" y1="' +
        yy +
        '" x2="' +
        (w - padR) +
        '" y2="' +
        yy +
        '" stroke="#ece6d8"></line>';
      grid +=
        '<text x="' +
        (padL - 6) +
        '" y="' +
        (yy + 3) +
        '" text-anchor="end" fill="#6d6458" font-size="10">' +
        yTicks[t] +
        "</text>";
    }
    var pts = [];
    var dots = "";
    var labels = "";
    for (i = 0; i < n; i++) {
      var px = xOf(i);
      var py = yOf(buckets[i].score);
      pts.push(px + "," + py);
      var last = i === n - 1;
      var pastPt = !!buckets[i].past;
      var color = pastPt ? "#d4a017" : last ? "#1c6b45" : "#7aa78d";
      dots +=
        '<circle cx="' +
        px +
        '" cy="' +
        py +
        '" r="' +
        (last || pastPt ? 4.5 : 3.5) +
        '" fill="' +
        color +
        '"></circle>';
      labels +=
        '<text x="' +
        px +
        '" y="' +
        (py - 8) +
        '" text-anchor="middle" fill="' +
        color +
        '" font-size="10">' +
        esc(String(buckets[i].score)) +
        "</text>";
      labels +=
        '<text x="' +
        px +
        '" y="' +
        (h - 10) +
        '" text-anchor="middle" fill="#6d6458" font-size="9">' +
        esc(pastPt ? "过往" : S.formatScaleLabel(buckets[i].day, scale, keys)) +
        "</text>";
    }
    var line =
      n === 1
        ? ""
        : '<polyline fill="none" stroke="#1c6b45" stroke-width="2" points="' + pts.join(" ") + '"></polyline>';
    var toolbar = "";
    if (points.length > 1) {
      toolbar =
        '<div class="trend-bar">' +
        '<button type="button" data-act="trend-out" aria-label="放大区间"' +
        (idx === 0 ? " disabled" : "") +
        '>−</button><span class="trend-scale">' +
        esc(S.TREND_SCALE_LABEL[scale]) +
        '</span><button type="button" data-act="trend-in" aria-label="缩小区间"' +
        (idx === S.TREND_SCALES.length - 1 ? " disabled" : "") +
        ">+</button></div>";
    }
    return (
      toolbar +
      '<svg class="chart chart-trend" viewBox="0 0 ' +
      w +
      " " +
      h +
      '" role="img" aria-label="' +
      esc(ariaLabel || "总分进步曲线") +
      '">' +
      grid +
      '<line x1="' +
      padL +
      '" y1="' +
      padT +
      '" x2="' +
      padL +
      '" y2="' +
      (h - padB) +
      '" stroke="#d7d0c2"></line>' +
      '<line x1="' +
      padL +
      '" y1="' +
      (h - padB) +
      '" x2="' +
      (w - padR) +
      '" y2="' +
      (h - padB) +
      '" stroke="#d7d0c2"></line>' +
      line +
      dots +
      labels +
      "</svg>"
    );
  }

  function nextBaseId(step) {
    var bases = C.BEGINNER_ROUTE;
    if (!step) return null;
    if (step.kind === "base" || step.kind === "intro") {
      var i = bases.indexOf(step.id);
      return i >= 0 && i < bases.length - 1 ? bases[i + 1] : null;
    }
    var last = null;
    for (var j = 0; j < bases.length; j++) {
      if (C.byId[bases[j]].moduleId === step.moduleId) last = bases[j];
    }
    var k = bases.indexOf(last);
    return k >= 0 && k < bases.length - 1 ? bases[k + 1] : null;
  }

  function unusedAdvanced(step) {
    if (!step || step.kind === "intro") return [];
    return C.advancedOf(step.moduleId).filter(function (st) {
      return st.id !== step.id && !Store.isDone(state, st.id);
    });
  }

  function formComplete(step) {
    if (!step) return false;
    if (step.hasShots && (!form.hit || !form.hs)) return false;
    for (var i = 0; i < step.errors.length; i++) if (!form.freq[i]) return false;
    return step.hasShots || step.errors.length > 0;
  }

  function leaveCurrent() {
    var cur = currentBeginnerStep();
    if (!cur) return;
    if (formComplete(cur)) Store.submit(state, cur.id, form);
    Store.markDone(state, cur.id);
  }

  function leaveAndGo(stepId) {
    if (currentBeginnerStep() && currentBeginnerStep().id === stepId) {
      overlay = null;
      render();
      return;
    }
    leaveCurrent();
    lastEval = null;
    overlay = null;
    Store.goToStep(state, stepId);
    resetForm(currentBeginnerStep());
    go("#/beginner/" + stepId);
  }

  function leaveAndFinish() {
    leaveCurrent();
    Store.completeBeginner(state);
    lastEval = null;
    overlay = null;
    go("#/");
  }

  function progressBar() {
    var cur = currentBeginnerStep();
    var html = '<div class="progress">';
    var intro = C.byId["prep-global"];
    if (intro) {
      var introNow = cur && cur.id === intro.id;
      var introDone = Store.isDone(state, intro.id);
      html +=
        '<button type="button" class="pg-mod' +
        (introNow ? " is-now" : "") +
        (introDone && !introNow ? " is-done" : "") +
        '" data-go-step="' +
        esc(intro.id) +
        '"><span class="pg-name">准备</span><span class="pg-dots"><span class="mark intro' +
        (introNow ? " now" : introDone ? " done" : " todo") +
        '"></span></span></button>';
    }
    for (var m = 0; m < C.MODULES.length; m++) {
      var mod = C.MODULES[m];
      var steps = C.stepsOf(mod.id);
      var hasNow = cur && cur.moduleId === mod.id;
      var allDone = true;
      var dots = "";
      for (var s = 0; s < steps.length; s++) {
        var st = steps[s];
        var cls = "mark " + st.kind;
        if (cur && cur.id === st.id) {
          cls += " now";
        } else if (Store.isDone(state, st.id)) {
          cls += " done";
        } else {
          cls += " todo";
          allDone = false;
        }
        if (cur && cur.id === st.id) allDone = false;
        dots += '<span class="' + cls + '"></span>';
      }
      html +=
        '<button type="button" class="pg-mod' +
        (hasNow ? " is-now" : "") +
        (allDone ? " is-done" : "") +
        '" data-pick-mod="' +
        esc(mod.id) +
        '"><span class="pg-name">' +
        esc(mod.name) +
        '</span><span class="pg-dots">' +
        dots +
        "</span></button>";
    }
    return html + "</div>";
  }

  function warmupProgress(index) {
    var html = '<div class="progress warmup-pg">';
    for (var i = 0; i < C.MODULES.length; i++) {
      var cls = "mark base " + (i === index ? "now" : i < index ? "done" : "todo");
      html +=
        '<button type="button" class="pg-mod' +
        (i === index ? " is-now" : i < index ? " is-done" : "") +
        '" data-go-warmup="' +
        esc(C.MODULES[i].id) +
        '"><span class="pg-name">' +
        esc(C.MODULES[i].name) +
        '</span><span class="pg-dots"><span class="' +
        cls +
        '"></span></span></button>';
    }
    return html + "</div>";
  }

  function mqHtml(items) {
    var shown = N.withLoopClone(items);
    if (!shown.length) return "";
    var html = '<div class="mq" data-marquee data-clone="' + (shown.length > items.length ? "1" : "0") + '">';
    html += '<div class="mq-track">';
    for (var i = 0; i < shown.length; i++) {
      var raw = shown[i];
      var cut = raw.indexOf("：");
      if (cut > 0) {
        html +=
          '<div class="mq-item"><span class="mq-k">' +
          esc(raw.slice(0, cut)) +
          "</span><span>" +
          esc(raw.slice(cut + 1)) +
          "</span></div>";
      } else {
        html += '<div class="mq-item">' + esc(raw) + "</div>";
      }
    }
    return html + "</div></div>";
  }

  function stopMarquee() {
    if (mqTimer) {
      clearInterval(mqTimer);
      mqTimer = null;
    }
  }

  function startMarquee() {
    stopMarquee();
    var box = document.querySelector("[data-marquee]");
    if (!box) return;
    var track = box.querySelector(".mq-track");
    var items = box.querySelectorAll(".mq-item");
    if (!track || items.length <= 1) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var hasClone = box.getAttribute("data-clone") === "1";
    var i = 0;
    var h = items[0].offsetHeight || 40;
    mqTimer = setInterval(function () {
      i = N.nextMarqueeIndex(i, items.length, hasClone);
      track.style.transition = "transform 0.45s ease";
      track.style.transform = "translateY(" + -i * h + "px)";
      if (N.shouldSnapToStart(i, items.length, hasClone)) {
        setTimeout(function () {
          track.style.transition = "none";
          track.style.transform = "translateY(0)";
          i = 0;
        }, 460);
      }
    }, 2600);
  }

  function stepDetailBody(st) {
    var viz = st.viz && Viz ? Viz.board(st.viz, 0.55) : "";
    return (
      '<div class="kvs">' +
      viz +
      "<p><span class=\"k\">目的</span> " +
      esc(st.purpose) +
      "</p>" +
      "<p><span class=\"k\">准备</span> " +
      esc(st.prep) +
      "</p>" +
      "<p><span class=\"k\">训练步骤</span> " +
      esc(st.procedure) +
      "</p>" +
      "<p><span class=\"k\">手机操作</span> " +
      esc(st.phoneOps) +
      "</p>" +
      "<p><span class=\"k\">标准</span> " +
      esc(st.standard) +
      "</p>" +
      "<p><span class=\"k\">注意</span> " +
      esc(st.notes) +
      "</p>" +
      "<p><span class=\"k\">错误</span> " +
      esc(st.errors.join("；")) +
      "</p>" +
      "<p><span class=\"k\">阈值</span> " +
      esc(st.threshold) +
      "</p></div>"
    );
  }

  function sessionList(rows) {
    if (!rows.length) return "";
    var days = [];
    for (var d = 0; d < rows.length; d++) days.push(rows[d].day || S.localDay(rows[d].at));
    var html = '<div class="ov-list">';
    for (var i = 0; i < rows.length; i++) {
      html +=
        '<div class="ov-item"><span>' +
        esc(S.formatOverviewLabel(days[i], days)) +
        '</span><span class="sc">' +
        esc(String(rows[i].score)) +
        "</span></div>";
    }
    return html + "</div>";
  }

  function renderHome() {
    var html = '<div class="page"><h1>三角洲靶场练枪教练</h1>';
    html += '<p class="lead">看完去练，练完仍在这页提交。</p>';
    html +=
      '<div class="card"><h3>总览</h3>' +
      radar(Store.moduleRadarLayers(state)) +
      sparkTrend(Store.overviewTrend(state)) +
      "</div>";
    html += '<div class="home-actions stack">';
    html += '<button type="button" data-act="guide">查阅</button>';
    html += '<a class="btn-link" href="studio.html">俯视绘制台</a>';
    html += '<button type="button" class="primary" data-act="start-b">开始初学</button>';
    html += '<button type="button" data-act="start-w">开始热身</button>';
    html += '<div class="row"><button type="button" data-act="export">导出备份</button>';
    html += '<button type="button" data-act="import">导入恢复</button></div>';
    html += "</div></div>";
    html += '<input id="import-file" type="file" accept="application/json,.json" hidden>';
    return html;
  }

  function renderGuide() {
    var html =
      '<div class="page"><div class="topbar" style="position:relative;display:flex;justify-content:space-between;"><button class="ghost" data-act="home">返回入口</button><div class="title">查阅</div><span></span></div>';
    html += '<nav class="index">';
    C.MODULES.forEach(function (m) {
      html += '<button type="button" data-jump="' + esc(m.id) + '">' + esc(m.name) + "</button>";
    });
    html += "</nav>";
    html += '<div class="card"><h3>交战循环</h3><ol>';
    (C.LOOP || []).forEach(function (row) {
      html += "<li>" + esc(row) + "</li>";
    });
    html += "</ol></div>";
    html += '<div class="card kvs"><h3>武器库</h3>';
    (C.ARSENAL || []).forEach(function (row) {
      html +=
        "<p><span class=\"k\">" +
        esc(row.name) +
        "</span> 用：" +
        esc(row.use) +
        "。不用：" +
        esc(row.skip) +
        "</p>";
    });
    html += "</div>";
    html +=
      '<div class="card"><h3>怎么练</h3><ol>' +
      C.PRINCIPLES.map(function (p) {
        return "<li>" + esc(p) + "</li>";
      }).join("") +
      "</ol></div>";
    html +=
      '<div class="card"><h3>靶场怎么设</h3><ul>' +
      C.PREP_GLOBAL.map(function (p) {
        return "<li>" + esc(p) + "</li>";
      }).join("") +
      "</ul></div>";
    C.MODULES.forEach(function (m) {
      html += '<section class="guide-mod" id="mod-' + esc(m.id) + '"><h2>' + esc(m.name) + " · " + esc(m.assist) + "</h2>";
      if (m.id === "combo" || m.id === "live") {
        html += '<div class="card"><h3>这一节从库里挑什么</h3><p class="muted">按上面的交战循环走，中间按前提抽一把武器。不是另开一套打法。</p></div>';
      }
      C.stepsOf(m.id).forEach(function (st) {
        html += '<article class="guide-step card kvs" id="step-' + esc(st.id) + '">';
        html += "<h3>" + esc(st.kind === "advanced" ? "进阶 · " : "基础 · ") + esc(st.name) + "</h3>";
        html += stepDetailBody(st);
        html += "</article>";
      });
      html += "</section>";
    });
    html += "</div>";
    return html;
  }

  function renderBeginner() {
    var step = currentBeginnerStep();
    if (!step) return renderHome();
    var nxt = nextBaseId(step);
    var advs = unusedAdvanced(step);
    var last = !nxt && !advs.length;
    var notes = N.splitNotes(step.notes).map(function (t) {
      return step.kind === "intro" ? t : step.name + "：" + t;
    });
    var html = '<div class="page fixed">';
    html += '<div class="topbar"><button class="ghost" data-act="home">返回入口</button><div class="title">初学</div>';
    html += '<button class="danger" data-act="restart-b">重新开始</button>';
    html += progressBar();
    html += "</div>";
    html += '<div class="main">';
    html += '<div class="head-block">';
    html += '<h2 class="step-name">' + esc(step.name) + "</h2>";
    html += '<p class="brief">' + esc(step.purpose) + "</p>";
    if (step.viz && Viz) html += Viz.board(step.viz);
    html += '<div class="row">';
    html += '<button type="button" class="icon-btn" data-act="detail">详细说明</button>';
    if (step.kind !== "intro") html += '<button type="button" class="icon-btn" data-act="history">历史</button>';
    html += "</div></div>";
    html += mqHtml(notes);
    html += '<div class="fields">';
    if (step.kind === "intro") {
      html += '<div class="intro-read"><p class="k">怎么练</p><ol>';
      for (var p = 0; p < C.PRINCIPLES.length; p++) html += "<li>" + esc(C.PRINCIPLES[p]) + "</li>";
      html += '</ol><p class="k">靶场怎么设</p><ul>';
      for (var q = 0; q < C.PREP_GLOBAL.length; q++) html += "<li>" + esc(C.PREP_GLOBAL[q]) + "</li>";
      html += "</ul></div>";
    }
    if (step.hasShots) {
      html += chips("命中率", "hit", S.RATE_ORDER, S.RATE_LABEL, form.hit, missing.hit);
      html += chips("爆头率", "hs", S.HS_ORDER, S.HS_LABEL, form.hs, missing.hs);
    }
    for (var i = 0; i < step.errors.length; i++) {
      html += chips(step.errors[i], "freq-" + i, S.FREQ_ORDER, S.FREQ_LABEL, form.freq[i], missing["freq-" + i]);
    }
    if (lastEval && lastEval.lines && lastEval.lines.length) {
      html +=
        '<div class="eval"><ul>' +
        lastEval.lines
          .map(function (l) {
            return "<li>" + esc(l) + "</li>";
          })
          .join("") +
        "</ul></div>";
    }
    html += "</div>";
    html += "</div>";
    html += '<div class="bottombar">';
    if (step.kind !== "intro") html += '<button type="button" class="ghost" data-act="submit">记下再练</button>';
    html += last
      ? '<button type="button" class="primary" data-act="finish-b">完成初学</button>'
      : '<button type="button" class="primary" data-act="next-b">下一关</button>';
    html += "</div></div>";
    return html;
  }

  function renderWarmup() {
    var route = parseHash();
    var index = warmupIndex(route.blockId);
    var mod = C.MODULES[index];
    var steps = C.stepsOf(mod.id);
    var last = index >= C.MODULES.length - 1;
    var html = '<div class="page fixed">';
    html += '<div class="topbar"><button class="ghost" data-act="home">返回入口</button><div class="title">热身</div>';
    html += warmupProgress(index);
    html += "</div>";
    html += '<div class="main">';
    html += "<h2>" + esc(mod.name) + "</h2>";
    html += '<p class="assist">' + esc(mod.assist) + " · " + esc(mod.duration) + " · 点名称看说明</p>";
    html += mqHtml(N.labeledNoteItems(steps));
    html += '<div class="name-grid">';
    steps.forEach(function (st) {
      html +=
        '<button type="button" class="name-btn" data-detail="' +
        esc(st.id) +
        '"><span class="nm">' +
        esc(st.name) +
        (st.kind === "advanced" ? '<span class="tag">进阶</span>' : "") +
        '</span><span class="nd">' +
        esc(st.purpose) +
        "</span></button>";
    });
    html += "</div></div>";
    html += '<div class="bottombar">';
    html += last
      ? '<button type="button" class="primary" data-act="finish-w">完成热身</button>'
      : '<button type="button" class="primary" data-act="next-w">下一块</button>';
    html += "</div></div>";
    return html;
  }

  function stepKindLabel(st) {
    if (st.kind === "advanced") return "进阶";
    if (st.kind === "intro") return "准备";
    return "基础";
  }

  function stepPickButton(st) {
    var cur = currentBeginnerStep();
    var badge = "";
    if (cur && cur.id === st.id) badge = '<span class="st-badge is-now">当前</span>';
    else if (Store.isDone(state, st.id)) badge = '<span class="st-badge is-done">已练</span>';
    return (
      '<button type="button" data-go-step="' +
      esc(st.id) +
      '"><span class="adv-top"><span class="st-kind">' +
      esc(stepKindLabel(st)) +
      "</span>" +
      badge +
      '</span><span class="adv-name">' +
      esc(st.name) +
      '</span><span class="adv-desc">' +
      esc(st.purpose) +
      "</span></button>"
    );
  }

  function overlayHtml() {
    if (!overlay) return "";
    if (overlay.kind === "pick-step") {
      var mod = C.MODULES.filter(function (x) {
        return x.id === overlay.moduleId;
      })[0];
      var html =
        '<div class="overlay" data-overlay><div class="sheet"><h2>' +
        esc(mod.name) +
        "</h2><p class=\"muted\">点一条进入。绿标是已经练过，橙标是你现在这一关。已练过的可以再练。</p><div class=\"adv-list\">";
      C.stepsOf(mod.id).forEach(function (st) {
        html += stepPickButton(st);
      });
      html += '</div><button data-act="cancel" style="width:100%;margin-top:12px;">取消</button></div></div>';
      return html;
    }
    if (overlay.kind === "next-gate") {
      var step = currentBeginnerStep();
      var nxt = nextBaseId(step);
      var advs = unusedAdvanced(step);
      var html =
        '<div class="overlay" data-overlay><div class="sheet"><h2>下一关</h2><p>填齐的会先记下。进阶可选。</p>';
      if (advs.length) {
        html += '<div class="adv-list">';
        advs.forEach(function (st) {
          html += stepPickButton(st);
        });
        html += "</div>";
      }
      html += '<div class="row" style="margin-top:12px;"><button data-act="cancel">取消</button>';
      if (nxt) {
        html +=
          '<button class="primary" data-go-step="' +
          esc(nxt) +
          '">去' +
          esc((function () {
            var ns = C.byId[nxt];
            if (!ns) return "下一关";
            var nm = C.MODULES.filter(function (x) { return x.id === ns.moduleId; })[0];
            return nm ? nm.name : ns.name;
          })()) +
          "</button>";
      } else {
        html += '<button class="primary" data-act="go-finish">完成初学</button>';
      }
      html += "</div></div></div>";
      return html;
    }
    if (overlay.kind === "confirm") {
      return (
        '<div class="overlay" data-overlay><div class="sheet"><h2>' +
        esc(overlay.title) +
        "</h2><p>" +
        esc(overlay.body) +
        '</p><div class="row"><button data-act="cancel">取消</button><button class="' +
        esc(overlay.okClass || "danger") +
        '" data-act="ok">' +
        esc(overlay.ok || "确认") +
        "</button></div></div></div>"
      );
    }
    if (overlay.kind === "detail") {
      var st = C.byId[overlay.stepId];
      return (
        '<div class="overlay" data-overlay><div class="sheet"><h2>' +
        esc(st.kind === "advanced" ? "进阶 · " : "") +
        esc(st.name) +
        "</h2>" +
        stepDetailBody(st) +
        '<button data-act="cancel" style="width:100%;margin-top:12px;">关闭</button></div></div>'
      );
    }
    if (overlay.kind === "history") {
      var points = Store.stepTrend(state, overlay.stepId);
      var view = trendView(points);
      var keys = view.buckets.map(function (b) {
        return b.day;
      });
      var listH = view.buckets.length
        ? view.buckets
            .slice()
            .reverse()
            .map(function (r) {
              var evalHtml = (r.evalLines || [])
                .map(function (line) {
                  return '<div class="hist-eval">' + esc(line) + "</div>";
                })
                .join("");
              if (!evalHtml) evalHtml = "";
              return (
                '<div class="hist-item"><div>' +
                esc(histBucketLabel(r, view.scale, keys)) +
                " · 均分 " +
                esc(String(r.score)) +
                (r.count > 1 ? " · " + r.count + " 次" : "") +
                "</div>" +
                evalHtml +
                "</div>"
              );
            })
            .join("")
        : '<p class="muted">还没有提交。</p>';
      return (
        '<div class="overlay" data-overlay><div class="sheet"><h2>进步曲线</h2>' +
        sparkTrend(points, "这一关还没有提交。", "本关进步曲线") +
        listH +
        '<button data-act="cancel" style="width:100%;margin-top:12px;">关闭</button></div></div>'
      );
    }
    return "";
  }

  function render() {
    stopMarquee();
    stopRadarPlay();
    if (Viz) Viz.stop();
    var route = parseHash();
    var html = "";
    if (route.page === "guide") html = renderGuide();
    else if (route.page === "beginner") {
      ensureBeginner();
      var cur = currentBeginnerStep();
      var want = "#/beginner/" + cur.id;
      if (location.hash !== want) history.replaceState(null, "", want);
      html = renderBeginner();
    } else if (route.page === "warmup") {
      var idx = warmupIndex(route.blockId);
      var wanth = "#/warmup/" + C.MODULES[idx].id;
      if (location.hash !== wanth) history.replaceState(null, "", wanth);
      html = renderWarmup();
    } else html = renderHome();
    app.innerHTML = html + overlayHtml();
    if (!overlay) {
      startMarquee();
      if (radarMode === "play") startRadarPlay();
      else paintRadar(1, false);
    }
    if (Viz) Viz.mount();
  }

  function confirm(opts, fn) {
    overlay = { kind: "confirm", title: opts.title, body: opts.body, ok: opts.ok, fn: fn };
    render();
  }

  function downloadBackup() {
    var blob = new Blob([Store.exportJson(state)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "delta-aim-coach-" + S.localDay(new Date()) + ".json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function labText(key, selected) {
    var field = document.querySelector('[data-field="' + key + '"]');
    if (!field) return;
    var lab = field.querySelector(".lab");
    if (!lab) return;
    lab.textContent = lab.textContent.replace(/ · 未选$/, "");
    if (selected) field.classList.remove("missing");
  }

  function onPick(key, val) {
    if (key === "hit") form.hit = val;
    else if (key === "hs") form.hs = val;
    else if (key.indexOf("freq-") === 0) form.freq[Number(key.slice(5))] = val;
    delete missing[key];
    var field = document.querySelector('[data-field="' + key + '"]');
    if (!field) {
      render();
      return;
    }
    var chipsEl = field.querySelectorAll(".chip");
    for (var i = 0; i < chipsEl.length; i++) {
      chipsEl[i].setAttribute("aria-pressed", chipsEl[i].getAttribute("data-val") === val ? "true" : "false");
    }
    labText(key, true);
  }

  function doSubmit() {
    var step = currentBeginnerStep();
    if (!step) return;
    missing = {};
    var ok = true;
    if (step.hasShots) {
      if (!form.hit) {
        missing.hit = true;
        ok = false;
      }
      if (!form.hs) {
        missing.hs = true;
        ok = false;
      }
    }
    for (var i = 0; i < step.errors.length; i++) {
      if (!form.freq[i]) {
        missing["freq-" + i] = true;
        ok = false;
      }
    }
    if (!ok) {
      render();
      return;
    }
    var res = Store.submit(state, step.id, form);
    if (!res.ok) {
      lastEval = { lines: ["提交失败，请重选后再交。"] };
      render();
      return;
    }
    lastEval = res.row.evalLines && res.row.evalLines.length ? { lines: res.row.evalLines } : null;
    resetForm(step);
    render();
  }

  app.addEventListener("click", function (e) {
    var t = e.target.closest("button, [data-overlay]");
    if (!t) return;
    var act = t.getAttribute("data-act");
    var pick = t.getAttribute("data-pick");
    var jump = t.getAttribute("data-jump");
    var detail = t.getAttribute("data-detail");
    var pickMod = t.getAttribute("data-pick-mod");
    var goStep = t.getAttribute("data-go-step");
    var goWarmup = t.getAttribute("data-go-warmup");
    if (t.hasAttribute("data-overlay") && t === e.target) {
      overlay = null;
      render();
      return;
    }
    if (pick) {
      onPick(pick, t.getAttribute("data-val"));
      return;
    }
    if (jump) {
      var el = document.getElementById("mod-" + jump);
      var nav = document.querySelector(".index");
      if (el) {
        var offset = (nav ? nav.getBoundingClientRect().height : 0) + 8;
        var y = el.getBoundingClientRect().top + window.pageYOffset - offset;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      }
      return;
    }
    if (pickMod) {
      overlay = { kind: "pick-step", moduleId: pickMod };
      render();
      return;
    }
    if (goStep) {
      leaveAndGo(goStep);
      return;
    }
    if (goWarmup) {
      go("#/warmup/" + goWarmup);
      return;
    }
    if (detail) {
      overlay = { kind: "detail", stepId: detail };
      render();
      return;
    }
    if (act === "viz-replay") {
      var btn = e.target.closest(".viz-board");
      if (btn && Viz) {
        var stage = btn.querySelector(".viz-stage") || btn.querySelector("svg");
        Viz.play(stage, btn.getAttribute("data-clip"));
      }
      return;
    }
    if (act === "home") go("#/");
    else if (act === "guide") go("#/guide");
    else if (act === "detail") {
      overlay = { kind: "detail", stepId: currentBeginnerStep().id };
      render();
    } else if (act === "start-b") {
      lastEval = null;
      if (state.beginner && currentBeginnerStep()) {
        resetForm(currentBeginnerStep());
        go("#/beginner/" + currentBeginnerStep().id);
      } else {
        Store.startBeginner(state);
        resetForm(currentBeginnerStep());
        go("#/beginner/" + state.beginner.route[0]);
      }
    } else if (act === "restart-b") {
      confirm(
        {
          title: "重新开始初学",
          body: "重新开始 = 放弃本次进度和本次已交成果。已完成的总览会留下。",
          ok: "确认放弃",
        },
        function () {
          Store.restartBeginner(state);
          lastEval = null;
          overlay = null;
          go("#/");
        }
      );
    } else if (act === "start-w") go("#/warmup/" + C.MODULES[0].id);
    else if (act === "export") downloadBackup();
    else if (act === "import") document.getElementById("import-file").click();
    else if (act === "trend-out") {
      var outIdx = S.TREND_SCALES.indexOf(trendScale);
      if (outIdx > 0) trendScale = S.TREND_SCALES[outIdx - 1];
      render();
    } else if (act === "trend-in") {
      var inIdx = S.TREND_SCALES.indexOf(trendScale);
      if (inIdx >= 0 && inIdx < S.TREND_SCALES.length - 1) trendScale = S.TREND_SCALES[inIdx + 1];
      render();
    } else if (act === "radar-latest") {
      radarMode = "latest";
      radarPlayDone = false;
      stopRadarPlay();
      render();
    } else if (act === "radar-play") {
      radarMode = "play";
      radarPlayDone = false;
      stopRadarPlay();
      render();
    }
    else if (act === "submit") doSubmit();
    else if (act === "next-b") {
      overlay = { kind: "next-gate" };
      render();
    } else if (act === "finish-b" || act === "go-finish") {
      confirm(
        {
          title: "完成本次初学",
          body: "会记入总览。填齐的会先记下。没填的关不记分。",
          ok: "完成初学",
          okClass: "primary",
        },
        function () {
          leaveAndFinish();
        }
      );
    } else if (act === "next-w") {
      var i = warmupIndex(parseHash().blockId);
      go("#/warmup/" + C.MODULES[i + 1].id);
    } else if (act === "finish-w") go("#/");
    else if (act === "history") {
      overlay = { kind: "history", stepId: currentBeginnerStep().id };
      render();
    } else if (act === "cancel") {
      overlay = null;
      render();
    } else if (act === "ok" && overlay && overlay.fn) overlay.fn();
  });

  app.addEventListener("change", function (e) {
    if (e.target.id !== "import-file") return;
    var file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      confirm(
        { title: "导入恢复", body: "导入会覆盖本机当前全部记录和进行中的进度。", ok: "覆盖导入" },
        function () {
          try {
            state = Store.importJson(String(reader.result));
            lastEval = null;
            overlay = null;
            go("#/");
          } catch (err) {
            overlay = null;
            render();
            alert("备份文件无效，没有改本地记录。");
          }
        }
      );
    };
    reader.readAsText(file, "utf-8");
  });

  window.addEventListener("hashchange", function () {
    var route = parseHash();
    if (route.page === "beginner") {
      var prev = currentBeginnerStep();
      lastEval = null;
      ensureBeginner();
      var now = currentBeginnerStep();
      if (!prev || !now || prev.id !== now.id) resetForm(now);
    }
    render();
  });

  var boot = parseHash();
  if (boot.page === "beginner") {
    ensureBeginner();
    resetForm(currentBeginnerStep());
  }
  render();
})();
