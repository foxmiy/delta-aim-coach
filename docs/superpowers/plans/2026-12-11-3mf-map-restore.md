# 3MF 总裁盘还原 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans（本会话按任务实施）或 superpowers:subagent-driven-development。Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 绘制台俯视、碰撞、第一人称空间与 `航天全览.3mf` 一致：总裁大厅 + 七字廊 + **浮力楼内那截走廊** + **黑室楼内那截走廊**；有天花板；掩体平面尺寸和高度按模型等比，而不是手摆盒子。

**Architecture:** 模型俯视图就是地图。离线把总裁盘 `top_12`、浮1南侧廊口 `top_4`、黑市1独立廊件 `top_3` 按同一 mm→m 拼成一张占地栅格。运行时俯视铺拼好的模型图。碰撞走同一栅格。第一人称用栅格长出的墙/掩体，高度来自 3MF 的 Z，并加天花板。每一步用叠图脚本验收，叠不上就停。

**Tech Stack:** `studio.html`、Three.js r148、`js/studio-map-model.js`、`tests/run.js`、Python+Pillow 叠图。

**Spec:** `docs/需求.md` R22（及 R21 掩体越过规则）、`docs/设计.md` 2b、`docs/业务说明.md` §7。权威图：`Metadata_top_12.png` / `plate_12.png`，廊段：`top_4.png`（浮1底部凹槽）、`top_3.png`（黑市1下方独立廊）。

## Global Constraints

- 本计划包含：总裁盘（大厅+七字廊）+ 浮力楼**内走廊** + 黑室楼**内走廊**。
- 不含：浮力圆形深坑大厅、黑室圆形大机器厅、蓝区、离心、花园盘。
- 等比：总裁大厅东西宽 = **18.4m**。全图同一 `MM_TO_M = 18.4 / hallWmm`。天花板净高 = 总裁网格 Z 跨度 × 同一比例（现测打印高 17.56mm → 约 **4.7m**，实施时用网格实测值写入 catalog `ceilingM`）。
- 官方俯视只定屋顶外轮廓；室内以剖切模型为准。
- 花园四层不可走。不提交 3MF 原件。不自动 git commit。简体中文。
- 旧手摆几何不准加回去。

## Review Focus

- 俯视不像模型——叠图 IoU 卡住，禁止只靠单元测试绿。
- 七字廊在浮力/黑室处「断头」——拼接后西廊北端、东廊南端必须接到楼内廊段，且可走通。
- 第一人称抬头是天——室内必须有天花板，上视射线在 `ceilingM` 处截断。
- 沙发和电梯一样高——掩体 `zh` 来自 3MF Z，矮箱可被站立越过、不可被蹲/趴越过（R21）。
- 彩盒当地板——俯视铺模型灰图，禁止橙/米色建筑外观。

## 为何前几版不像模型

不是 3MF 读不了。失败在验收：用手摆或碎矩形当外观，测试不问「像不像图」，也不问高度和楼内廊。

## 验收总门（整计划放行条件）

六项同时成立，缺一不可。失败只改提取/对齐/高度，**禁止改阈值凑绿**。

| 编号 | 证据 | 通过标准 |
| --- | --- | --- |
| A1 | `tmp-maps/qa/overlay-top.png` | 拼接地块占地 vs 三张模型俯视合成图，IoU ≥ **0.88**；西廊向北进浮力廊、东廊向南进黑室廊、短臂接大厅中部 |
| A2 | `tmp-maps/qa/overlay-interior.png` | 电梯、正门凸包、西廊、东廊、浮力廊段、黑室廊段 六个标记中心落在模型框内 |
| A3 | 绘制台俯视截图 vs 合成模型俯视 | 人眼同一张七字+两侧楼内廊；主外观是模型灰，不是彩盒 |
| A4 | 可行走连通 | 从西廊中点可走到浮力廊段内一点；从东廊中点可走到黑室廊段内一点（`blockedAt` 沿折线逐步为假） |
| A5 | 天花板 | `map.ceilingM` 在 4.2–5.2m；第一人称 `coverH` 墙 = ceilingM；站立上视 `clipLen` 竖直方向 ≤ ceilingM + 0.1；室内没有露天 |
| A6 | 掩体大小和高度 | 电梯平面与模型框误差 ≤ 25%；catalog 每个掩体有 `zh`；矮箱 `zh` ∈ [0.35, 0.85] 且站立可越过、蹲不可越过；高箱/柜 `zh` ∈ [0.9, 1.8]；墙和电梯 `zh` = ceilingM |

像素框（`top_12` 512×512）：

- 整体占地：x 144–367，y 85–426
- 西廊：x 144–163，y 85–270 ；西短臂：x 164–187，y 241–270
- 大厅：x 188–325，y 202–359 ；正门凸包：x 213–298，y 360–399
- 东短臂：x 326–347，y 241–270 ；东廊：x 348–367，y 241–426
- 电梯暗块：约 x 247–268，y 236–258

拼接（同一比例，开口对齐）：

- **浮力廊：** `top_4` 底部凹槽/外伸廊口接到总裁盘西廊**北端**。只取廊宽条带和沿内墙的走道，不取圆形深坑。
- **黑室廊：** `top_3` 下方独立廊件（object 20，与大厅分离的那块）接到总裁盘东廊**南端**。不取圆形大机器厅。

---

### Task 1: 叠图验收脚本（先有门再改图）

**Files:**
- Create: `tmp-maps/qa_overlay.py`
- Create: `tests/studio-map-qa.test.js`

**Interfaces:**
- Consumes: catalog 占地；`Metadata_top_12.png`；拼接地后还有 `top_4`/`top_3` 廊条
- Produces: `tmp-maps/qa/overlay-top.png`、`metrics.json`（`iou`、`hits.*`）

- [ ] **Step 1: 写 `tests/studio-map-qa.test.js`**

```js
var fs = require("fs");
var assert = require("assert");
var m = JSON.parse(fs.readFileSync("tmp-maps/qa/metrics.json", "utf8"));
assert.ok(m.iou >= 0.88, "占地 IoU");
assert.ok(m.hits.westArm && m.hits.eastArm && m.hits.hall && m.hits.elevator, "总裁四件套");
```

Task 2b 完成后把 `hits.buoyHall`、`hits.blackHall` 也断言为 true。

- [ ] **Step 2: 实现 `qa_overlay.py`，大厅外接矩形对齐，失败写 diff PNG**

- [ ] **Step 3: 先跑，允许当前地图红。不要把 qa 挂进 `run.js` 直到 Task 2 叠图过门。**

---

### Task 2: 总裁盘栅格目录

**Files:**
- Modify: `tmp-maps/extract_top12.py`
- Modify: `js/studio-map-catalog.js`
- Modify: `js/studio-map-model.js`（`fromCatalog` 读 `grid` + `ceilingM`）

**Interfaces:**
- Produces: `grid.cells`：`0` 花园 / `1` 走 / `2` 墙 / `3` 掩体；`ceilingM`；`hallWmm`

- [ ] **Step 1: 提取改为栅格，禁止 greedy 碎矩形当外观**

- [ ] **Step 2: `python tmp-maps/qa_overlay.py` → iou≥0.88 且总裁四件套命中**

- [ ] **Step 3: `fromCatalog` 编 walk 垫 + 碰撞矩形；`floors` 只留花园，建筑外观留给贴图**

---

### Task 2b: 接上浮力廊、黑室廊

**Files:**
- Create: `tmp-maps/extract_wings.py`（裁 `top_4` 南侧廊口、`top_3` 独立廊件，按廊宽对齐到西廊北端 / 东廊南端）
- Modify: catalog（合并 grid 与 landmarks `buoyLane`、`blackLane`）
- Modify: `tmp-maps/qa_overlay.py`（合成参考图含两段廊）
- Modify: `tests/studio-map-qa.test.js`（`hits.buoyHall`、`hits.blackHall`）
- Modify: `tests/studio.test.js`（连通：从 `westLane` 走到 `buoyLane` 的折线可走）

**Interfaces:**
- Consumes: 同一 `MM_TO_M`；西廊北端开口宽、东廊南端开口宽
- Produces: 扩展后的 walk；`landmarks.buoyLane`、`landmarks.blackLane`

- [ ] **Step 1: 测试连通**

```js
assert.ok(!E.blockedAt(s.map, Lm.buoyLane.x, Lm.buoyLane.y, 0.12), "浮力廊可站");
assert.ok(!E.blockedAt(s.map, Lm.blackLane.x, Lm.blackLane.y, 0.12), "黑室廊可站");
```

- [ ] **Step 2: 拼接。只并走廊条带，深坑和大机器标为非走（或根本不并进 grid）。**

- [ ] **Step 3: 叠图 A1/A2 含两侧廊段；`node tests/run.js` 在挂上 qa 后全绿**

---

### Task 3: 俯视铺合成模型图

**Files:**
- Create: `assets/studio/core-top.png`（总裁盘 + 两段廊的合成俯视，可提交）
- Modify: `js/studio.js` `rebuildCovers()` 铺贴图
- Modify: `studio.html` `v=23`

- [ ] **Step 1: 贴图覆盖全部占地（含浮力/黑室廊）。禁止橙/米色建筑地板。**

- [ ] **Step 2: 截图 `tmp-maps/qa/studio-top.png` 对 A3**

- [ ] **Step 3: `node tests/run.js` 全绿，贴图不改 `blockedAt`**

---

### Task 4: 玻璃 / 窗 / 出生点

**Files:**
- Modify: catalog 的 glass/windows/landmarks
- Modify: `tests/studio.test.js`

- [ ] **Step 1: 正门南沿 glass；廊外侧 window；H2/H4/正门 door。landmarks 从可行走格取样（含 buoyLane / blackLane）。**

- [ ] **Step 2: `clipLen` 西廊 > 10m；出生点可站；叠图仍过。**

---

### Task 5: 天花板 + 掩体高度/大小

**Files:**
- Modify: `tmp-maps/extract_top12.py`（或新 `extract_heights.py`）：对掩体格用 3MF 网格 Z 范围 × `MM_TO_M` 得到 `zh`
- Modify: `js/studio-map-model.js`：cover 带 `zh`
- Modify: `js/studio-engine.js` `coverH(c)`：优先 `c.zh`，否则按类型回退
- Modify: `js/studio.js` `coverHeight` 与 `rebuildCovers`：墙高 = `map.ceilingM`；在 walk 上方加天花板网格（`type:"ceiling"` 或单独 `map.ceiling` 平面）
- Modify: `tests/studio.test.js`

**Interfaces:**
- `coverH(c) -> number` 读 `c.zh`
- `map.ceilingM: number`
- 分类：`zh < 0.85` → `crate-low`；`0.85–1.8` → `crate`；再高 → `wall`/`pillar`（电梯）

- [ ] **Step 1: 写测试**

```js
assert.ok(s.map.ceilingM > 4.2 && s.map.ceilingM < 5.2, "层高来自模型");
var elv = s.map.covers.filter(function (c) { return c.tint === 0x2a2c30; })[0];
assert.ok(elv && Math.abs(elv.zh - s.map.ceilingM) < 0.2, "电梯到顶");
var lows = s.map.covers.filter(function (c) { return c.type === "crate-low"; });
assert.ok(lows.length >= 4 && lows.every(function (c) { return c.zh >= 0.35 && c.zh <= 0.85; }));
assert.ok(E.coverBlocks(lows[0], "stand") === false);
assert.ok(E.coverBlocks(lows[0], "crouch") === true);
```

（若 `coverBlocks` 未导出则导出。）

- [ ] **Step 2: 从 object_52 网格量 Z：天花板 = 打印高度 × 比例；家具按连通块 Z 跨度。第一人称 `rebuildCovers` 在每个 walk 垫上方铺天花板。**

- [ ] **Step 3: 站立上视：从室内一点沿 +Z 的遮挡距离 ≤ ceilingM。截图第一人称抬头，应看到顶，不是天空雾色。**

- [ ] **Step 4: `node tests/run.js` 与叠图仍过。矮箱平面尺寸与模型沙发/柜误差目视可对（A6 电梯框 ≤25%）。**

---

### Task 6: 总验收收口

**Files:**
- Modify: `docs/需求.md` R22、`docs/设计.md` 2b、`docs/业务说明.md` §7

- [ ] **Step 1:** `python tmp-maps/qa_overlay.py` 与 `node tests/run.js` 全绿。

- [ ] **Step 2: 检查单（缺勾不准报完成）**

- [ ] A1 叠图 IoU（含两侧楼内廊）
- [ ] A2 六个标记
- [ ] A3 俯视不是彩盒
- [ ] A4 西廊通浮力廊、东廊通黑室廊
- [ ] A5 天花板与层高
- [ ] A6 掩体 zh 与平面大小
- [ ] 花园不可走；西廊视线 > 10m
- [ ] 文档一致；未提交 3MF

---

## 非目标（本计划不做）

- 不把 55MB 三角网直接送进浏览器。
- 不还原浮力深坑大厅、黑室大机器厅、蓝区、离心、花园。
- 不恢复手摆七字常量地图。
