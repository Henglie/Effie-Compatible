# 本地试用与发布范围

文件选择的权威来源是根目录 `release-files.json`，不递归打包工作区。

## 本地试用

`npm run stage` 将 `plugin` 白名单中的运行文件及许可复制到 `build/effie-compatible/`，核字节、SHA-256 和包内版本。此目录是完整本地试用插件，不是正式发布归档。将整个目录放入笔记库的 `.obsidian/plugins/`，即可由宿主加载。

运行依赖由 Obsidian 提供：`obsidian`、CodeMirror。独立解析器 `@lezer/markdown` 及其 common/highlight 依赖打包进入 `main.js`，避免依赖宿主的解析器版本；MIT 正文随 `NOTICE` 分发。不带开发依赖、调试映射、个人笔记、`data.json`、内部交接或本机启动脚本。

插件使用宿主主题，平台与架构跟随 Obsidian；已验证平台与未测项见开发说明。没有按渠道拆分的功能或额外授权文件。

## 正式发布

尚未建立 GitHub Release 或社区市场条目。获准发布后，使用相同白名单制作完整插件包；源码归档使用 `source` 白名单。每个源码目录只包含公开工程材料，构建在无内部文件的独立树中验证。

正式发布还需独立解包、宿主加载、产物哈希冻结、人工验收及发布授权。构建成功或本地暂存成功不等同于正式发布就绪。
