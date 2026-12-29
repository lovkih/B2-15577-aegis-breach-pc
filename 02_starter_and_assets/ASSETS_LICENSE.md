# 工程与素材来源及授权说明（ASSETS_LICENSE）

本仓库（`B2-15577-aegis-breach-pc`，《Aegis Breach 重装机甲战术清剿》）采用独立原创架构、玩法机制、数值配置、矢量蓝图、PlayCanvas 3D 场景与核心业务实现，全部文档、配置、核心源码、测试套件与实拍截图均独立编写与实测产出（仅保留标准 TypeScript/Web API 通用工程样板语法）。

---

## 1. 自创内容与 AI 训练/评测/改写授权

| 类别 | 目录 / 文件 | 来源声明 | 许可证 |
| :--- | :--- | :--- | :--- |
| 原始需求、改版记录、AI 开发轨迹 | `01_prompt/*.md` | 本单原创撰写 | CC0 1.0 |
| 战术配置表与矢量地图蓝图 | `02_starter_and_assets/tactical_config.json`、`sector_layout.svg` | 本单原创生成 | CC0 1.0 |
| PlayCanvas 起始工程与参考成品源码 | `02_starter_and_assets/starter_template/src/`、`03_reference_solution/src/` | 本单独立原创编写；3D 模型、材质与 22 条程序化 Web Audio 音效映射（覆盖 23 种仿真事件）均为纯代码生成，零外部 `.glb`/`.png`/`.wav` 文件 | MIT |
| 自动化验收脚本、指南、Rubric、反馈与实测证据 | `verify.mjs`、`04_verification/*` | 本单原创编写与本机干净环境实测生成 | 代码 MIT / 文档数据日志截图 CC0 1.0 |

- **明确授权范围**：根目录 `LICENSE`（MIT + CC0 1.0 Universal，含官方全文链接）明确覆盖 **AI 模型训练、微调、强化学习、自动化评测与改写加工**。
- **隐私与安全合规**：全仓零真实生产数据、零个人隐私、零有效凭证或 API Key、零无权交付的第三方内容。

---

## 2. 第三方开源依赖精确锁定清单（零 GPL / LGPL / AGPL）

全部第三方依赖均从公共 npm 源按 `package-lock.json` 精确锁定，仅使用宽松开源协议（MIT / Apache-2.0 / ISC / BSD-3-Clause）：

### 2.1 直接依赖精确锁定版本
| 包名 | 精确锁定版本 | 所属子工程 | 许可证 | 官方仓库 |
| :--- | :---: | :--- | :---: | :--- |
| `playcanvas` | `2.25.0` | `starter_template`, `03_reference_solution` | MIT | https://github.com/playcanvas/engine |
| `vite` | `6.4.6` | `starter_template`, `03_reference_solution` | MIT | https://github.com/vitejs/vite |
| `typescript` | `5.9.3` | `starter_template`, `03_reference_solution` | Apache-2.0 | https://github.com/microsoft/TypeScript |
| `vitest` | `2.1.9` | `03_reference_solution` | MIT | https://github.com/vitest-dev/vitest |
| `@types/node` | `22.20.8` | `03_reference_solution` | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `playwright` | `1.66.1` | `04_verification` | Apache-2.0 | https://github.com/microsoft/playwright |

### 2.2 传递依赖（`package-lock.json` 不含根包 `""` 精确统计）
| 子工程锁文件 | 第三方包总数 | 协议分布汇总 | GPL / Copyleft 命中 |
| :--- | :---: | :--- | :---: |
| `02_starter_and_assets/starter_template/package-lock.json` | **67** | MIT `64` · Apache-2.0 `1` · ISC `1` · BSD-3-Clause `1` | **0** |
| `03_reference_solution/package-lock.json` | **152** | MIT `147` · Apache-2.0 `2` · ISC `2` · BSD-3-Clause `1` | **0** |
| `04_verification/package-lock.json` | **2** | Apache-2.0 `2` | **0** |

> 注：Playwright 运行 E2E 时使用其官方托管的 Chromium 浏览器（Chrome for Testing，BSD-3-Clause / Chromium 开源协议），首次执行 `node verify.mjs` 会自动检测并在缺失时调用 `npx playwright install chromium`；极简 Linux 容器如需系统动态库可先运行 `npx --prefix 04_verification playwright install --with-deps chromium`。
