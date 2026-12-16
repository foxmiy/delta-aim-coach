(function (root) {
  var raf = 0;
  var playing = null;
  var app = null;
  var W = 400;
  var H = 260;
  var HEAD_M = 0.3;
  var PEEK_M = 0.28;
  var JUMP_S = 0.6;
  var JUMP_B = 1.0;

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function clamp01(t) {
    if (t < 0) return 0;
    if (t > 1) return 1;
    return t;
  }
  function ease(t) {
    t = clamp01(t);
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
  function esc(s) {
    return String(s || "").replace(/</g, "&lt;");
  }
  function dist(ax, ay, bx, by) {
    var dx = bx - ax;
    var dy = by - ay;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function angNorm(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  function lerpAng(a, b, t) {
    return a + angNorm(b - a) * t;
  }

  function coverBlocks(c, pose) {
    if (c.type === "fence") return false;
    if (c.type === "crate-low" || c.type === "door-low") {
      return pose === "crouch" || pose === "prone";
    }
    return true;
  }

  function segHit(ox, oy, dx, dy, ax, ay, bx, by) {
    var ex = bx - ax;
    var ey = by - ay;
    var den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-6) return null;
    var t = ((ax - ox) * ey - (ay - oy) * ex) / den;
    var u = ((ax - ox) * dy - (ay - oy) * dx) / den;
    if (t > 1.5 && u >= 0 && u <= 1) return t;
    return null;
  }

  function rayAABB(ox, oy, dx, dy, b) {
    var tmin = 0;
    var tmax = 1e6;
    if (Math.abs(dx) < 1e-8) {
      if (ox < b.x || ox > b.x + b.w) return null;
    } else {
      var tx1 = (b.x - ox) / dx;
      var tx2 = (b.x + b.w - ox) / dx;
      tmin = Math.max(tmin, Math.min(tx1, tx2));
      tmax = Math.min(tmax, Math.max(tx1, tx2));
    }
    if (Math.abs(dy) < 1e-8) {
      if (oy < b.y || oy > b.y + b.h) return null;
    } else {
      var ty1 = (b.y - oy) / dy;
      var ty2 = (b.y + b.h - oy) / dy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));
    }
    if (tmax < tmin) return null;
    if (tmin > 1.5) return tmin;
    return null;
  }

  function doorHit(ox, oy, dx, dy, d) {
    var x2 = d.hx + Math.cos(d.ang) * d.len;
    var y2 = d.hy + Math.sin(d.ang) * d.len;
    return segHit(ox, oy, dx, dy, d.hx, d.hy, x2, y2);
  }

  function clipLen(ox, oy, ang, maxLen, covers, pose) {
    var dx = Math.cos(ang);
    var dy = Math.sin(ang);
    var hit = maxLen;
    var i;
    for (i = 0; i < (covers || []).length; i++) {
      var c = covers[i];
      if (!coverBlocks(c, pose)) continue;
      var t = c.type.indexOf("door") === 0 ? doorHit(ox, oy, dx, dy, c) : rayAABB(ox, oy, dx, dy, c);
      if (t != null && t < hit) hit = t;
    }
    return hit;
  }

  function fovPts(ox, oy, ang, maxLen, covers, pose) {
    var spread = 0.26;
    var pts = [{ x: ox, y: oy }];
    var n = 16;
    var i;
    for (i = 0; i <= n; i++) {
      var a = ang - spread + (spread * 2 * i) / n;
      var len = clipLen(ox, oy, a, maxLen, covers, pose);
      pts.push({ x: ox + Math.cos(a) * len, y: oy + Math.sin(a) * len });
    }
    return pts;
  }

  function leanSide(who, aimAng, pk) {
    if (!pk) return { x: who.x, y: who.y };
    var mag = PEEK_M * who.scale * pk;
    var lx = Math.sin(aimAng);
    var ly = -Math.cos(aimAng);
    return { x: who.x + lx * mag, y: who.y + ly * mag };
  }

  function doorPoly(d) {
    var thick = d.low ? 2.2 : 3.5;
    var fx = Math.cos(d.ang);
    var fy = Math.sin(d.ang);
    var px = -fy * thick;
    var py = fx * thick;
    var x2 = d.hx + fx * d.len;
    var y2 = d.hy + fy * d.len;
    return [
      { x: d.hx + px, y: d.hy + py },
      { x: x2 + px, y: y2 + py },
      { x: x2 - px, y: y2 - py },
      { x: d.hx - px, y: d.hy - py },
    ];
  }

  function toPx(m, scale, origin, pad) {
    return (m - origin) * scale + pad;
  }

  function meterCovers(list, scale, ox, oy, padX, padY) {
    return list.map(function (c) {
      if (c.type.indexOf("door") === 0) {
        return {
          type: c.type,
          hx: toPx(c.hx, scale, ox, padX),
          hy: toPx(c.hy, scale, oy, padY),
          len: c.len * scale,
          ang: c.ang,
          low: c.type === "door-low",
        };
      }
      return {
        type: c.type,
        x: toPx(c.x, scale, ox, padX),
        y: toPx(c.y, scale, oy, padY),
        w: c.w * scale,
        h: c.h * scale,
      };
    });
  }

  function copyPos(p) {
    return { x: p.x, y: p.y, view: p.view, pose: p.pose, peek: p.peek, sprint: p.sprint };
  }

  function compile(start, steps) {
    var cur = copyPos(start);
    cur.pose = start.pose || "stand";
    cur.peek = start.peek || 0;
    cur.sprint = false;
    var t = 0;
    var beats = [];
    var i;
    for (i = 0; i < steps.length; i++) {
      var s = steps[i];
      var b = {
        act: s.act,
        t0: t,
        t1: t + s.dur,
        from: copyPos(cur),
        label: s.label || "",
        attn: s.attn || null,
      };
      if (s.act === "turn") {
        b.toView = s.toView != null ? s.toView : Math.atan2(s.look.y - cur.y, s.look.x - cur.x);
        cur.view = b.toView;
      } else if (s.act === "go") {
        b.to = { x: s.x, y: s.y };
        b.sprint = !!s.sprint && cur.pose !== "prone";
        cur.x = s.x;
        cur.y = s.y;
        cur.sprint = b.sprint;
        if (cur.pose !== "prone") cur.pose = "stand";
      } else if (s.act === "jump") {
        var jd = s.kind === "big" ? JUMP_B : JUMP_S;
        b.kind = s.kind || "small";
        b.to = { x: cur.x + Math.cos(cur.view) * jd, y: cur.y + Math.sin(cur.view) * jd };
        cur.x = b.to.x;
        cur.y = b.to.y;
        cur.pose = "stand";
        cur.sprint = false;
      } else if (s.act === "peek") {
        b.peekTo = s.side === "right" ? -1 : 1;
        cur.peek = b.peekTo;
      } else if (s.act === "unpeek") {
        b.peekTo = 0;
        cur.peek = 0;
      } else if (s.act === "pose") {
        b.pose = s.pose;
        cur.pose = s.pose;
        cur.sprint = false;
        if (s.pose !== "stand") cur.peek = 0;
      } else if (s.act === "wait") {
        b.peekTo = cur.peek;
      }
      t = b.t1;
      beats.push(b);
    }
    return { beats: beats, total: Math.max(t, 1) };
  }

  function sample(start, compiled, t01) {
    var t = clamp01(t01) * compiled.total;
    var st = copyPos(start);
    st.pose = start.pose || "stand";
    st.peek = start.peek || 0;
    st.sprint = false;
    st.hop = 0;
    st.label = start.label || "";
    st.attn = start.attn || null;
    var i;
    for (i = 0; i < compiled.beats.length; i++) {
      var b = compiled.beats[i];
      if (t < b.t0) break;
      var u = t >= b.t1 ? 1 : (t - b.t0) / Math.max(0.001, b.t1 - b.t0);
      u = ease(u);
      if (b.label) st.label = b.label;
      if (b.attn) st.attn = b.attn;
      if (b.act === "turn") {
        st.view = lerpAng(b.from.view, b.toView, u);
      } else if (b.act === "go") {
        st.x = lerp(b.from.x, b.to.x, u);
        st.y = lerp(b.from.y, b.to.y, u);
        st.sprint = b.sprint;
        st.pose = b.from.pose === "prone" ? "prone" : "stand";
      } else if (b.act === "jump") {
        st.x = lerp(b.from.x, b.to.x, u);
        st.y = lerp(b.from.y, b.to.y, u);
        st.pose = "jump";
        st.hop = Math.sin(clamp01((t - b.t0) / Math.max(0.001, b.t1 - b.t0)) * Math.PI);
        st.sprint = false;
      } else if (b.act === "peek" || b.act === "unpeek") {
        st.peek = lerp(b.from.peek, b.peekTo, u);
      } else if (b.act === "pose") {
        st.pose = u > 0.35 ? b.pose : b.from.pose;
        st.peek = 0;
      }
      if (t < b.t1) break;
      if (b.act === "jump" && u >= 1) {
        st.pose = "stand";
        st.hop = 0;
      }
      if (b.act === "go" && u >= 1) st.sprint = false;
    }
    return st;
  }

  function nearMap() {
    return {
      kind: "near",
      mapW: 11,
      mapH: 6.6,
      covers: [
        { type: "wall", x: 0.2, y: 0.2, w: 4.7, h: 0.32 },
        { type: "wall", x: 6.1, y: 0.2, w: 4.7, h: 0.32 },
        { type: "wall", x: 0.2, y: 0.2, w: 0.32, h: 6.1 },
        { type: "door", hx: 4.9, hy: 0.36, len: 0.7, ang: 1.05 },
        { type: "door-low", hx: 6.15, hy: 0.36, len: 0.45, ang: 0.35 },
        { type: "crate", x: 2.35, y: 3.05, w: 1.45, h: 1.15 },
        { type: "crate", x: 7.7, y: 1.55, w: 1.35, h: 1.05 },
        { type: "crate-low", x: 5.05, y: 4.45, w: 1.05, h: 0.85 },
        { type: "fence", x: 0.7, y: 5.85, w: 2.5, h: 0.28 },
      ],
      you: { x: 1.7, y: 3.32, view: -0.9 },
      enemy: { x: 9.45, y: 1.5, view: 3.0 },
      door: { x: 5.55, y: 0.42 },
    };
  }

  function farMap() {
    var m = nearMap();
    m.kind = "far";
    m.mapW = 16.5;
    m.mapH = 9.2;
    m.covers = m.covers.concat([{ type: "crate", x: 12.2, y: 4.8, w: 1.4, h: 1.2 }]);
    m.you = { x: 1.7, y: 3.32, view: -0.9 };
    m.enemy = { x: 14.35, y: 1.55, view: 3.1 };
    return m;
  }

  function attnPt(map, key, you, enemy) {
    if (key === "door") return map.door;
    if (key === "enemy") return { x: enemy.x, y: enemy.y };
    if (key === "low") return { x: 5.5, y: 4.8 };
    if (key === "next") return { x: 8.2, y: 4.9 };
    return map.door;
  }

  function clipSteps(clip, map) {
    var y0 = map.you;
    var en = map.enemy;
    var door = map.door;
    if (clip === "stand-crouch") {
      return [
        { act: "wait", dur: 0.3, label: "站着探点", attn: "door" },
        { act: "turn", dur: 0.5, look: door, label: "站着探点", attn: "door" },
        { act: "peek", dur: 0.7, side: "left", label: "站着探点", attn: "door" },
        { act: "unpeek", dur: 0.4, label: "站着探点" },
        { act: "turn", dur: 0.55, look: { x: 5.78, y: 5.5 }, label: "换到另一沿" },
        { act: "go", dur: 1.3, x: 5.78, y: 5.55, sprint: true, label: "换到另一沿", attn: "low" },
        { act: "pose", dur: 0.45, pose: "crouch", label: "蹲下闪身枪", attn: "enemy" },
        { act: "turn", dur: 0.5, look: en, label: "蹲下闪身枪", attn: "enemy" },
        { act: "wait", dur: 0.55, label: "蹲下闪身枪", attn: "enemy" },
        { act: "peek", dur: 0.8, side: "right", label: "蹲下闪身枪", attn: "enemy" },
      ];
    }
    if (clip === "move-kit") {
      return [
        { act: "wait", dur: 0.35, label: "近距离大跳", attn: "enemy" },
        { act: "turn", dur: 0.55, look: { x: y0.x + 2, y: 5.5 }, label: "近距离大跳" },
        { act: "go", dur: 0.5, x: y0.x + 0.4, y: 5.5, sprint: true, label: "近距离大跳" },
        { act: "jump", dur: 0.9, kind: "big", label: "近距离大跳", attn: "enemy" },
        { act: "pose", dur: 0.4, pose: "prone", label: "游龙步过点", attn: "enemy" },
        { act: "go", dur: 1.6, x: 6.4, y: 5.55, label: "游龙步过点" },
        { act: "pose", dur: 0.35, pose: "stand", label: "小碎步接近", attn: "low" },
        { act: "turn", dur: 0.45, look: y0, label: "小碎步接近" },
        { act: "go", dur: 1.1, x: y0.x, y: y0.y, sprint: true, label: "小碎步接近" },
      ];
    }
    if (clip === "combo-entry") {
      return [
        { act: "wait", dur: 0.7, label: "进门先停", attn: "door" },
        { act: "turn", dur: 0.5, look: door, label: "进门先停", attn: "door" },
        { act: "go", dur: 0.8, x: y0.x, y: y0.y, sprint: true, label: "近角先清", attn: "door" },
        { act: "peek", dur: 0.7, side: "left", label: "近角先清", attn: "door" },
        { act: "unpeek", dur: 0.35, label: "近角先清" },
        { act: "turn", dur: 0.5, look: { x: 6.5, y: 5.3 }, label: "打完换洞", attn: "next" },
        { act: "go", dur: 1.4, x: 6.8, y: 5.4, sprint: true, label: "打完换洞", attn: "next" },
      ];
    }
    if (clip === "combo-loop" || clip === "live-nest") {
      return [
        { act: "wait", dur: 0.3, label: "小碎步接近", attn: "low" },
        { act: "turn", dur: 0.45, look: y0, label: "小碎步接近" },
        { act: "go", dur: 0.7, x: y0.x, y: y0.y, sprint: true, label: "小碎步接近" },
        { act: "turn", dur: 0.45, look: door, label: "红线探点", attn: "door" },
        { act: "peek", dur: 0.65, side: "left", label: "红线探点", attn: "door" },
        { act: "unpeek", dur: 0.3, label: "红线探点" },
        { act: "turn", dur: 0.5, look: { x: y0.x + 0.4, y: y0.y + 2.2 }, label: "大跳切点", attn: "enemy" },
        { act: "go", dur: 0.4, x: y0.x, y: y0.y + 0.35, sprint: true, label: "大跳切点" },
        { act: "jump", dur: 0.85, kind: "big", label: "大跳切点", attn: "enemy" },
        { act: "pose", dur: 0.4, pose: "crouch", label: "落地收身", attn: "enemy" },
        { act: "pose", dur: 0.3, pose: "stand", label: "打完换点", attn: "next" },
        { act: "turn", dur: 0.45, look: { x: 7.2, y: 5.3 }, label: "打完换点" },
        { act: "go", dur: 1.1, x: 7.4, y: 5.35, sprint: true, label: "打完换点", attn: "next" },
      ];
    }
    return [
      { act: "wait", dur: 0.4, label: "蓝线禁止", attn: "door" },
      { act: "go", dur: 0.25, x: 2.15, y: y0.y, label: "蓝线禁止", attn: "door" },
      { act: "go", dur: 0.3, x: y0.x, y: y0.y, label: "连续探头回拉", attn: "door" },
      { act: "turn", dur: 0.4, look: door, label: "连续探头回拉", attn: "door" },
      { act: "peek", dur: 0.45, side: "left", label: "连续探头回拉", attn: "door" },
      { act: "unpeek", dur: 0.3, label: "连续探头回拉", attn: "door" },
      { act: "peek", dur: 0.4, side: "left", label: "连续探头回拉", attn: "door" },
      { act: "unpeek", dur: 0.25, label: "连续探头回拉" },
      { act: "turn", dur: 0.4, look: { x: y0.x, y: y0.y + 1.2 }, label: "小跳回拉探点", attn: "door" },
      { act: "jump", dur: 0.7, kind: "small", label: "小跳回拉探点", attn: "door" },
      { act: "turn", dur: 0.35, look: y0, label: "小跳回拉探点" },
      { act: "go", dur: 0.45, x: y0.x, y: y0.y, label: "小跳回拉探点" },
      { act: "turn", dur: 0.45, look: en, label: "闪身枪", attn: "enemy" },
      { act: "peek", dur: 0.8, side: "left", label: "闪身枪", attn: "enemy" },
      { act: "wait", dur: 1.2, label: "闪身枪", attn: "enemy" },
    ];
  }

  function poseTag(st) {
    var bits = [];
    if (st.pose === "jump") bits.push("跳");
    else if (st.pose === "prone") bits.push("趴");
    else if (st.pose === "crouch") bits.push("蹲");
    if (st.sprint) bits.push("跑");
    if (Math.abs(st.peek) > 0.35) bits.push("歪");
    return bits.join("");
  }

  function sceneAt(clip, t) {
    t = clamp01(t);
    var far = clip === "live-nest";
    var map = far ? farMap() : nearMap();
    var scale = Math.min((W - 36) / map.mapW, (H - 48) / map.mapH);
    var padX = 18;
    var padY = 30;
    var ox = 0;
    var oy = 0;
    var covers = meterCovers(map.covers, scale, ox, oy, padX, padY);
    var start = {
      x: map.you.x,
      y: map.you.y,
      view: map.you.view,
      pose: "stand",
      peek: 0,
      label: "",
      attn: "door",
    };
    var compiled = compile(start, clipSteps(clip, map));
    var st = sample(start, compiled, t);
    var en = {
      x: map.enemy.x,
      y: map.enemy.y,
      view: Math.atan2(st.y - map.enemy.y, st.x - map.enemy.x),
      pose: "stand",
      peek: 0.7,
      scale: scale,
    };
    var you = {
      x: toPx(st.x, scale, ox, padX),
      y: toPx(st.y, scale, oy, padY),
      pose: st.pose,
      peek: Math.abs(st.peek),
      peekSign: st.peek,
      sprint: st.sprint,
      hop: st.hop || 0,
      tag: poseTag(st),
      scale: scale,
      xm: st.x,
      ym: st.y,
    };
    var enemy = {
      x: toPx(en.x, scale, ox, padX),
      y: toPx(en.y, scale, oy, padY),
      pose: "stand",
      peek: 0.7,
      peekSign: 1,
      tag: "歪",
      scale: scale,
      hop: 0,
    };
    var lookM = attnPt(map, st.attn || "door", st, en);
    if (st.label === "闪身枪" || st.label === "蹲下闪身枪" || st.label === "大跳切点") {
      lookM = { x: en.x, y: en.y };
    }
    var youAim = st.view;
    var eye = leanSide(you, youAim, you.peekSign || you.peek);
    var enAim = en.view;
    var enEye = leanSide(enemy, enAim, enemy.peekSign || enemy.peek);
    var look = { x: toPx(lookM.x, scale, ox, padX), y: toPx(lookM.y, scale, oy, padY) };
    var vision = 7.5 * scale;
    var youMid = clipLen(eye.x, eye.y, youAim, vision, covers, you.pose);
    var blockHint =
      (st.label === "蹲下闪身枪" && you.peek < 0.45) || (st.label === "落地收身" && youMid < vision - 8);
    return {
      label: st.label || "",
      covers: covers,
      you: you,
      enemy: enemy,
      eye: eye,
      enEye: enEye,
      look: look,
      youAim: youAim,
      enAim: enAim,
      youLen: vision,
      enLen: vision,
      youMid: youMid,
      flash: st.label === "大跳切点" && you.pose === "jump" && you.hop > 0.45,
      blockHint: blockHint && youMid < vision - 4,
      scale: scale,
      duration: compiled.total,
    };
  }

  function ptsStr(pts) {
    return pts
      .map(function (p) {
        return p.x.toFixed(1) + "," + p.y.toFixed(1);
      })
      .join(" ");
  }
  function svgCircle(x, y, r, fill) {
    return (
      '<circle cx="' +
      x.toFixed(1) +
      '" cy="' +
      y.toFixed(1) +
      '" r="' +
      r +
      '" fill="' +
      fill +
      '" stroke="#2a241c" stroke-width="1.3"/>'
    );
  }
  function svgEllipse(x, y, rx, ry, ang, fill) {
    var deg = (ang * 180) / Math.PI;
    return (
      '<ellipse cx="' +
      x.toFixed(1) +
      '" cy="' +
      y.toFixed(1) +
      '" rx="' +
      rx +
      '" ry="' +
      ry +
      '" transform="rotate(' +
      deg.toFixed(1) +
      " " +
      x.toFixed(1) +
      " " +
      y.toFixed(1) +
      ')" fill="' +
      fill +
      '" stroke="#2a241c" stroke-width="1.3"/>'
    );
  }

  function svgCover(c) {
    if (c.type === "wall") {
      return (
        '<rect x="' +
        c.x +
        '" y="' +
        c.y +
        '" width="' +
        c.w +
        '" height="' +
        c.h +
        '" fill="#7a8b9a" stroke="#4a5a68" stroke-width="1.2"/>'
      );
    }
    if (c.type === "crate" || c.type === "crate-low") {
      var fill = c.type === "crate-low" ? "#d5e0ec" : "#c5d4e6";
      return (
        '<rect x="' +
        c.x +
        '" y="' +
        c.y +
        '" width="' +
        c.w +
        '" height="' +
        c.h +
        '" fill="' +
        fill +
        '" stroke="#4d6a84" stroke-width="1.5"/>' +
        '<rect x="' +
        (c.x + 5) +
        '" y="' +
        (c.y + 5) +
        '" width="' +
        Math.max(2, c.w - 10) +
        '" height="' +
        Math.max(2, c.h - 10) +
        '" fill="none" stroke="#8aa0b5" stroke-width="1.1"/>'
      );
    }
    if (c.type === "fence") {
      var html =
        '<line x1="' +
        c.x +
        '" y1="' +
        (c.y + 2) +
        '" x2="' +
        (c.x + c.w) +
        '" y2="' +
        (c.y + 2) +
        '" stroke="#6b5420" stroke-width="2"/>' +
        '<line x1="' +
        c.x +
        '" y1="' +
        (c.y + c.h - 2) +
        '" x2="' +
        (c.x + c.w) +
        '" y2="' +
        (c.y + c.h - 2) +
        '" stroke="#6b5420" stroke-width="2"/>';
      var i;
      for (i = 0; i < 7; i++) {
        if (i % 2 === 1) continue;
        var x = c.x + 3 + ((c.w - 6) * i) / 6;
        html +=
          '<line x1="' +
          x.toFixed(1) +
          '" y1="' +
          c.y +
          '" x2="' +
          x.toFixed(1) +
          '" y2="' +
          (c.y + c.h) +
          '" stroke="#6b5420" stroke-width="1.7"/>';
      }
      return html;
    }
    var p = doorPoly(c);
    return (
      '<polygon points="' +
      ptsStr(p) +
      '" fill="' +
      (c.low ? "#b7c2cc" : "#9aa8b5") +
      '" stroke="#4a5a68" stroke-width="1.2"/>'
    );
  }

  function headR(scale) {
    return Math.max(5, (HEAD_M * scale) / 2);
  }

  function svgOp(x, y, ang, pose, fill, hop, scale) {
    var r = headR(scale);
    var fx = Math.cos(ang);
    var fy = Math.sin(ang);
    var px = -fy;
    var py = fx;
    var lift = pose === "jump" ? 5 + 6 * (hop || 0) : 0;
    var html =
      '<ellipse cx="' +
      x.toFixed(1) +
      '" cy="' +
      (y + 5 + lift * 0.3).toFixed(1) +
      '" rx="' +
      (lift ? r * 1.3 : r * 1.15) +
      '" ry="' +
      (lift ? 4 : 3.5) +
      '" fill="#b7aa96" opacity="0.42"/>';
    y = y - lift;
    if (pose === "jump" || pose === "stand") {
      html += svgCircle(x, y, r, fill);
    } else if (pose === "crouch") {
      html += svgEllipse(x, y, r * 1.15, r * 0.45, ang, fill);
      html += svgCircle(x + fx * r * 1.1, y + fy * r * 1.1, r * 0.78, fill);
    } else {
      html += svgEllipse(x - fx * r * 1.3 + px * r * 0.55, y - fy * r * 1.3 + py * r * 0.55, r * 0.65, r * 0.28, ang, fill);
      html += svgEllipse(x - fx * r * 1.3 - px * r * 0.55, y - fy * r * 1.3 - py * r * 0.55, r * 0.65, r * 0.28, ang, fill);
      html += svgEllipse(x, y, r * 1.25, r * 0.48, ang, fill);
      html += svgCircle(x + fx * r * 1.2, y + fy * r * 1.2, r * 0.7, fill);
    }
    return html;
  }

  function svgFan(pts, color, alpha) {
    return (
      '<polygon points="' +
      ptsStr(pts) +
      '" fill="' +
      color +
      '" fill-opacity="' +
      alpha +
      '" stroke="' +
      color +
      '" stroke-opacity="0.5" stroke-width="1"/>'
    );
  }

  function svgSight(ox, oy, ang, len, blocked) {
    var x2 = ox + Math.cos(ang) * len;
    var y2 = oy + Math.sin(ang) * len;
    var html =
      '<line x1="' +
      ox.toFixed(1) +
      '" y1="' +
      oy.toFixed(1) +
      '" x2="' +
      x2.toFixed(1) +
      '" y2="' +
      y2.toFixed(1) +
      '" stroke="#c2410c" stroke-width="2" stroke-linecap="round"/>' +
      '<circle cx="' +
      x2.toFixed(1) +
      '" cy="' +
      y2.toFixed(1) +
      '" r="2.6" fill="#c2410c"/>';
    if (blocked) {
      html +=
        '<rect x="' +
        (x2 - 22).toFixed(1) +
        '" y="' +
        (y2 - 18).toFixed(1) +
        '" width="44" height="14" rx="3" fill="#fbf7ee" stroke="#d97706"/>';
      html +=
        '<text x="' +
        x2.toFixed(1) +
        '" y="' +
        (y2 - 8).toFixed(1) +
        '" text-anchor="middle" fill="#9a5b10" font-size="10">挡住了</text>';
    }
    return html;
  }

  function svgAttn(from, to) {
    if (!from || !to) return "";
    return (
      '<line x1="' +
      from.x.toFixed(1) +
      '" y1="' +
      from.y.toFixed(1) +
      '" x2="' +
      to.x.toFixed(1) +
      '" y2="' +
      to.y.toFixed(1) +
      '" stroke="#5c5348" stroke-width="1.5" stroke-dasharray="5 4" opacity="0.85"/>' +
      '<circle cx="' +
      to.x.toFixed(1) +
      '" cy="' +
      to.y.toFixed(1) +
      '" r="4.5" fill="none" stroke="#5c5348" stroke-width="1.3" stroke-dasharray="3 2"/>'
    );
  }

  function svgLeanHead(body, eye, fill, r) {
    if (!eye) return "";
    return (
      '<circle cx="' +
      eye.x.toFixed(1) +
      '" cy="' +
      eye.y.toFixed(1) +
      '" r="' +
      r +
      '" fill="none" stroke="' +
      fill +
      '" stroke-width="2" stroke-dasharray="3.5 2.5"/>'
    );
  }

  function svgTag(x, y, tag, r) {
    if (!tag) return "";
    return (
      '<text x="' +
      x.toFixed(1) +
      '" y="' +
      (y - r - 5).toFixed(1) +
      '" text-anchor="middle" fill="#3d3830" font-size="11" font-weight="700">' +
      tag +
      "</text>"
    );
  }

  function drawSvg(sc) {
    var eye = sc.eye || sc.you;
    var enEye = sc.enEye || sc.enemy;
    var r = headR(sc.scale);
    var youPts = fovPts(eye.x, eye.y, sc.youAim, sc.youLen, sc.covers, sc.you.pose);
    var enPts = fovPts(enEye.x, enEye.y, sc.enAim, sc.enLen, sc.covers, sc.enemy.pose);
    var html = '<rect width="' + W + '" height="' + H + '" fill="#f7f3ea"/>';
    html +=
      '<ellipse cx="' +
      W / 2 +
      '" cy="' +
      (H * 0.62).toFixed(0) +
      '" rx="' +
      (W * 0.44).toFixed(0) +
      '" ry="70" fill="#eadfcf"/>';
    html +=
      '<text x="' +
      W / 2 +
      '" y="16" text-anchor="middle" fill="#6d6458" font-size="12">' +
      esc(sc.label) +
      "</text>";
    html += svgFan(youPts, sc.flash ? "#e2b93d" : "#1c6b45", sc.flash ? 0.4 : 0.2);
    html += svgFan(enPts, "#c45c4a", 0.13);
    html += svgAttn(eye, sc.look);
    var i;
    for (i = 0; i < sc.covers.length; i++) html += svgCover(sc.covers[i]);
    html += svgSight(eye.x, eye.y, sc.youAim, sc.youMid, sc.blockHint);
    html += svgOp(sc.enemy.x, sc.enemy.y, sc.enAim, sc.enemy.pose, "#c45c4a", 0, sc.scale);
    html += svgOp(sc.you.x, sc.you.y, sc.youAim, sc.you.pose, "#2f7a52", sc.you.hop, sc.scale);
    if (sc.you.peek > 0.12) html += svgLeanHead(sc.you, eye, "#2f7a52", r);
    if (sc.enemy.peek > 0.12) html += svgLeanHead(sc.enemy, enEye, "#c45c4a", r);
    html += svgTag(sc.you.x, sc.you.y - (sc.you.pose === "jump" ? 6 : 0), sc.you.tag, r);
    html += svgTag(sc.enemy.x, sc.enemy.y, sc.enemy.tag, r);
    return html;
  }

  function still(clip, frozen) {
    return (
      '<svg class="viz-svg" viewBox="0 0 ' +
      W +
      " " +
      H +
      '" role="img">' +
      drawSvg(sceneAt(clip, frozen == null ? 0.92 : frozen)) +
      "</svg>"
    );
  }

  function dashLine(g, x1, y1, x2, y2, color, width) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1) return;
    var ux = dx / len;
    var uy = dy / len;
    var dash = 4;
    var gap = 3;
    var s = 0;
    g.lineStyle(width || 1.3, color == null ? 0x6d6458 : color, color == null ? 0.55 : 1);
    while (s < len) {
      var e = Math.min(len, s + dash);
      g.moveTo(x1 + ux * s, y1 + uy * s);
      g.lineTo(x1 + ux * e, y1 + uy * e);
      s += dash + gap;
    }
  }

  function dashCircle(g, x, y, r, color) {
    var n = 18;
    var i;
    g.lineStyle(2, color, 1);
    for (i = 0; i < n; i++) {
      if (i % 2) continue;
      var a0 = (i / n) * Math.PI * 2;
      var a1 = ((i + 1) / n) * Math.PI * 2;
      g.moveTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r);
      g.lineTo(x + Math.cos(a1) * r, y + Math.sin(a1) * r);
    }
  }

  function pixiCover(g, c) {
    var i;
    if (c.type === "wall") {
      g.beginFill(0x7a8b9a);
      g.lineStyle(1.2, 0x4a5a68);
      g.drawRect(c.x, c.y, c.w, c.h);
      g.endFill();
      return;
    }
    if (c.type === "crate" || c.type === "crate-low") {
      g.beginFill(c.type === "crate-low" ? 0xd5e0ec : 0xc5d4e6);
      g.lineStyle(1.5, 0x4d6a84);
      g.drawRect(c.x, c.y, c.w, c.h);
      g.endFill();
      g.beginFill(0, 0);
      g.lineStyle(1.1, 0x8aa0b5);
      g.drawRect(c.x + 5, c.y + 5, Math.max(2, c.w - 10), Math.max(2, c.h - 10));
      g.endFill();
      return;
    }
    if (c.type === "fence") {
      g.lineStyle(2.2, 0x6b5420);
      g.moveTo(c.x, c.y + 2);
      g.lineTo(c.x + c.w, c.y + 2);
      g.moveTo(c.x, c.y + c.h - 2);
      g.lineTo(c.x + c.w, c.y + c.h - 2);
      for (i = 0; i < 7; i++) {
        if (i % 2 === 1) continue;
        var fx = c.x + 3 + ((c.w - 6) * i) / 6;
        g.moveTo(fx, c.y);
        g.lineTo(fx, c.y + c.h);
      }
      return;
    }
    var p = doorPoly(c);
    g.beginFill(c.low ? 0xb7c2cc : 0x9aa8b5);
    g.lineStyle(1.2, 0x4a5a68);
    g.drawPolygon([p[0].x, p[0].y, p[1].x, p[1].y, p[2].x, p[2].y, p[3].x, p[3].y]);
    g.endFill();
  }

  function pixiOp(g, x, y, ang, pose, fill, hop, scale) {
    var r = headR(scale);
    var jump = pose === "jump";
    var lift = jump ? 5 + 6 * (hop || 0) : 0;
    g.beginFill(0xb7aa96, 0.42);
    g.drawEllipse(x, y + 5 + lift * 0.3, lift ? r * 1.3 : r * 1.15, lift ? 4 : 3.5);
    g.endFill();
    y = y - lift;
    var fx = Math.cos(ang);
    var fy = Math.sin(ang);
    var px = -fy;
    var py = fx;
    g.beginFill(fill);
    g.lineStyle(1.3, 0x2a241c);
    if (pose === "stand" || pose === "jump") {
      g.drawCircle(x, y, r);
    } else if (pose === "crouch") {
      g.drawEllipse(x, y, r * 1.15, r * 0.45);
      g.drawCircle(x + fx * r * 1.1, y + fy * r * 1.1, r * 0.78);
    } else {
      g.drawEllipse(x - fx * r * 1.3 + px * r * 0.55, y - fy * r * 1.3 + py * r * 0.55, r * 0.65, r * 0.28);
      g.drawEllipse(x - fx * r * 1.3 - px * r * 0.55, y - fy * r * 1.3 - py * r * 0.55, r * 0.65, r * 0.28);
      g.drawEllipse(x, y, r * 1.25, r * 0.48);
      g.drawCircle(x + fx * r * 1.2, y + fy * r * 1.2, r * 0.7);
    }
    g.endFill();
  }

  function pixiFan(g, pts, color, alpha) {
    var flat = [];
    var i;
    for (i = 0; i < pts.length; i++) flat.push(pts[i].x, pts[i].y);
    g.beginFill(color, alpha);
    g.lineStyle(1, color, 0.5);
    g.drawPolygon(flat);
    g.endFill();
  }

  function pixiPaint(sc) {
    if (!app || !app._layers) return;
    var L = app._layers;
    var i;
    var r = headR(sc.scale);
    var eye = sc.eye || sc.you;
    var enEye = sc.enEye || sc.enemy;
    L.bg.clear();
    L.bg.beginFill(0xf7f3ea);
    L.bg.drawRect(0, 0, W, H);
    L.bg.beginFill(0xeadfcf);
    L.bg.drawEllipse(W / 2, H * 0.62, W * 0.44, 70);
    L.bg.endFill();
    L.fov.clear();
    pixiFan(
      L.fov,
      fovPts(eye.x, eye.y, sc.youAim, sc.youLen, sc.covers, sc.you.pose),
      sc.flash ? 0xe2b93d : 0x1c6b45,
      sc.flash ? 0.4 : 0.2
    );
    pixiFan(
      L.fov,
      fovPts(enEye.x, enEye.y, sc.enAim, sc.enLen, sc.covers, sc.enemy.pose),
      0xc45c4a,
      0.13
    );
    if (sc.look) {
      dashLine(L.fov, eye.x, eye.y, sc.look.x, sc.look.y, 0x5c5348, 1.5);
      L.fov.beginFill(0, 0);
      L.fov.lineStyle(1.3, 0x5c5348, 0.85);
      L.fov.drawCircle(sc.look.x, sc.look.y, 4.5);
      L.fov.endFill();
    }
    L.world.clear();
    for (i = 0; i < sc.covers.length; i++) pixiCover(L.world, sc.covers[i]);
    var yx2 = eye.x + Math.cos(sc.youAim) * sc.youMid;
    var yy2 = eye.y + Math.sin(sc.youAim) * sc.youMid;
    L.world.lineStyle(2, 0xc2410c, 1);
    L.world.moveTo(eye.x, eye.y);
    L.world.lineTo(yx2, yy2);
    L.world.beginFill(0xc2410c);
    L.world.drawCircle(yx2, yy2, 2.6);
    L.world.endFill();
    pixiOp(L.world, sc.enemy.x, sc.enemy.y, sc.enAim, sc.enemy.pose, 0xc45c4a, 0, sc.scale);
    pixiOp(L.world, sc.you.x, sc.you.y, sc.youAim, sc.you.pose, 0x2f7a52, sc.you.hop, sc.scale);
    if (sc.you.peek > 0.12) dashCircle(L.world, eye.x, eye.y, r, 0x2f7a52);
    if (sc.enemy.peek > 0.12) dashCircle(L.world, enEye.x, enEye.y, r, 0xc45c4a);
    L.caption.text = sc.label;
    L.youTag.text = sc.you.tag || "";
    L.youTag.x = sc.you.x;
    L.youTag.y = sc.you.y - r - 12 - (sc.you.pose === "jump" ? 6 : 0);
    L.enTag.text = sc.enemy.tag || "";
    L.enTag.x = sc.enemy.x;
    L.enTag.y = sc.enemy.y - r - 12;
    if (sc.blockHint) {
      L.hint.visible = true;
      L.hint.x = yx2;
      L.hint.y = yy2 - 10;
    } else {
      L.hint.visible = false;
    }
    app.render();
  }

  function destroyApp() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    playing = null;
    if (app) {
      try {
        app.destroy(true, { children: true });
      } catch (e) {}
      app = null;
    }
  }

  function makeText(size, fill) {
    var t = new root.PIXI.Text("", {
      fontSize: size,
      fill: fill,
      fontFamily: "system-ui,sans-serif",
      fontWeight: "700",
    });
    t.anchor.set(0.5, 1);
    return t;
  }

  function makeApp(host) {
    var PIXI = root.PIXI;
    if (!PIXI || !host) return null;
    destroyApp();
    host.innerHTML = "";
    var view = document.createElement("canvas");
    view.className = "viz-canvas";
    host.appendChild(view);
    var inst = new PIXI.Application({
      view: view,
      width: W,
      height: H,
      backgroundColor: 0xf7f3ea,
      antialias: true,
      resolution: Math.min(2, root.devicePixelRatio || 1),
      autoDensity: true,
    });
    inst.ticker.autoStart = false;
    inst.ticker.stop();
    var caption = new PIXI.Text("", {
      fontSize: 12,
      fill: 0x6d6458,
      fontFamily: "system-ui,sans-serif",
    });
    caption.anchor.set(0.5, 0);
    caption.x = W / 2;
    caption.y = 6;
    var hint = new PIXI.Text("挡住了", {
      fontSize: 11,
      fill: 0x9a5b10,
      fontFamily: "system-ui,sans-serif",
    });
    hint.anchor.set(0.5, 1);
    hint.visible = false;
    var L = {
      bg: new PIXI.Graphics(),
      fov: new PIXI.Graphics(),
      world: new PIXI.Graphics(),
      caption: caption,
      hint: hint,
      youTag: makeText(11, 0x3d3830),
      enTag: makeText(11, 0x3d3830),
    };
    inst.stage.addChild(L.bg, L.fov, L.world, caption, hint, L.youTag, L.enTag);
    inst._layers = L;
    app = inst;
    return inst;
  }

  function hostOf(el) {
    if (!el) return null;
    if (el.classList && el.classList.contains("viz-stage")) return el;
    return el.querySelector ? el.querySelector(".viz-stage") || el : el;
  }

  function board(spec, frozen) {
    if (!spec || !spec.clip) return "";
    var clip = spec.clip;
    var frozenOn = frozen != null;
    var t = frozenOn ? frozen : 0.92;
    var hint = frozenOn ? "查阅关键帧 · 点图播放" : "点图重播";
    return (
      '<button type="button" class="viz-board" data-act="viz-replay" data-clip="' +
      clip +
      (frozenOn ? '" data-frozen="1" data-t="' + t + '"' : '"') +
      ' aria-label="俯视示意图，点一下重播">' +
      '<div class="viz-stage">' +
      still(clip, t) +
      "</div>" +
      '<span class="viz-hint">' +
      hint +
      "</span></button>"
    );
  }

  function stop() {
    destroyApp();
  }

  function clipMs(clip) {
    var sc = sceneAt(clip, 0);
    return Math.max(8000, (sc.duration || 8) * 1100);
  }

  function paintClip(clip, t) {
    pixiPaint(sceneAt(clip, t));
  }

  function play(el, clip) {
    var host = hostOf(el);
    if (!clip || !host) return;
    var ms = clipMs(clip);
    if (!root.PIXI) {
      destroyApp();
      var start0 = 0;
      playing = clip;
      function tickSvg(now) {
        if (playing !== clip) return;
        if (!start0) start0 = now;
        var t = (now - start0) / ms;
        var svg = host.querySelector("svg");
        if (!svg) return;
        if (t >= 1) {
          svg.innerHTML = drawSvg(sceneAt(clip, 0.92));
          raf = 0;
          playing = null;
          return;
        }
        svg.innerHTML = drawSvg(sceneAt(clip, t));
        raf = requestAnimationFrame(tickSvg);
      }
      raf = requestAnimationFrame(tickSvg);
      return;
    }
    if (!makeApp(host)) return;
    playing = clip;
    var start = 0;
    function tick(now) {
      if (playing !== clip || !app) return;
      if (!start) start = now;
      var t = (now - start) / ms;
      if (t >= 1) {
        paintClip(clip, 0.92);
        raf = 0;
        playing = null;
        return;
      }
      paintClip(clip, t);
      raf = requestAnimationFrame(tick);
    }
    paintClip(clip, 0);
    raf = requestAnimationFrame(tick);
  }

  function mount() {
    if (typeof document === "undefined") return;
    var btns = document.querySelectorAll(".viz-board");
    if (!btns.length) return;
    var btn = btns[btns.length - 1];
    var host = btn.querySelector(".viz-stage");
    var clip = btn.getAttribute("data-clip");
    if (btn.getAttribute("data-frozen") === "1") {
      var t = parseFloat(btn.getAttribute("data-t") || "0.55");
      show(host, clip, t);
      return;
    }
    play(host, clip);
  }

  function show(el, clip, t) {
    var host = hostOf(el);
    if (!host || !clip) return;
    if (root.PIXI && makeApp(host)) paintClip(clip, t == null ? 0.92 : t);
    else {
      var svg = host.querySelector("svg");
      if (svg) svg.innerHTML = drawSvg(sceneAt(clip, t == null ? 0.92 : t));
      else host.innerHTML = still(clip, t == null ? 0.92 : t);
    }
  }

  var api = {
    board: board,
    still: still,
    play: play,
    stop: stop,
    mount: mount,
    scene: sceneAt,
    show: show,
  };
  root.PeekViz = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
