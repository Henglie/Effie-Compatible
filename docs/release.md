# 本地试用与发布范围

文件选择的权威来源是根目录 `release-files.json`，不递归打包工作区。

## 本地试用

`npm run stage` 将 `plugin` 白名单中的运行文件及许可复制到 `build/effie-compatible/`，核字节、SHA-256 和包内版本。此目录是完整本地试用插件，不是正式发布归档。将整个目录放入笔记库的 `.obsidian/plugins/`，即可由宿主加载。

运行依赖由 Obsidian 提供：`obsidian`、CodeMirror。独立解析器 `@lezer/markdown` 及其 common/highlight 依赖打包进入 `main.js`，避免依赖宿主的解析器版本；MIT 正文随 `NOTICE` 分发。不带开发依赖、调试映射、个人笔记、`data.json`、内部交接或本机启动脚本。

插件使用宿主主题，平台与架构跟随 Obsidian；已验证平台与未测项见开发说明。没有按渠道拆分的功能或额外授权文件。

## 0.0.1 发布（2026-12-19）

- GitHub Release：<https://github.com/Henglie/Effie-Compatible/releases/tag/0.0.1>，tag `0.0.1` 与 `manifest.json` 版本一致。
- 资产来自 `build/effie-compatible/`：`main.js`、`manifest.json`、`styles.css`、`LICENSE`、`NOTICE`；与 `npm run check` 后根目录同名文件逐字节一致。
- 安装方式：把资产放入 `<笔记库>/.obsidian/plugins/effie-compatible/`，重启后在第三方插件中启用。需手动安装，尚未上架社区插件市场。

## 正式发布

社区插件市场条目尚未建立。源码归档使用 `source` 白名单，已包含 `介绍文章.md` 与 `docs/`（含 `docs/screenshots/`、`docs/effie-comparison.md`、`docs/effie-reference.md`）；每个源码目录只包含公开工程材料，构建在无内部文件的独立树中验证。

后续版本发布仍需独立解包、宿主加载、产物哈希冻结与发布授权。构建成功或本地暂存成功不等同于发布就绪。
