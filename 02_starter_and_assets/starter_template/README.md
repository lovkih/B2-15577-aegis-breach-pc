# Aegis Breach — Starter Template（起始工程）

本目录为评测题发题方提供给被测模型 / 开发者的**独立起始工程**（仅包含 PlayCanvas + Vite + TypeScript 最小场景骨架、基础移动循环与 `window.__GAME_STATE__` 只读快照契约桩）。

## 发题边界说明
- **发题材料**：`01_prompt/game_design_spec.md` + `02_starter_and_assets/`（含本起始工程、`tactical_config.json`、`sector_layout.svg`、`ASSETS_LICENSE.md`）。
- **评判参考与验收**：`03_reference_solution/` 与 `04_verification/` 仅供评测侧作为参考实现与黑盒验收套件使用，发题时不对被测者泄露。

## 运行命令
```bash
npm ci
npm run typecheck
npm run build
npm run preview
```

## 防空壳自检（Anti-Shell Guard）
```bash
npm run test:anti-shell
```
原始未实现的起始模板执行上述命令**预期退出码为 `1`**（明确指出未实现护盾墙破坏、燃料罐连锁爆炸、狙击手预警/LOS 与双阶段 Boss），防止空壳模板被误判过关。
