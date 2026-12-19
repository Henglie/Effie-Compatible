# Changelog

## 0.0.1 — 2026-12-19

- 首个公开版本，提供 `main.js`、`manifest.json`、`styles.css`、`LICENSE`、`NOTICE` 发布资产。
- 新增：Effie 标注、注释、代码块输入转换；可选粘贴转换和选区转换命令。
- 新增：保留 `++评论++` 源码的实时预览、阅读视图渲染。
- 新增：斜杠标记面板、格式和插入命令、统计、打字机模式。
- 新增：默认启用的 Effie 编辑快捷键预设（29 个键位），支持逐项禁用或整体关闭。
- 修复：安装后快捷键预设默认关闭导致开箱即用时快捷键全部无效；现默认启用（仍可在设置中关闭）。
- 新增：中英双语设置与说明、Apache-2.0 许可和第三方声明。
- 文档：新增 8 张真实 Obsidian 1.13.7 截图与可复现的 `tools/screenshots.mjs`；新增 `介绍文章.md`、`docs/effie-comparison.md`（Effie 功能对照）、`docs/effie-reference.md`（Effie Windows 快捷键与私有标记全表及本插件逐条处理）。
- 限制：评论仅支持同一行内成对语法；不导入 Effie 归档或提供思维导图、AI、EffieSheet；不解码 `.effie` 私有富对象。
