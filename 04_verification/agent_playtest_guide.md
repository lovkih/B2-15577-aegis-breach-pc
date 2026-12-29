# Agent 试玩方案与操作观测指南：《Aegis Breach 重装机甲战术清剿》

## 1. 试玩环境启动
```bash
npm --prefix 03_reference_solution ci
npm --prefix 03_reference_solution run build
npm --prefix 03_reference_solution run preview
```
浏览器访问启动后的本地预览地址（如需截屏分析附加 `?capture=1&seed=202701`）。

## 2. 键鼠控制映射
- **开局**：点击 `#btn-start` 进入 Sector 1。
- **移动**：`W / A / S / D` 或方向键 8 向移动（速度 `8.4 u/s`）。
- **瞄准与射击**：移动鼠标（窗口级实时投影至地面）并按住鼠标左键射击。
- **武器切换**：`1` 动能卡宾（24 发弹匣）、`2` 等离子重炮（0–100 热量与 `1.8u` 溅射）、`3` 破甲磁轨狙（5 发弹匣、穿透 2 敌、1.5× 破盾、重甲前盾 65% 穿透），或 `Q / E` 循环切枪，也可点击 `#weapon-bar` 按钮。
- **换弹与重开**：战斗中按 `R` 手动换弹；结算界面（`victory` / `gameover`）按 `R` 或点击 `#btn-restart` 重开。
- **战术翻滚**：`Space` 或 `Shift`，消耗 `40` 耐力获得 `0.26s` 无敌帧并高速突进（`20.5 u/s`）。
- **暂停与静音**：`P` / `Esc` 切换暂停（窗口失焦自动暂停），`#btn-mute` 切换合成音效开关。

## 3. 困难级通关目标与战术要点
1. **利用环境破坏**：优先用破甲磁轨狙或等离子炮击碎阻挡射界的 `120 HP` 冰蓝护盾墙；敌军靠近 `barrel_1..6` 时射击燃料罐触发 `4.5u` 范围 `115` 破甲真伤与 `0.14s` 连锁爆炸。
2. **应对 4 类协同 AI**：
   - 看到狙击手亮红激光预警（`0.90s`）时，躲入混凝土柱打断 LOS 或在最后 `0.25s` 锁定窗口按 `Space` 翻滚；
   - 优先拦截高速自爆工兵（`sapper`），远离其引爆红圈；
   - 对抗正面 `75%` 减伤的重甲盾兵（`heavy`），使用燃料罐真伤、绕侧翼或 `3` 号破甲磁轨狙击杀，受伤时拾取其必掉的 `+22 HP` 修复包。
3. **击败 Sector 3 双阶段 Boss（`WARDEN-IX`，`640 HP`）**：
   - 血量降至 `<= 50%`（`320 HP`）时进入 `PHASE 2 // OVERDRIVE`，保持 `> 6.5u` 距离规避震荡波并清理召唤的 2 名自爆工兵，借翻滚无敌帧穿过 5 发交叉扇形弹幕完成肃清。

## 4. 只读观测契约 `window.__GAME_STATE__`
每帧更新且递归 `Object.freeze` 不可篡改，供视觉/状态 Agent 零侵入评测：
- 顶层：`mode`, `seed`, `elapsedSec`, `sector`, `score`, `combo`, `comboTimer`, `kills`, `muted`, `pendingSpawns`, `enemyProjectiles` (`x, z, vx, vz`), `medkits`, `medkitList` (`x, z`), `explosions`, `beams`
- `player`：`x, z, aimRad, hp, maxHp, stamina, maxStamina, weapon, ammo, maxAmmo, reloading, reloadTimer, heat, maxHeat, overheated, overheatTimer, rolling, rollTimer, invulnTimer`
- `covers[]`：`id, kind, x, z, hp, maxHp, intact, detonating, sx?, sy?`
- `enemies[]`：`id, kind, x, z, hp, maxHp, facingRad, phase, telegraphTimer, active, sx?, sy?`
- `boss`：`active, hp, maxHp, phase, x, z`
- `stats`：`shieldWallsBroken, barrelsDetonated, chainDetonations, bossPhase2Triggered, medkitsCollected, shotsFired, shotsHit`

## 5. 评分执行
按 `04_verification/rubric.json`（及 `RUBRIC.md`）逐项二元打分（满分 100 分），或执行根目录 `node verify.mjs` 一次性自动核验全部 17 项自动化条目并生成 7 张 `1280×720` 截图供剩余视觉条目目检。
