# 实机试玩反馈与量化评测报告（Playtest Feedback — 加分项 3）

## 1. 试玩环境与双工程包体透明度
- **测试环境**：Node.js `v26.14.0` · npm `11.21.3`（支持 `>=20.11 <21 || >=22`），Playwright `1.66.1` 官方托管 Chromium（SwiftShader 无独显软渲染，Windows 10/11 `x64`）。
- **构建产物（0 错误、0 块体积警告）**：
  - `02_starter_and_assets/starter_template`：应用代码 `4.53 kB`（gzip `2.09 kB`）、`index.html` `1.99 kB`、引擎分包 `playcanvas-vendor` `2,125.68 kB`（gzip `550.63 kB`）。
  - `03_reference_solution`：应用代码 `65.29 kB`（gzip `20.15 kB`）、Apple HIG 样式 `8.56 kB`（gzip `2.43 kB`）、`index.html` `7.19 kB`、引擎分包 `playcanvas-vendor` `2,125.71 kB`（gzip `550.64 kB`）。
- **SwiftShader 实测性能**：主目录连续 2 遍实测平均帧率 **`20.0 – 22.5 FPS`**，`p95FrameMs = 66.8 – 83.4 ms`，方向光阴影采用 `1024 SHADOW_PCF3`（兼顾锐利软阴影与低 CPU 开销），全程 `maxPixelRatio <= 2`，常规运行默认关闭 `preserveDrawingBuffer`（仅 `?capture=1` 或 `?e2e=1` 开启）。

## 2. 困难级 10 / 20 种子无作弊平衡试玩结果（`balance_sim.mjs`）
| 策略档案 | 样本数 | 通关数 | 通关率 | 判定目标 | 结果 |
| :--- | :---: | :---: | :---: | :--- | :---: |
| `skilled`（熟练走位+翻滚+破盾+燃料罐） | 10 种子（`202701–202710`） | 7 | **70.0%** | `[60%, 85%]` | **PASS** |
| `skilled`（扩展 20 种子 `202701–202720`） | 20 种子 | 14 | **70.0%** | `[60%, 85%]` | **PASS** |
| `standstill`（站桩不动） | 10 种子 | 0 | **0.0%** | `=== 0%` | **PASS** |
| `stationary_fire`（原地瞄准射击） | 10 种子 | 0 | **0.0%** | `=== 0%` | **PASS** |
| `no_roll`（走位射击但禁用翻滚） | 10 种子 | 2 | **20.0%** | `<= 20%` | **PASS** |

- **节奏反馈**：20 种子胜局平均耗时 **`52.9s`**（中位 **`52.2s`**），`Sector 1` 暴毙数为 **`0`**（所有失败均发生在 Sector 2/3 高压交叉火力或 Boss 二阶段），充分体现「高难度但公平可学」的困难级射击曲线。

## 3. 连续 2 遍黑盒 Playwright 实机试玩结果（`e2e_report.json`）
- **Run 1**：**13 / 13 PASS** · `FPS=22.5`（`p95=83.4ms`）· 轨迹采样 `1355` 点 · 胜利战绩 `8991` 分 / `24` 杀 / `52.85s`（`2` 次尝试）· 战败实测 `4` 杀 `743` 分（`8.217s`）+ `R` 重开清零 · `orangeBlastPx=8324` · `purpleSniperPx=43` · `redLaserArenaPx=1403` · `crimsonBossPx=8264` · `edgeCyanOverflowPx=0` · Boss 三视口单行零重叠（`minGapPx=190/64/24`）· `consoleErrors=[]`, `pageErrors=[]`, `failedRequests=[]`。
- **Run 2**：**13 / 13 PASS** · `FPS=20.0`（`p95=66.8ms`）· 轨迹采样 `1995` 点 · 胜利战绩 `9147` 分 / `24` 杀 / `45.667s`（`3` 次尝试）· 战败实测 `3` 杀 `518` 分（`10.75s`）+ `R` 重开清零 · `orangeBlastPx=8012` · `purpleSniperPx=373` · `redLaserArenaPx=1333` · `crimsonBossPx=14808` · `edgeCyanOverflowPx=0` · Boss 三视口单行零重叠（`minGapPx=190/64/24`）· `consoleErrors=[]`, `pageErrors=[]`, `failedRequests=[]`。
- **隔离干净副本复现**：将全部非忽略交付文件复制至不含 `node_modules`/`dist`/`.git` 的隔离临时目录，从零执行 `node verify.mjs` 一次跑通（`exit 0`、0 警告、2/2 runs × 13/13 PASS、临时目录已清空）。

## 4. 全部 7 张 `1280×720` 实测截图逐张人工目检记录
1. **`01_title.png`**：Apple HIG 深色液态毛玻璃标题面板居中清晰，副标题单行无断字，6 项键鼠映射双列对齐，蓝白胶囊主按钮高对比度，背景 3D 工业要塞自然虚化。
2. **`02_sector1_combat.png`**：Apple HIG 语义色胶囊 HUD（左上 `ARMOR HP 100/100` / `STAMINA 100` / `MAGAZINE 20/24`、右上 `SECTOR 1/3` / `HOSTILES 8`、底部 `1 CARBINE` 高亮自洽）三视口零重叠；6 根深石墨装甲立柱+细琥珀镶边、受损闪白中央护盾墙与头顶血条、6 桶红黄燃料罐、中场交火中的紫色狙击手/黄色工兵/左右橙色突击兵及多组件玩家重装机甲清晰可辨（量化色 `117/123`，帧差 `40.46%/39.54%`）。
3. **`03_barrel_chain_shield.png`**：磁轨狙（`3 RAILGUN` 高亮、弹匣 `2/5` 完全自洽）击碎中央护盾墙后引爆双燃料罐，亮青磁轨光束与两团相交的 `4.5u` 三层立体火球+冲击波环连锁爆炸同帧定格（`orangeBlastPx=8324/8012`、`edgeCyanOverflowPx=0`），上方两面护盾墙同步受创变暗红掉血。
4. **`04_sector2_heavy_sniper.png`**：`SECTOR 2 / 3`（`SCORE 2108`、`COMBO 3.00x`、`HOSTILES 9`、`2 PLASMA` 高亮且 `PLASMA HEAT 14%` 自洽），两台重甲盾兵亮青正面重盾与橙色血条、左上紫色圆锥狙击手笔直贯穿全场的亮红 `0.90s` 预警激光线、中间黄色工兵、右上突击兵及满耐力交火中的玩家机甲与飞行亮青等离子球同框（`purpleSniperPx=43/373`、`redLaserArenaPx=1403/1333`），HUD 净空 `536px` 且零遮挡。
5. **`05_boss_phase2.png`**：顶部 `WARDEN-IX 指挥机甲` + `PHASE 2 // OVERDRIVE` 红色胶囊血条三视口单行零遮挡（`3 RAILGUN` 高亮、`MAGAZINE 3/5` 自洽）；左下无遮挡 Boss 核心切换炽红过载并展开震荡波红环与双增援红环，亮青磁轨光束横向穿透 Boss 并在左下混凝土柱前精确截断，四边 `edgeCyanOverflowPx=0`。
6. **`06_gameover_result.png`**：`机体损毁 MISSION FAILED` 毛玻璃结算面板完整呈现 Run 2 真实交火战绩（`3` 杀 / `518` 分 / `10.8s` / `SHIELDS BROKEN 2` / `BARREL BLASTS 5 (链1)` / `BOSS PHASE 2: NO`）与 `REDEPLOY [R]` 按钮，与 `e2e_report.json` Run 2（`gameoverSec=10.75s`）精确一致。
7. **`07_victory_result.png`**：`清剿胜利 MISSION COMPLETE` 毛玻璃结算面板完整呈现 Run 2 3 战区全清战绩（`24` 杀 / `9147` 分 / `45.7s` / `SHIELDS BROKEN 4` / `BARREL BLASTS 6 (链1)` / `BOSS PHASE 2: YES`），与 `e2e_report.json` Run 2（`winSec=45.667s`）精确一致，重开后全状态干净归零。

## 5. 实玩中发现并已现场闭环的调优项
- **已修复**：修复标题卡片副标题末字换行；升级 `window.__GAME_STATE__` 为不可配置只读 getter + 递归 `deepFreeze`；切枪即时同步 HUD 消除 1 帧滞后；修复磁轨狙打混凝土柱误计 `shotsHit` 与分离推挤后单帧贴柱微穿模；补齐单测 `#26` 对邻近护盾墙（`shield_center`）的等离子溅射扣血断言；Boss/狙击红线按掩体裁剪、磁轨光束视口内缩实现四边 `0px` 边缘溢出、阴影调优 `1024 PCF3`、深石墨立柱+多组件机甲+立体三层火球爆炸特效、世界血条避让毛玻璃 HUD、动态材质同步 `destroy()`；`e2e_playtest.mjs` 升级 60Hz `setInterval` + 全链路游戏仿真时钟自适应（含 `s2EnteredSimSec` 与 `lastRailSimSec`，兼容 1–2 FPS 弱机 CI）+ 自动空闲端口，并新增 `E2E-07/08/09` 硬校验；`verify.mjs` 消除 Node 26 `DEP0190` 警告并自动输出含 `Node / npm / Platform` 环境头与完整平衡段的脱敏 `build.log` 与 `unit_test.log`。
- **环境说明**：本轮全量实测及干净副本从零复现均在 Windows 10/11 x64（Node `v26.14.0`）本地完成；极简 Linux 容器复现时按 `README.md` 预先安装 Chromium 系统动态库（`playwright install --with-deps chromium`）即可。
