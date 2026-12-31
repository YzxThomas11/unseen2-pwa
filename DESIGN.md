# Unseen 2 PWA 设计契约

## 产品范式
日常高频学习工具（参考 Apple HIG / Linear / ChatGPT 的原生克制纪律）。

## 色彩与表面阶梯
- 白天模式：`--bg-canvas: #F5F5F7` / `--bg-surface: #FFFFFF` / `--bg-subtle: #ECECF0`
- 黑夜模式：`--bg-canvas: #0D0D0F` / `--bg-surface: #18181B` / `--bg-subtle: #242429`
- 单一强调色：`--accent: #2563EB`（黑夜模式 `#60A5FA`）
- 语义标签线框：求助 `#DC2626`、心得分享 `#CA8A04`、有趣轶事 `#0284C7`

## 排印与控件纪律
- 系统原生字体栈（`-apple-system`, `PingFang SC`, `Noto Sans SC`）
- 数字统一使用 `font-variant-numeric: tabular-nums`
- 顶层根页面采用左上角加粗大标题（`28px–32px`）；二级阅读器/详情抽屉采用紧凑行内标题与左侧返回键
- 无中点 `·` 拼接、无装饰性胶囊灯、无冗余图标底框、无解释性长副标题；分组说明仅放组外脚注
- 单屏最多 1 个高对比实心主按钮
