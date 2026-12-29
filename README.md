# Aegis Breach（重装机甲战术清剿）— PlayCanvas 3D 俯视角射击（困难）

本仓库（`B2-15577-aegis-breach-pc`）为面向 AI 模型训练、评测与基准测试构建的完整浏览器原生 **PlayCanvas 3D 俯视角战术射击（困难级）** 游戏开发题与参考实现，采用独立原创架构、玩法机制、数值配置与核心业务实现，纯静态离线运行、零外部 CDN/云编辑器依赖。

---

## 仓库结构与发题边界

- **发题材料（给被测模型 / 开发者）**：
  - `01_prompt/game_design_spec.md` — 3 轮原始需求、掩体/武器/AI/Boss 规格与只读 `window.__GAME_STATE__` 契约
  - `01_prompt/design_revisions.md` — 【加分 1】设计改版记录（Rev 0.1 → 1.2）
  - `01_prompt/ai_dev_trace.md` — 【加分 2】AI 完整工程开发轨迹
  - `02_starter_and_assets/starter_template/` — 独立可 0 警告构建的 PlayCanvas + Vite + TS 起始工程（含防空壳自检 `test/anti_shell.test.mjs`）
  - `02_starter_and_assets/tactical_config.json` — 全量数据驱动战术配置表
  - `02_starter_and_assets/sector_layout.svg` — 原创 `960×680` 工业要塞矢量蓝图
  - `02_starter_and_assets/ASSETS_LICENSE.md` — 精确锁定版本与 67/152/2 传递依赖宽松协议审计
- **参考成品与双验收套件（评测侧使用）**：
  - `03_reference_solution/` — 完整可玩 PlayCanvas 3D 困难级参考成品 + 无 DOM 确定性战斗核 + 30 条无作弊单测 + Apple HIG 毛玻璃 HUD + 22 条程序化 Web Audio 音效映射（覆盖 23 种仿真事件）
  - `04_verification/` — 可执行验证（`e2e_playtest.mjs`, `balance_sim.mjs`, `verify.mjs`）+ Agent 试玩指南（`agent_playtest_guide.md`）+ 20 条 100 分二元 Rubric（`rubric.json`, `RUBRIC.md`）+ 【加分 3】实机试玩反馈（`playtest_feedback.md`）+ 脱敏实测日志与 7 张 `1280×720` 截图
- **根目录追溯与合规文件**：`verify.mjs`、`TRACEABILITY.md`、`UNIQUENESS.md`（全仓 SHA-256 校验清单）、`LICENSE`（MIT + CC0 1.0 训练改写授权）、`.gitattributes`（全仓 UTF-8 LF）。

---

## 运行环境与真一键复现

- **环境要求**：`Node.js >= 20.11`（推荐 Node 20 LTS，兼容 Node 22/24/26，不兼容 Node 21）+ `npm >= 10`，纯离线本地运行，无需独显（兼容 Chromium SwiftShader）。

### 方式一：根目录真一键全链路验收（推荐）
```bash
node verify.mjs
```
该命令自动依次执行：Node 版本校验 → 三个子工程 `npm ci` → Playwright 官方托管 Chromium 检查/安装 → 起始模板 `typecheck` + 0 警告 `build` + 防空壳守卫（预期 exit 1）→ 参考成品 `typecheck` + 0 警告 `build` → **30/30 Vitest 单测** → **10/20 种子困难级平衡模拟（5/5 PASS）** → **连续 2 遍 × 13 项 Playwright SwiftShader E2E（0 报错、0 残留进程）**。

> - 极简 Linux 容器如缺少 Chromium 系统动态库，先执行一次：`npm --prefix 04_verification ci && npx --prefix 04_verification playwright install --with-deps chromium`。
> - 依赖已安装时可加 `node verify.mjs --skip-ci` 跳过重复安装。

### 方式二：手动启动参考成品试玩
```bash
npm --prefix 03_reference_solution ci
npm --prefix 03_reference_solution run typecheck
npm --prefix 03_reference_solution test
npm --prefix 03_reference_solution run build
npm --prefix 03_reference_solution run preview
```

---

## 核心实测摘要
- **单元测试**：`30 / 30 PASS`（`187ms`，零作弊、600 步位精确确定性、`tactical_config.json` 深度一致、混凝土柱不误计命中、等离子溅射同时验证邻近敌军与护盾墙扣血）。
- **困难平衡**：10 种子熟练通关率 **`70.0%` (`7/10`)**，20 种子 **`70.0%` (`14/20`)**，平均胜局 **`52.9s`**（中位 **`52.2s`**，`0` 局 Sector 1 暴毙），站桩与原地盲射基线均 **`0.0%`**，禁用翻滚基线 **`20.0%` (`2/10`)**。
- **端到端试玩**：Playwright `1.66.1` 官方托管 Chromium（SwiftShader）连续 2 遍 **`13 / 13 PASS`**（全链路游戏仿真时钟自适应，兼容低帧率无 GPU CI 与自动空闲端口），帧率 **`20.0 – 22.5 FPS`**，含常规 HUD 与 Boss 战 `#hud-boss-bar` 三视口（`1280×720` / `1024×768` / `800×600`）单行零溢出零重叠、`0px` 光束画布边缘溢出、双罐立体连锁爆炸与 Sector 2 重甲+狙击红线像素硬校验、`console.error = 0`、`pageerror = 0`。
- **授权与合规**：代码 MIT、非代码资产与测试文档/截图 CC0 1.0，明确覆盖 AI 模型训练、评测与改写加工；零 GPL 依赖、零敏感数据。
