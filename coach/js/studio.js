(function () {
  var E = window.StudioEngine;
  var THREE = window.THREE;
  var view = document.getElementById("view");
  var session = E.createSession("west-hold");
  window.StudioSession = session;
  var input = emptyInput();
  var zoom = 1;
  var panX = 0;
  var panZ = 0;
  var dragging = false;
  var lastPx = 0;
  var lastPy = 0;
  var hover = false;
  var videoRec = null;
  var keys = {};
  var pad = { fwd: 0, strafe: 0, peekL: false, peekR: false, sprint: false, fire: false, ads: false };
  var mouseBtn = { fire: false, ads: false };

  function emptyInput() {
    return {
      fwd: 0,
      strafe: 0,
      lookDx: 0,
      lookDy: 0,
      peekL: false,
      peekR: false,
      sprint: false,
      pose: null,
      crouchToggle: false,
      proneToggle: false,
      jump: false,
      fire: false,
      ads: false,
      attnX: null,
      attnY: null,
    };
  }

  var renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0xc8d4c0, 1);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = false;
  view.appendChild(renderer.domElement);

  var mapview = document.getElementById("mapview");
  if (session.map.source && session.map.source.semanticCompleteness && !session.map.source.semanticCompleteness.ceiling) {
    var mapTag = mapview.querySelector(".map-tag");
    var threePortMap = session.map.source.seams && session.map.source.seams.buoy.kind === "three-port-registration";
    mapTag.textContent = threePortMap ? "俯视 · 三口侧接（开顶 / 东房间缺源）" : "俯视 · 源网格校准（开顶 / 人工接缝）";
    mapTag.title = threePortMap
      ? "原七字廊各以三个源开口侧接；未新开装配门。现有门楣作局部站姿净空校准。东侧房间在源模型中为实心封块，未补造室内，整体范围尚未完成；未补造统一天花与门扇。玻璃材质来自反馈，具体隔断位置待复核。"
      : "打印源开顶，未补造统一天花与门扇；两端接缝、黑室门内凹室和装配门口为人工校准，玻璃材质来自反馈，具体隔断位置待复核。";
  }
  var mapRenderer = new THREE.WebGLRenderer({ antialias: true });
  mapRenderer.setClearColor(0xf7f3ea, 1);
  mapRenderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  mapRenderer.shadowMap.enabled = false;
  mapview.appendChild(mapRenderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc8d4c0, 22, 70);
  scene.add(new THREE.AmbientLight(0xf2efe6, 0.62));
  var sun = new THREE.DirectionalLight(0xfff6e8, 0.72);
  sun.position.set(6, 16, 4);
  scene.add(sun);

  var ortho = new THREE.OrthographicCamera(-8, 8, 5, -5, 0.1, 80);
  ortho.up.set(0, 0, -1);
  var mapCam = new THREE.OrthographicCamera(-8, 8, 5, -5, 0.1, 120);
  mapCam.up.set(0, 0, -1);
  var persp = new THREE.PerspectiveCamera(75, 1, 0.05, 160);
  persp.up.set(0, 1, 0);
  scene.add(persp);

  var world = new THREE.Group();
  scene.add(world);
  var floorG = new THREE.Group();
  var indoorG = new THREE.Group();
  var coverG = new THREE.Group();
  var ceilG = new THREE.Group();
  var opG = new THREE.Group();
  var bulletG = new THREE.Group();
  world.add(floorG);
  world.add(indoorG);
  world.add(coverG);
  world.add(ceilG);
  world.add(opG);
  world.add(bulletG);
  var topTex = null;
  var opViews = {};
  var _up = new THREE.Vector3(0, 1, 0);
  var _dir = new THREE.Vector3();

  function hexColor(n) {
    var s = n.toString(16);
    while (s.length < 6) s = "0" + s;
    return "#" + s;
  }

  function lambert(color) {
    return new THREE.MeshLambertMaterial({ color: color });
  }

  function boxMesh(w, h, d, color) {
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
  }

  function makeRifle() {
    var g = new THREE.Group();
    var rec = boxMesh(0.055, 0.075, 0.26, 0x2b2e32);
    rec.position.set(0, 0.02, 0.04);
    var barrel = boxMesh(0.022, 0.022, 0.34, 0x1a1c1e);
    barrel.position.set(0, 0.03, 0.32);
    var stock = boxMesh(0.04, 0.065, 0.16, 0x4a3728);
    stock.position.set(0, -0.01, -0.16);
    var grip = boxMesh(0.035, 0.09, 0.04, 0x3a3028);
    grip.position.set(0, -0.06, -0.02);
    var mag = boxMesh(0.03, 0.12, 0.055, 0x252525);
    mag.position.set(0, -0.09, 0.06);
    var rail = boxMesh(0.04, 0.012, 0.16, 0x333333);
    rail.position.set(0, 0.055, 0.04);
    var optic = boxMesh(0.03, 0.035, 0.1, 0x1c1c1c);
    optic.position.set(0, 0.07, 0.02);
    var flash = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.16, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.92 })
    );
    flash.rotation.x = Math.PI / 2;
    flash.position.set(0, 0.03, 0.52);
    flash.visible = false;
    g.add(rec, barrel, stock, grip, mag, rail, optic, flash);
    g.userData.flash = flash;
    return g;
  }

  function makeFpRig() {
    var g = new THREE.Group();
    var sleeve = boxMesh(0.08, 0.08, 0.28, 0x4a6b52);
    sleeve.position.set(0.18, -0.2, -0.3);
    sleeve.rotation.set(-0.42, 0.18, 0.12);
    var hand = boxMesh(0.055, 0.055, 0.08, 0xc9a06a);
    hand.position.set(0.16, -0.24, -0.44);
    var sleeveL = boxMesh(0.075, 0.075, 0.24, 0x4a6b52);
    sleeveL.position.set(-0.06, -0.22, -0.34);
    sleeveL.rotation.set(-0.55, -0.2, -0.18);
    var handL = boxMesh(0.05, 0.05, 0.07, 0xc9a06a);
    handL.position.set(-0.02, -0.2, -0.48);
    var rifle = makeRifle();
    rifle.scale.set(1.2, 1.2, 1.2);
    rifle.position.set(0.06, -0.16, -0.46);
    rifle.rotation.set(-0.05, 0.16, 0.03);
    g.add(sleeve, hand, sleeveL, handL, rifle);
    g.userData.rifle = rifle;
    g.userData.basePos = rifle.position.clone();
    return g;
  }

  var fpRig = makeFpRig();
  persp.add(fpRig);

  function makeLabel() {
    var c = document.createElement("canvas");
    c.width = 128;
    c.height = 64;
    var tex = new THREE.CanvasTexture(c);
    var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    var sp = new THREE.Sprite(mat);
    sp.scale.set(0.9, 0.45, 1);
    sp.userData.canvas = c;
    sp.userData.tex = tex;
    return sp;
  }

  function setLabel(sp, text) {
    var c = sp.userData.canvas;
    var g = c.getContext("2d");
    g.clearRect(0, 0, c.width, c.height);
    if (text) {
      g.fillStyle = "#3d3830";
      g.font = "bold 32px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 64, 32);
    }
    sp.userData.tex.needsUpdate = true;
    sp.visible = !!text;
  }

  function makeHpBar() {
    var c = document.createElement("canvas");
    c.width = 128;
    c.height = 18;
    var tex = new THREE.CanvasTexture(c);
    var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
    var sp = new THREE.Sprite(mat);
    sp.scale.set(0.78, 0.12, 1);
    sp.userData.canvas = c;
    sp.userData.tex = tex;
    return sp;
  }

  function setHpBar(sp, hp) {
    var c = sp.userData.canvas;
    var g = c.getContext("2d");
    var t = Math.max(0, Math.min(1, (hp == null ? 100 : hp) / 100));
    g.clearRect(0, 0, 128, 18);
    g.fillStyle = "#2a2620";
    g.fillRect(0, 3, 128, 12);
    g.fillStyle = t > 0.5 ? "#2f9e5e" : t > 0.25 ? "#d9a441" : "#c2410c";
    g.fillRect(2, 5, 124 * t, 8);
    sp.userData.tex.needsUpdate = true;
  }

  function makeOpView(op) {
    var g = new THREE.Group();
    var skin = 0xc9a06a;
    var cloth = op.color;
    var pant = 0x3a4038;
    var dark = 0x2a2d30;
    var avatar = new THREE.Group();
    var pelvis = boxMesh(0.26, 0.14, 0.16, cloth);
    pelvis.position.y = 0.94;
    var torso = boxMesh(0.3, 0.4, 0.18, cloth);
    torso.position.y = 1.2;
    var vest = boxMesh(0.32, 0.26, 0.2, 0x4a5548);
    vest.position.y = 1.18;
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), lambert(skin));
    head.position.y = 1.56;
    var helm = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), lambert(dark));
    helm.scale.set(1, 0.62, 1.08);
    helm.position.y = 1.62;
    var hipL = new THREE.Group();
    hipL.position.set(-0.08, 0.88, 0);
    var thighL = boxMesh(0.1, 0.34, 0.11, pant);
    thighL.position.y = -0.17;
    var shinL = new THREE.Group();
    shinL.position.y = -0.34;
    var calfL = boxMesh(0.09, 0.34, 0.1, pant);
    calfL.position.y = -0.17;
    var bootL = boxMesh(0.1, 0.08, 0.18, dark);
    bootL.position.set(0, -0.36, 0.03);
    shinL.add(calfL, bootL);
    hipL.add(thighL, shinL);
    var hipR = new THREE.Group();
    hipR.position.set(0.08, 0.88, 0);
    var thighR = boxMesh(0.1, 0.34, 0.11, pant);
    thighR.position.y = -0.17;
    var shinR = new THREE.Group();
    shinR.position.y = -0.34;
    var calfR = boxMesh(0.09, 0.34, 0.1, pant);
    calfR.position.y = -0.17;
    var bootR = boxMesh(0.1, 0.08, 0.18, dark);
    bootR.position.set(0, -0.36, 0.03);
    shinR.add(calfR, bootR);
    hipR.add(thighR, shinR);
    var shL = new THREE.Group();
    shL.position.set(-0.2, 1.34, 0);
    var uarmL = boxMesh(0.075, 0.26, 0.075, cloth);
    uarmL.position.y = -0.13;
    var elL = new THREE.Group();
    elL.position.y = -0.26;
    var larmL = boxMesh(0.065, 0.24, 0.065, skin);
    larmL.position.y = -0.12;
    elL.add(larmL);
    shL.add(uarmL, elL);
    var shR = new THREE.Group();
    shR.position.set(0.2, 1.34, 0);
    var uarmR = boxMesh(0.075, 0.26, 0.075, cloth);
    uarmR.position.y = -0.13;
    var elR = new THREE.Group();
    elR.position.y = -0.26;
    var larmR = boxMesh(0.065, 0.24, 0.065, skin);
    larmR.position.y = -0.12;
    var rifle = makeRifle();
    rifle.position.set(0.04, -0.1, 0.2);
    rifle.rotation.set(-0.4, 0.08, 0.18);
    elR.add(larmR, rifle);
    shR.add(uarmR, elR);
    avatar.add(pelvis, torso, vest, head, helm, hipL, hipR, shL, shR);
    var leanRoot = new THREE.Group();
    leanRoot.add(avatar);
    var shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 16),
      new THREE.MeshBasicMaterial({ color: 0x7a6e5c, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    var fov = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: op.color,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    var sight = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xc2410c }));
    var attn = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: 0x5c5348, dashSize: 0.12, gapSize: 0.08 })
    );
    var tracer = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xffc14a, transparent: true, opacity: 0.85 })
    );
    var marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x5c5348 })
    );
    marker.position.y = 0.12;
    var label = makeLabel();
    var hpBar = makeHpBar();
    g.add(shadow, leanRoot, fov, sight, attn, tracer, marker, label, hpBar);
    g.userData = {
      id: op.id,
      leanRoot: leanRoot,
      avatar: avatar,
      hipL: hipL,
      hipR: hipR,
      shinL: shinL,
      shinR: shinR,
      shL: shL,
      shR: shR,
      elL: elL,
      elR: elR,
      rifle: rifle,
      shadow: shadow,
      fov: fov,
      sight: sight,
      attn: attn,
      tracer: tracer,
      marker: marker,
      label: label,
      hpBar: hpBar,
    };
    return g;
  }

  function poseSoldier(u, op) {
    var lift = (op.hop || 0) * (E.HOP_H || 1);
    var kick = op.fireKick || 0;
    var dead = op.dead || (op.hp != null && op.hp <= 0);
    u.leanRoot.rotation.order = "YXZ";
    u.leanRoot.rotation.y = -op.view + Math.PI / 2;
    u.leanRoot.rotation.x = 0;
    u.leanRoot.rotation.z = dead ? 0 : (op.peek || 0) * 0.55;
    u.avatar.rotation.set(0, 0, 0);
    if (dead) {
      u.avatar.rotation.x = 1.22;
      u.avatar.position.y = 0.1;
      u.hipL.rotation.x = 0.2;
      u.hipR.rotation.x = 0.35;
      u.shinL.rotation.x = 0.15;
      u.shinR.rotation.x = 0.2;
    } else if (op.pose === "prone") {
      u.avatar.rotation.x = -Math.PI / 2 + 0.1;
      u.avatar.position.y = 0.18 + lift;
      u.hipL.rotation.x = 0.12;
      u.hipR.rotation.x = 0.18;
      u.shinL.rotation.x = 0.08;
      u.shinR.rotation.x = 0.1;
    } else if (op.pose === "crouch") {
      u.avatar.rotation.x = 0.12;
      u.avatar.position.y = -0.28 + lift;
      u.hipL.rotation.x = 0.9;
      u.hipR.rotation.x = 1.0;
      u.shinL.rotation.x = -1.4;
      u.shinR.rotation.x = -1.45;
    } else {
      u.avatar.rotation.x = op.ads ? 0.08 : 0;
      u.avatar.position.y = lift;
      var run = op.sprint ? 1 : op.hop > 0.1 ? 0.6 : 0.15;
      u.hipL.rotation.x = 0.42 * run;
      u.hipR.rotation.x = -0.32 * run;
      u.shinL.rotation.x = 0.18 * run;
      u.shinR.rotation.x = 0.12 * run;
    }
    if (op.ads) {
      u.shL.rotation.set(1.08 + kick * 0.12, 0.22, 0.42);
      u.elL.rotation.x = -1.12 - kick * 0.08;
      u.shR.rotation.set(1.18 + kick * 0.18, -0.06, -0.18);
      u.elR.rotation.x = -0.18 - kick * 0.35;
      u.rifle.position.set(0.02, -0.02 - kick * 0.04, 0.3);
      u.rifle.rotation.set(-0.12 - kick * 0.45, 0.02, 0.04);
    } else if (op.firing || kick > 0.05) {
      u.shL.rotation.set(0.72 + kick * 0.1, 0.16, 0.36);
      u.elL.rotation.x = -0.82;
      u.shR.rotation.set(0.98 + kick * 0.22, -0.1, -0.2);
      u.elR.rotation.x = -0.28 - kick * 0.4;
      u.rifle.position.set(0.04, -0.08, 0.22);
      u.rifle.rotation.set(-0.28 - kick * 0.5, 0.08, 0.16);
    } else {
      u.shL.rotation.set(0.55, 0.18, 0.38);
      u.elL.rotation.x = -0.75;
      u.shR.rotation.set(0.78, -0.12, -0.22);
      u.elR.rotation.x = -0.32;
      u.rifle.position.set(0.04, -0.1, 0.2);
      u.rifle.rotation.set(-0.4, 0.08, 0.18);
    }
    u.rifle.userData.flash.visible = (op.shotFlash || 0) > 0.25;
  }

  function setLine(line, ax, ay, bx, by, y) {
    line.geometry.dispose();
    line.geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(ax, y, ay),
      new THREE.Vector3(bx, y, by),
    ]);
    if (line.computeLineDistances) line.computeLineDistances();
  }

  function setFan(mesh, pts) {
    var pos = [];
    var i;
    for (i = 1; i < pts.length - 1; i++) {
      pos.push(pts[0].x, 0.03, pts[0].y, pts[i].x, 0.03, pts[i].y, pts[i + 1].x, 0.03, pts[i + 1].y);
    }
    mesh.geometry.dispose();
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    mesh.geometry = g;
  }

  function coverHeight(c) {
    return E.coverH(c, session.map);
  }
  function coverBottom(c) {
    return E.coverZMin(c);
  }

  function makeFloorLabel(text) {
    var c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    var g = c.getContext("2d");
    g.clearRect(0, 0, 256, 64);
    g.fillStyle = "rgba(61,56,48,0.72)";
    g.font = "bold 28px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 128, 32);
    var tex = new THREE.CanvasTexture(c);
    var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), mat);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  function disposeObj(obj) {
    if (!obj) return;
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      var mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach(function (m) {
        if (m.map && m.map !== topTex) m.map.dispose();
        m.dispose();
      });
    }
  }
  function clearGroup(g) {
    while (g.children.length) {
      var ch = g.children[0];
      g.remove(ch);
      disposeObj(ch);
    }
  }
  var appendBox = window.StudioGeometry.appendBox;
  function meshFromBuffers(pos, nor, material, kind) {
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    var mesh = new THREE.Mesh(g, material);
    mesh.userData.kind = kind;
    return mesh;
  }

  function placeTopTexture(tex) {
    var tr = session.map.topRect;
    if (!tr) return;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearFilter;
    var mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(tr.w, tr.h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05 })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(tr.x + tr.w / 2, 0.012, tr.y + tr.h / 2);
    floorG.add(mesh);
  }

  function rebuildCovers() {
    clearGroup(floorG);
    clearGroup(coverG);
    clearGroup(indoorG);
    clearGroup(ceilG);
    var terrain = window.StudioGeometry.groundMesh(session.map.grid);
    if (terrain.pos.length) indoorG.add(meshFromBuffers(terrain.pos, terrain.nor, lambert(0x979B9E), "ground"));
    var floors = session.map.floors;
    if (!floors || !floors.length) {
      floors = [{ x: 0, y: 0, w: session.map.mapW, h: session.map.mapH, color: 0x6f8f58 }];
    }
    floors.forEach(function (f, i) {
      var fl = new THREE.Mesh(new THREE.PlaneGeometry(f.w, f.h), lambert(f.color));
      fl.rotation.x = -Math.PI / 2;
      fl.position.set(f.x + f.w / 2, 0.002 * (i + 1), f.y + f.h / 2);
      floorG.add(fl);
    });
    if (session.map.topImage && session.map.topRect) {
      if (topTex) placeTopTexture(topTex);
      else {
        new THREE.TextureLoader().load(session.map.topImage + "?v=36", function (tex) {
          topTex = tex;
          placeTopTexture(tex);
        });
      }
    }
    (session.map.labels || []).forEach(function (lb) {
      var tag = makeFloorLabel(lb.text);
      tag.position.set(lb.x, 0.04, lb.y);
      floorG.add(tag);
    });
    var ch = session.map.ceilingM || 2.4;
    var ceilPos = [];
    var ceilNor = [];
    var ceilPads = session.map.ceilingSurfaces || (
      session.map.grid && window.StudioMapModel
        ? window.StudioMapModel.mergeOccupiedRects(session.map.grid)
        : session.map.walk || []);
    ceilPads.forEach(function (p) {
      var ch = p.z != null ? p.z : session.map.ceilingM || 2.4;
      var x0 = p.x;
      var x1 = p.x + p.w;
      var z0 = p.y;
      var z1 = p.y + p.h;
      ceilPos.push(x0, ch, z0, x1, ch, z1, x1, ch, z0, x0, ch, z0, x0, ch, z1, x1, ch, z1);
      var n;
      for (n = 0; n < 6; n++) ceilNor.push(0, -1, 0);
    });
    if (ceilPos.length) {
      ceilG.add(
        meshFromBuffers(
          ceilPos,
          ceilNor,
          new THREE.MeshLambertMaterial({ color: 0x8a9096, side: THREE.DoubleSide }),
          "ceil"
        )
      );
    }
    var batches = {};
    function batchOf(key, color, transparent, opacity, kind) {
      if (!batches[key]) {
        batches[key] = {
          pos: [],
          nor: [],
          color: color,
          transparent: !!transparent,
          opacity: opacity == null ? 1 : opacity,
          kind: kind,
        };
      }
      return batches[key];
    }
    session.map.covers.forEach(function (c) {
      if (c.type === "ground" && session.map.grid && session.map.grid.groundHeights) return;
      var mesh;
      if (c.type.indexOf("door") === 0) {
        var h = coverHeight(c);
        var z0 = coverBottom(c);
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(c.len, h, c.type === "door-low" ? 0.08 : 0.12),
          lambert(c.type === "door-low" ? 0xb7c2cc : 0x8e9aa6)
        );
        mesh.position.set(
          c.hx + Math.cos(c.ang) * c.len * 0.5,
          z0 + h / 2,
          c.hy + Math.sin(c.ang) * c.len * 0.5
        );
        mesh.rotation.y = -c.ang;
        mesh.userData.kind = "wall";
        coverG.add(mesh);
        return;
      }
      if (c.type === "fence") {
        var k;
        for (k = 0; k < 7; k++) {
          if (k % 2) continue;
          var p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.05, 0.06), lambert(0x6b5420));
          p.position.set(c.x + 0.15 + ((c.w - 0.3) * k) / 6, 0.52, c.y + c.h / 2);
          coverG.add(p);
        }
        var r1 = new THREE.Mesh(new THREE.BoxGeometry(c.w, 0.05, 0.05), lambert(0x6b5420));
        r1.position.set(c.x + c.w / 2, 0.35, c.y + c.h / 2);
        var r2 = r1.clone();
        r2.position.y = 0.85;
        coverG.add(r1, r2);
        return;
      }
      var ht = coverHeight(c);
      var bot = coverBottom(c);
      var col = 0xc5d4e6;
      var kind =
        c.type === "wall" || c.type === "pillar" || c.type === "glass" || c.type === "window" ? "wall" : "furn";
      var key;
      if (c.type === "glass" || c.type === "window") {
        key = c.type;
        var bGlass = batchOf(key, c.type === "window" ? 0xb8e4f4 : 0x9fd4ea, true, c.type === "window" ? 0.28 : 0.42, kind);
        appendBox(bGlass.pos, bGlass.nor, c.x + c.w / 2, bot + ht / 2, c.y + c.h / 2, c.w, ht, c.h);
        return;
      }
      if (c.tint != null) col = c.tint;
      else if (c.type === "wall") col = 0x8a97a3;
      else if (c.type === "pillar") col = 0x5c6b78;
      else if (c.type === "crate-low") col = 0xd5e0ec;
      else if (c.type === "crate-high") col = 0x8b96a2;
      key = kind + ":" + col;
      var b = batchOf(key, col, false, 1, kind);
      appendBox(b.pos, b.nor, c.x + c.w / 2, bot + ht / 2, c.y + c.h / 2, c.w, ht, c.h);
    });
    Object.keys(batches).forEach(function (key) {
      var b = batches[key];
      if (!b.pos.length) return;
      var mat = b.transparent
        ? new THREE.MeshLambertMaterial({
            color: b.color,
            transparent: true,
            opacity: b.opacity,
          })
        : lambert(b.color);
      coverG.add(meshFromBuffers(b.pos, b.nor, mat, b.kind));
    });
  }

  function syncOpViews() {
    var seen = {};
    session.ops.forEach(function (op) {
      seen[op.id] = true;
      if (!opViews[op.id]) {
        opViews[op.id] = makeOpView(op);
        opG.add(opViews[op.id]);
      }
    });
    Object.keys(opViews).forEach(function (id) {
      if (!seen[id]) {
        opG.remove(opViews[id]);
        delete opViews[id];
      }
    });
  }

  function paintOps(fp, hideId) {
    var top = !fp;
    session.ops.forEach(function (op) {
      var v = opViews[op.id];
      if (!v) return;
      var u = v.userData;
      var lift = (op.hop || 0) * (E.HOP_H || 1);
      var standLift = op.standZ || 0;
      var bh = op.pose === "prone" ? 0.32 : op.pose === "crouch" ? 1.05 : 1.72;
      v.position.set(op.x, standLift, op.y);
      poseSoldier(u, op);
      u.shadow.scale.set(op.hop > 0.1 ? 1.3 : 1, 1, 1);
      var hide = fp && op.id === hideId;
      u.avatar.visible = !hide;
      u.shadow.visible = !hide;
      u.label.visible = top;
      u.hpBar.visible = top;
      setHpBar(u.hpBar, op.hp);
      u.hpBar.position.set(0, bh + 0.42 + lift, 0);
      u.fov.visible = top;
      u.sight.visible = top;
      var attnOn =
        top &&
        ((session.recordMode === "attn" && op.id === session.armedId) ||
          E.recordedCount(session.tracks[op.id] && session.tracks[op.id].attn) > 0);
      u.attn.visible = attnOn;
      u.marker.visible = attnOn;
      u.tracer.visible = false;
      if (!top) return;
      var eye = E.eyeOf(op);
      var pose = op.pose === "jump" ? "jump" : op.pose;
      var eh = E.eyeHeight(op);
      var pts = E.fovPts(eye.x, eye.y, op.view, 7.5, session.map.covers, pose, eh);
      pts.forEach(function (p) {
        p.x -= op.x;
        p.y -= op.y;
      });
      setFan(u.fov, pts);
      var mid = E.clipLen(eye.x, eye.y, op.view, 7.5, session.map.covers, pose, eh);
      setLine(
        u.sight,
        eye.x - op.x,
        eye.y - op.y,
        eye.x - op.x + Math.cos(op.view) * mid,
        eye.y - op.y + Math.sin(op.view) * mid,
        0.09 + lift
      );
      if (attnOn) {
        setLine(u.attn, eye.x - op.x, eye.y - op.y, op.attnX - op.x, op.attnY - op.y, 0.1 + lift);
        u.attn.computeLineDistances();
        u.marker.position.set(op.attnX - op.x, 0.12, op.attnY - op.y);
      }
      setLabel(u.label, E.poseTag(op));
      u.label.position.set(0, bh + 0.28 + lift, 0);
    });
  }

  var lastViewW = 0;
  var lastViewH = 0;
  var lastMapW = 0;
  var lastMapH = 0;

  function fitRenderer(r, el, prevW, prevH) {
    var w = Math.max(1, Math.floor(el.clientWidth || 400));
    var h = Math.max(1, Math.floor(el.clientHeight || 260));
    if (w !== prevW || h !== prevH) r.setSize(w, h, false);
    return { w: w, h: h };
  }

  function layoutCam() {
    var sz = fitRenderer(renderer, view, lastViewW, lastViewH);
    lastViewW = sz.w;
    lastViewH = sz.h;
    var w = sz.w;
    var h = sz.h;
    view.classList.add("fp");
    view.classList.toggle("ads", false);
    var modeEl = document.getElementById("cam-mode");
    if (modeEl) {
      modeEl.textContent =
        session.recordMode === "attn" ? "补录注意力" : session.playing ? "第一人称播放" : "第一人称操作";
    }
    var followId = session.recording ? session.armedId : session.selectedId;
    var op = E.findOp(session, followId) || session.ops.filter(function (o) { return !o.ai; })[0] || session.ops[0];
    view.classList.toggle("ads", !!op.ads);
    persp.fov = op.ads ? 52 : 75;
    persp.aspect = w / h;
    persp.updateProjectionMatrix();
    var eye = E.eyeOf(op);
    var eh = E.eyeHeight(op);
    var pitch = op.pitch || 0;
    var cy = Math.cos(pitch);
    persp.position.set(eye.x, eh, eye.y);
    persp.lookAt(eye.x + Math.cos(op.view) * cy, eh + Math.sin(pitch), eye.y + Math.sin(op.view) * cy);
    if (op.peek) persp.rotateZ(op.peek * 0.22);
    fpRig.visible = true;
    var kick = op.fireKick || 0;
    if (op.ads) {
      fpRig.position.set(0.015, -0.015 - kick * 0.07, 0.06 + kick * 0.04);
      fpRig.rotation.set(-0.02 - kick * 0.28, 0, kick * 0.04);
      fpRig.userData.rifle.position.set(0.0, -0.1 - kick * 0.03, -0.36);
      fpRig.userData.rifle.rotation.set(-0.04 - kick * 0.22, 0, 0);
    } else {
      fpRig.position.set(0.05, -0.05 - kick * 0.08, kick * 0.03);
      fpRig.rotation.set(-kick * 0.32, 0.05, 0.03);
      fpRig.userData.rifle.position.copy(fpRig.userData.basePos);
      fpRig.userData.rifle.rotation.set(-0.05 - kick * 0.28, 0.16, 0.03);
    }
    fpRig.userData.rifle.userData.flash.visible = (op.shotFlash || 0) > 0.22;
    renderer.setClearColor(0x9eb6c4, 1);
    scene.fog.near = 28;
    scene.fog.far = 90;
    paintOps(true, op.id);
    floorG.visible = !(session.map.grid && session.map.grid.groundHeights);
    indoorG.visible = true;
    renderer.render(scene, persp);
    floorG.visible = true;
  }

  function syncBullets() {
    var list = session.bullets || [];
    while (bulletG.children.length > list.length) {
      bulletG.remove(bulletG.children[bulletG.children.length - 1]);
    }
    var i;
    for (i = 0; i < list.length; i++) {
      var b = list[i];
      var m = bulletG.children[i];
      if (!m) {
        m = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.01, 0.2, 6),
          new THREE.MeshBasicMaterial({ color: 0xffe566 })
        );
        bulletG.add(m);
      }
      m.position.set(b.x, b.z, b.y);
      _dir.set(b.vx, b.vz, b.vy);
      if (_dir.lengthSq() > 1e-8) {
        _dir.normalize();
        m.quaternion.setFromUnitVectors(_up, _dir);
      }
    }
  }

  function paintMapview() {
    if (!mapview) return;
    var sz = fitRenderer(mapRenderer, mapview, lastMapW, lastMapH);
    lastMapW = sz.w;
    lastMapH = sz.h;
    var w = sz.w;
    var h = sz.h;
    if (w < 8 || h < 8) return;
    var fit = 1.15 / zoom;
    var needW = session.map.mapW * fit;
    var needH = session.map.mapH * fit;
    var aspect = w / h;
    var viewH;
    var viewW;
    if (needW / needH > aspect) {
      viewW = needW;
      viewH = viewW / aspect;
    } else {
      viewH = needH;
      viewW = viewH * aspect;
    }
    mapCam.left = -viewW / 2;
    mapCam.right = viewW / 2;
    mapCam.top = viewH / 2;
    mapCam.bottom = -viewH / 2;
    mapCam.position.set(session.map.mapW / 2 + panX, 32, session.map.mapH / 2 + panZ);
    mapCam.lookAt(session.map.mapW / 2 + panX, 0, session.map.mapH / 2 + panZ);
    mapCam.updateProjectionMatrix();
    fpRig.visible = false;
    ceilG.visible = false;
    coverG.visible = false;
    indoorG.visible = false;
    paintOps(false, null);
    scene.fog.near = 40;
    scene.fog.far = 80;
    mapRenderer.setClearColor(0xf7f3ea, 1);
    mapRenderer.render(scene, mapCam);
    coverG.visible = true;
    ceilG.visible = true;
  }

  function paint() {
    syncOpViews();
    syncBullets();
    layoutCam();
    paintMapview();
  }

  function clock() {
    var t = session.clock / session.fps;
    document.getElementById("clock").textContent =
      t.toFixed(2) + "s · 帧 " + session.frame + "/" + session.frames;
    var scrub = document.getElementById("scrub");
    scrub.max = String(session.frames - 1);
    scrub.value = String(Math.floor(session.clock));
  }

  function tracksHtml() {
    var html = "";
    session.ops.forEach(function (op) {
      var n = E.recordedCount(session.tracks[op.id].action);
      var a = E.recordedCount(session.tracks[op.id].attn);
      var cls = "track";
      if (op.id === session.selectedId) cls += " is-sel";
      if (session.recording && session.armedId === op.id) cls += " is-rec";
      var aiKind = op.ai ? (op.ai.kind === "attack" ? "进攻" : "架点") : "";
      var btns = op.ai
        ? "<span class='ai-tag'>" + aiKind + " AI</span>"
        : "<span class='track-btns'><button type='button' data-rec='" +
          op.id +
          "'>录动作</button><button type='button' data-attn='" +
          op.id +
          "'>补注意力</button></span>";
      html +=
        '<div class="' +
        cls +
        '" data-op="' +
        op.id +
        '"><span class="dot" style="background:' +
        hexColor(op.color) +
        '"></span><span>' +
        op.name +
        (aiKind ? " · " + aiKind : "") +
        " 动作 " +
        n +
        " · 注意 " +
        a +
        "</span>" +
        btns +
        "</div>";
    });
    document.getElementById("tracks").innerHTML = html;
  }

  function refreshUi() {
    clock();
    tracksHtml();
    var rec = document.getElementById("btn-rec");
    rec.textContent = session.recording && session.recordMode === "action" ? "正在录动作…" : "录动作";
    document.getElementById("btn-attn").textContent =
      session.recording && session.recordMode === "attn" ? "正在补注意力…" : "补注意力";
    var sceneEl = document.getElementById("scene-kind");
    if (sceneEl) sceneEl.value = session.sceneId || "west-hold";
  }

  function consumeEdges() {
    input.jump = false;
    input.pose = null;
    input.crouchToggle = false;
    input.proneToggle = false;
    input.lookDx = 0;
    input.lookDy = 0;
    if (session.recordMode !== "attn") {
      input.attnX = null;
      input.attnY = null;
    }
  }

  function pollKeys() {
    var fwd = (keys.w ? 1 : 0) + (keys.s ? -1 : 0);
    var str = (keys.d ? 1 : 0) + (keys.a ? -1 : 0);
    input.fwd = fwd || pad.fwd;
    input.strafe = str || pad.strafe;
    input.peekL = !!keys.q || pad.peekL;
    input.peekR = !!keys.e || pad.peekR;
    input.sprint = !!keys.shift || pad.sprint;
    input.fire = mouseBtn.fire || pad.fire;
    input.ads = mouseBtn.ads || pad.ads;
  }

  function syncMouseButtons(ev) {
    if (typeof ev.buttons !== "number") return;
    mouseBtn.fire = !!(ev.buttons & 1);
    mouseBtn.ads = !!(ev.buttons & 2);
  }

  function fromGun(ev) {
    return document.pointerLockElement === renderer.domElement || ev.target === renderer.domElement;
  }

  var last = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (!last) last = now;
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    pollKeys();
    E.liveTick(session, input, dt);
    if (session.playing || session.recording) {
      E.advanceClock(session, dt);
      refreshUi();
    }
    consumeEdges();
    paint();
  }

  function pickGround(ev, cam, canvas) {
    var rect = canvas.getBoundingClientRect();
    var ndc = new THREE.Vector2(
      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
      -((ev.clientY - rect.top) / rect.height) * 2 + 1
    );
    var ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, cam);
    var plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    var hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return hit;
  }

  renderer.domElement.addEventListener("pointerenter", function () {
    hover = true;
  });
  renderer.domElement.addEventListener("pointerleave", function () {
    hover = false;
  });
  renderer.domElement.addEventListener("pointermove", function (ev) {
    if (hover || document.pointerLockElement === renderer.domElement) {
      input.lookDx += ev.movementX * 0.0024;
      input.lookDy += ev.movementY * 0.002;
    }
    syncMouseButtons(ev);
  });
  mapRenderer.domElement.addEventListener("pointermove", function (ev) {
    if (session.recordMode !== "attn") return;
    var hit = pickGround(ev, mapCam, mapRenderer.domElement);
    if (hit) {
      input.attnX = hit.x;
      input.attnY = hit.z;
    }
  });
  renderer.domElement.addEventListener("click", function (ev) {
    if (renderer.domElement.requestPointerLock) renderer.domElement.requestPointerLock();
    ev.preventDefault();
  });
  mapRenderer.domElement.addEventListener(
    "wheel",
    function (ev) {
      ev.preventDefault();
      zoom = Math.max(0.6, Math.min(2.4, zoom * (ev.deltaY > 0 ? 0.92 : 1.08)));
    },
    { passive: false }
  );
  renderer.domElement.addEventListener("pointerdown", function (ev) {
    if (ev.button === 2) ev.preventDefault();
    syncMouseButtons(ev);
    if (ev.button === 0 && renderer.domElement.requestPointerLock) renderer.domElement.requestPointerLock();
  });
  mapRenderer.domElement.addEventListener("pointerdown", function (ev) {
    if (ev.button === 2 || ev.button === 1) {
      dragging = true;
      lastPx = ev.clientX;
      lastPy = ev.clientY;
    }
  });
  window.addEventListener("pointermove", function (ev) {
    if (fromGun(ev)) syncMouseButtons(ev);
    if (!dragging) return;
    var s = 0.02 / zoom;
    panX -= (ev.clientX - lastPx) * s;
    panZ -= (ev.clientY - lastPy) * s;
    lastPx = ev.clientX;
    lastPy = ev.clientY;
  });
  window.addEventListener("pointerup", function (ev) {
    dragging = false;
    syncMouseButtons(ev);
    pad.fwd = 0;
    pad.strafe = 0;
    pad.peekL = false;
    pad.peekR = false;
    pad.sprint = false;
    pad.fire = false;
    pad.ads = false;
  });
  window.addEventListener("mousedown", function (ev) {
    if (fromGun(ev)) syncMouseButtons(ev);
  });
  window.addEventListener("mouseup", function (ev) {
    syncMouseButtons(ev);
  });
  renderer.domElement.addEventListener("contextmenu", function (ev) {
    ev.preventDefault();
  });

  window.addEventListener("keydown", function (ev) {
    if (ev.repeat) return;
    keys[ev.key.toLowerCase()] = true;
    if (ev.key === " ") {
      ev.preventDefault();
      input.jump = true;
    }
    if (ev.key.toLowerCase() === "c") input.crouchToggle = true;
    if (ev.key.toLowerCase() === "z") input.proneToggle = true;
  });
  window.addEventListener("keyup", function (ev) {
    keys[ev.key.toLowerCase()] = false;
  });

  document.getElementById("tracks").addEventListener("click", function (ev) {
    var rec = ev.target.getAttribute("data-rec");
    var attn = ev.target.getAttribute("data-attn");
    var row = ev.target.closest("[data-op]");
    if (rec) {
      E.record(session, rec, "action");
      refreshUi();
      return;
    }
    if (attn) {
      E.record(session, attn, "attn");
      refreshUi();
      return;
    }
    if (row) {
      session.selectedId = row.getAttribute("data-op");
      refreshUi();
    }
  });
  document.getElementById("add-op").onclick = function () {
    E.addOp(session);
    refreshUi();
    paint();
  };
  document.getElementById("del-op").onclick = function () {
    E.removeOp(session, session.selectedId);
    refreshUi();
  };
  document.getElementById("btn-rec").onclick = function () {
    if (session.recording && session.recordMode === "action") E.stop(session);
    else E.record(session, session.selectedId, "action");
    refreshUi();
  };
  document.getElementById("btn-attn").onclick = function () {
    if (session.recording && session.recordMode === "attn") E.stop(session);
    else E.record(session, session.selectedId, "attn");
    refreshUi();
  };
  document.getElementById("btn-play").onclick = function () {
    E.play(session);
    refreshUi();
  };
  document.getElementById("btn-stop").onclick = function () {
    E.stop(session);
    refreshUi();
  };
  document.getElementById("to-start").onclick = function () {
    E.stop(session);
    E.seek(session, 0);
    refreshUi();
    paint();
  };
  document.getElementById("scrub").oninput = function (ev) {
    E.stop(session);
    E.seek(session, parseInt(ev.target.value, 10));
    refreshUi();
    paint();
  };
  document.getElementById("scene-kind").onchange = function (ev) {
    var dur = session.frames / session.fps;
    session = E.createSession(ev.target.value);
    E.setDuration(session, dur);
    Object.keys(opViews).forEach(function (id) {
      opG.remove(opViews[id]);
      delete opViews[id];
    });
    rebuildCovers();
    refreshUi();
    paint();
  };
  document.getElementById("dur").onchange = function (ev) {
    E.setDuration(session, parseFloat(ev.target.value));
    refreshUi();
  };
  document.getElementById("export-json").onclick = function () {
    var blob = new Blob([JSON.stringify(E.exportJSON(session), null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "aim-clip.json";
    a.click();
  };
  document.getElementById("import-json").onclick = function () {
    document.getElementById("file").click();
  };
  document.getElementById("file").onchange = function (ev) {
    var f = ev.target.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      session = E.importJSON(JSON.parse(r.result));
      rebuildCovers();
      Object.keys(opViews).forEach(function (id) {
        opG.remove(opViews[id]);
        delete opViews[id];
      });
      refreshUi();
      paint();
    };
    r.readAsText(f);
  };
  document.getElementById("export-video").onclick = function () {
    if (typeof MediaRecorder === "undefined") {
      alert("这个浏览器不能直接出录像，请用导出动画，或对画面自己录屏。");
      return;
    }
    var stream = renderer.domElement.captureStream(session.fps);
    var chunks = [];
    videoRec = new MediaRecorder(stream, { mimeType: "video/webm" });
    videoRec.ondataavailable = function (e) {
      if (e.data.size) chunks.push(e.data);
    };
    videoRec.onstop = function () {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
      a.download = "aim-clip.webm";
      a.click();
      videoRec = null;
    };
    E.seek(session, 0);
    E.play(session);
    videoRec.start();
    setTimeout(function () {
      if (videoRec && videoRec.state === "recording") videoRec.stop();
    }, (session.frames / session.fps) * 1000 + 240);
  };

  window.addEventListener("resize", function () {
    paint();
  });
  rebuildCovers();
  refreshUi();
  paint();
  window.__studio = {
    session: function () {
      return session;
    },
    paint: paint,
    refresh: refreshUi,
    step: function (inp) {
      E.stepFrame(session, inp || input);
      paint();
      refreshUi();
    },
  };
  requestAnimationFrame(loop);
})();
