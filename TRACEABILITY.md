# 需求—实现—验收全链路追溯矩阵（TRACEABILITY）

## 1. 平台 5 条官方验收标准逐条映射

| 官方标准 | 核心要求 | 对应交付物路径 | 验证方式与硬门槛达标结果 |
| :---: | :--- | :--- | :--- |
| **标准 1** | 一道完整的「俯视角射击·PlayCanvas」题：原始需求、起始工程/素材、运行环境、参考成品齐全 | `01_prompt/`（含 2 项加分）、`02_starter_and_assets/`（起始工程+配置+SVG+授权）、`03_reference_solution/`（参考成品+锁文件）、`04_verification/`（双验收+加分 3）、`README.md`、`verify.mjs` | 四部分及全部 3 项加分材料齐备于单仓库 |
| **标准 2** | 参考工程能在所述环境运行，游戏可玩、任务可验收 | `02_starter_and_assets/starter_template/`、`03_reference_solution/`、`04_verification/build.log`、`04_verification/screenshots/01..07.png` | 双工程 `tsc --noEmit` + `vite build` 退出码 `0`（0 警告）；WebGL 软渲染可玩通关 3 战区并击败双阶段 Boss |
| **标准 3** | 至少一种验收材料（可执行测试或 Agent 试玩含 rubric），两种更佳 | 可执行：`world.test.ts`（30 单测）+ `balance_sim.mjs` + `e2e_playtest.mjs` + `verify.mjs`；Agent 试玩：`agent_playtest_guide.md` + `rubric.json` / `RUBRIC.md`（20 条二元 100 分） | **两种验收材料全部齐备**，且含 `starter_template` 防空壳自检（预期 exit 1） |
| **标准 4** | 每项验收对应原始需求，有明确达标条件 | 本表第 2 节 + `04_verification/unit_test.log` + `04_verification/balance_report.json` + `04_verification/e2e_report.json` | 30/30 单测、5/5 困难平衡（10 种子 `70%` / 20 种子 `70%` / 站桩 `0%`）、连续 2 遍 13/13 E2E、0 `console.error` / 0 `pageerror` |
| **标准 5** | 附工程与素材来源及授权说明 | `LICENSE`（MIT + CC0 1.0）、`02_starter_and_assets/ASSETS_LICENSE.md`、`UNIQUENESS.md` | 锁定版本与 67/152/2 传递依赖零 GPL、明确 AI 训练与改写授权、全仓 SHA-256 0 失配、零隐私凭证 |

---

## 2. 原始需求条款 ↔ 代码实现 ↔ 测试/Rubric 逐项追溯

| 需求条款 | 规格摘要 | 源码实现位置 | 单元测试 | E2E / 平衡脚本 | Rubric 编号 |
| :--- | :--- | :--- | :---: | :---: | :---: |
| 1.1 竞技场与确定性 | `48×34`、`dt=1/60s`、`Mulberry32` 同种子一致 | `sim/config.ts`, `sim/prng.ts`, `sim/world.ts` | `#01, #02, #04, #05` | `E2E-04` | `FUN-01`, `QNT-01` |
| 1.2 混凝土柱 | 6 座不可破坏，阻挡移动/子弹/LOS | `sim/geometry.ts`, `sim/world.ts`, `pc/TacticalArena3D.ts` | `#05, #07` | `E2E-07` | `VIS-03`, `FUN-02` |
| 1.2 护盾墙（`120 HP`） | 4 座可击碎，破碎开放通道与 LOS | `sim/world.ts` (`applyDamageToCover`), `pc/TacticalArena3D.ts` | `#08` | `E2E-07` (`03` 截图) | `VIS-03`, `FUN-03` |
| 1.2 燃料罐（`4.5u` 连锁） | 6 桶引爆 `115` 真伤，`0.14s` 连锁邻近燃料罐 | `sim/world.ts` (`detonateBarrel`, `updateBarrelChains`) | `#09` | `E2E-07` (`orangeBlastPx>3000`) | `VIS-03`, `FUN-04` |
| 1.3 三武器与资源循环 | 卡宾 24 发换弹 / 等离子过热溅射 / 磁轨狙穿透破盾 | `sim/world.ts`, `main.ts`, `ui/Hud.ts` | `#10, #11, #12, #14, #26, #27` | `E2E-05` | `FUN-05` |
| 1.3 翻滚、暂停与扫掠 | 40 耐力 `0.26s` 无敌帧、`P/Esc` 暂停、贴脸 100% 命中 | `sim/geometry.ts`, `sim/world.ts`, `main.ts` | `#06, #13, #22` | `E2E-04, E2E-05, E2E-06` | `FUN-02`, `FUN-06` |
| 2.1 四类协同敌军 AI | 突击绕柱 / 狙击 `0.90s` LOS 打断 / 工兵自爆 / 重甲正面 75% 减伤+血包 | `sim/world.ts` (`updateEnemies`), `sim/geometry.ts` | `#15, #16, #17, #18, #19, #20, #27` | `E2E-08` (`04` 截图) | `VIS-04`, `FUN-07` |
| 2.2 三战区与双阶段 Boss | 3 战区 `1.0s` 预警环、Boss `<=50%` 切 Phase 2 + 震荡波 + 召工兵 | `sim/world.ts` (`loadSector`, `triggerBossPhase2`) | `#21, #23, #24, #25` | `E2E-09, E2E-10, E2E-11` (`05/06/07` 截图) | `VIS-04`, `FUN-08`, `FUN-09` |
| 2.3 困难级平衡 | 10/20 种子熟练 `[60%, 85%]`，站桩/盲射 `0%`，不翻滚 `<=20%` | `sim/botStrategy.ts`, `04_verification/balance_sim.mjs` | `#28, #29, #30` | `balance_sim.mjs` (5/5 PASS) | `QNT-02` |
| 3.1–3.3 渲染、音效与契约 | 软阴影、Apple HIG HUD（含 Boss 栏）三视口单行零重叠、22 条程序化音效、`deepFreeze` 不可配置 getter 契约 | `pc/TacticalArena3D.ts`, `audio/AudioSynth.ts`, `ui/Hud.ts`, `styles.css` | `#03` | `E2E-01, E2E-02, E2E-03, E2E-09, E2E-12, E2E-13` | `VIS-01`, `VIS-02`, `VIS-05`, `QNT-03`, `QNT-04` |
