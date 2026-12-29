# AI 开发轨迹（AI Development Trace — 加分项 2）

本文件如实记录从原始需求拆解、架构实现、测试排错、数值校准到自动化验收的完整 AI 工程开发轨迹。

## 阶段 1：需求拆解、数据契约与起始模板搭建
- **动作**：编写 `01_prompt/game_design_spec.md`（三轮需求与只读契约）、`02_starter_and_assets/tactical_config.json`（全量数据驱动配置）与 `sector_layout.svg`（`960×680` 矢量战术蓝图）。
- **起始工程**：构建独立 `starter_template`（PlayCanvas + Vite + TS + 分包配置），新增零依赖递归防空壳测试 `test/anti_shell.test.mjs`（扫描 `src/**/*.ts`）。
- **验证**：`starter_template` `tsc --noEmit` 0 错、`vite build` 0 警告（应用 `4.53 kB` + `playcanvas-vendor` `2,125.68 kB`）、`test:anti-shell` 预期返回退出码 `1`。

## 阶段 2：无 DOM 确定性战斗核与 30 条单测开发
- **动作**：从零实现 `prng.ts`（Mulberry32 + `deepFreeze`）、`geometry.ts`（AABB 推出、连续线段扫掠、LOS 遮挡、切向绕掩体）、`config.ts`、`types.ts`、`world.ts`（三类掩体破坏/连锁爆炸、三武器弹匣/过热/破甲、翻滚耐力无敌帧、4 类 AI 与双阶段 Boss）、`botStrategy.ts`（纯输入零作弊策略）及 `world.test.ts`（30 条单测）。
- **排错与收敛**：
  1. 首次运行 `vitest` 27/30 通过，暴露 3 项真实问题：`#07` 光束过期后断言时机、`#15` `flanker` 无 LOS 绕柱位移偏小、`#28` 初版困难度偏温和（100% 胜率）。
  2. 为 `flanker` 增加无 LOS 侧翼绕行权重，补齐分离推挤后掩体钳制、磁轨打混凝土柱不计命中逻辑与单测 `#26` 对邻近护盾墙（`shield_center`）的等离子溅射扣血断言，并结合跨版本 `balance_sim.mjs`（用 `esbuild` 内存打包兼容 Node 20/22/24/26）完成困难级数值校准，最终实现 **30/30 单测 187ms 全绿** 与 **5/5 平衡校验全绿（10 种子 70.0%、20 种子 70.0%、站桩/盲射 0%、不翻滚 20%）**。

## 阶段 3：PlayCanvas 3D 场景、Web Audio 音效与 Apple HIG HUD
- **动作**：编写 `TacticalArena3D.ts`（陡角 `1024 SHADOW_PCF3` 软阴影、3 类掩体差异化 3D 建模与深石墨装甲立柱、多组件玩家机甲与双环翻滚护盾、三层立体火球爆炸特效、掩体裁剪狙击/Boss `0.9s` 红线预警、工兵脉冲红圈、重甲前盾、Boss Phase 2 炽红超载环、视口内缩磁轨防边缘溢出与实体/材质池全销毁）、`AudioSynth.ts`（覆盖 23 种仿真事件中的 22 条程序化 Web Audio 音效映射，无头安全静默）、`Hud.ts` 与 `main.ts`（`ResizeObserver`、失焦暂停、切枪即时同步 HUD、不可配置只读 `window.__GAME_STATE__` getter、按需 `preserveDrawingBuffer`、`maxPixelRatio <= 2`）。
- **UI 迭代**：按 Apple Human Interface Guidelines 升级 `styles.css` 毛玻璃面板、语义色、胶囊进度条与 `tabular-nums` 等宽数字，实测 `vite build` 0 错 0 警告。

## 阶段 4：双验收套件、像素硬校验与干净副本复现
- **动作**：编写 `rubric.json`/`RUBRIC.md`（20 条 100 分二元标准）、`agent_playtest_guide.md`、`e2e_playtest.mjs`（官方托管 Chromium SwiftShader 60Hz 纯黑盒驱动 + 全流程游戏时钟自适应低帧率鲁棒性 + 自动空闲端口，连续 2 遍 × 13 项 E2E，含纯 Node PNG 解码器像素硬校验、三视口含 Boss 栏单行零重叠检查与 7 张 `1280×720` 截图）、根目录 `verify.mjs` 一键复现脚本。
- **验证**：全量跑通实测（连续 2 遍 13/13 PASS、`20.0–22.5 FPS`、0 报错）、逐张目检全部 7 张截图、并在不含 `node_modules`/`dist`/`.git` 的隔离干净副本从零复现验证 0 残留进程与 `UNIQUENESS.md` 全仓 SHA-256 0 失配。
