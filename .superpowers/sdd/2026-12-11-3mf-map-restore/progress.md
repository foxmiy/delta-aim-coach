# 2026-12-11 3mf-map-restore

Ruling: 当前工作区实施，不自动 commit。
- Task1 overlay: composite IoU 0.9985, 六标记命中
- Task2 grid catalog + fromCatalog zh/ceilingM/topImage
- Task2b 浮力南口 + 黑室独立廊拼接，廊心可走通
- Task3 core-top.png 俯视贴图，彩盒地板已去掉
- Task4 glass/window/door + landmarks 从可行走格取样
- Task5 ceilingM 4.716，墙/电梯 zh=ceilingM，矮箱 0.55，上视 clipUp
- Task6 文档 R22 / 设计 2b / 业务说明 §7；node tests/run.js 全绿

验收: A1 合成 IoU 0.9985；A2 六标记；A3 俯视模型灰+浮力黄+黑室白；A4 BFS 连通；A5 4.716m；A6 电梯到顶、矮箱可越过。
