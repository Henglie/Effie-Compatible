# 本地试用与发布范围

文件选择的权威来源是根目录 `release-files.json`，不递归打包工作区。

## 0.0.9 发布（2027-01-03）

`0.0.9` 按恒烈反馈修正三项交互：表格不再使用自绘单元格编辑浮层，点击或右键任一单元格直接回到黑曜石原生 Markdown 表格源码并把光标放到该单元格；链接改为左键默认回到源码编辑（右键、`Alt+左键` 同样），仅 `Ctrl`／`Cmd+左键` 才打开或跳转；库内 `.effie` 由只读预览改为可编辑 Markdown 视图（内嵌 `media/` 图片 Blob 预览、页眉「保存」与「转换为 Markdown」、多文稿下拉切换），停止输入约 0.9 秒自动写回 `.effie`、`Ctrl+S` 立即保存，未修改文稿与全部 `media/` 资源原样保留，`.md → .effie` 导出的文件可再打开编辑并转回 Markdown，已有图片复用原名、新图片避免重名覆盖。

验证：`npm run check` **85 项单测 PASS**；真实 Obsidian 1.13.7 隔离宿主 **155 项 PASS、0 errors**（报告 `C://Users//Administrator//AppData//Local//Temp//effie-host-Ywmbwt//report.json`，`pluginVersion` 0.0.9）。产物 `build/effie-compatible/` 5 文件：`main.js` `497770f3e0ef476271f8a3d63011f5bebf60c2aa4e21dc8f36db2e8f185ea3e3`、`manifest.json` `e0d56359ceb76c892b373780d69a1f136e308187b9748b3de4d77026ebf1ccbd`、`styles.css` `5a954f27aeb982b2cea7031bbb6d03a36c938ad638615c0354de788c78730618`、`LICENSE`、`NOTICE`。

`0.0.9`（提交 `ab28a9d`，tag／Release <https://github.com/Henglie/Effie-Compatible/releases/tag/0.0.9>）已公开，草稿回下载与 `gh release download` 公开回下载的 5 文件哈希均与产物一致。社区目录自动审核 **Completed（0 Error，BUILD VERIFICATION Pass）**，Current release 已为 `0.0.9`（Published Jan 2, 2027 UTC），公开页 <https://community.obsidian.md/plugins/effie-compatible> 返回 200 且含 `0.0.9`；证据 `C://Users//Administrator//AppData//Local//Temp//effie-community-0.0.9-review.txt`。

## 0.0.8 发布（2027-01-02）

`0.0.7` 加入表格单元格就地编辑（左键保持表格外观编辑，`Enter`／`Tab`／`Esc` 提交、切换与取消，右键或 `Alt+左键` 回源码改结构）、库内 `.effie` 只读预览及 `.effie ↔ .md` 双向转换（NC/ZIP + ZipCrypto + SQLite `sheet` 表纯本地实现；图片按内容哈希提取到附件目录或打包回 `media/`）。`0.0.8` 为社区目录自动审核反馈修正版：移除新增代码中的后行断言，改用节点克隆恢复单元格渲染，`window` 替代 `globalThis`。

`0.0.7`（提交 `61b260d`）与 `0.0.8`（提交 `ebd39c2`）均已提交推送并发布 GitHub Release；两版 tag／Release 与 5 文件资产均保留。`0.0.8` 资产 SHA-256：`main.js` `c0cf5a6f95af92dc4e7a168dfee4e78e7a5cc8d11ae4b95d4c84d86754be7c84`、`manifest.json` `1db04a8ddd91a7d04970373231f5cbe2df83ba9a3a90eee05211fd10d8f6acf7`、`styles.css` `c9bc56ed973931764f92950d4d136035c065c422059a8f14ddcd9a764d1ccd4e`、`LICENSE`、`NOTICE` 与历史一致。社区目录 `0.0.8` 自动审核 **Completed**（0 Error，BUILD VERIFICATION Pass），Current release 已为 `0.0.8`；`0.0.7` 审核因 iOS 后行断言与 `innerHTML` 赋值报 2 个 Error，未上架。

## 0.0.6 发布（2026-12-30）

`0.0.6` 在保留符号模式下补齐块级渲染：GFM 表格按宿主 Markdown 渲染为原生表格（表头、对齐、单元格内粗体／代码／链接），`$…$` 行内公式与 `$$…$$` 块级公式由宿主 MathJax 渲染；点击或右键表格单元格、公式回到对应源码位置，光标移入显示源码、移开恢复。代码、属性、注释、转义与 `$5` 这类货币写法保持原样；引用或列表内的表格仍显示源码。

`0.0.6` 同时包含 `0.0.5` 的链接与图片渲染、`0.0.3` 的结构渲染修复；`0.0.5` 未单独发布，其内容并入 `0.0.6`。GitHub Release 与 tag 均为 `0.0.6`（<https://github.com/Henglie/Effie-Compatible/releases/tag/0.0.6>，tag／提交 `306395a`）；附件继续按 plugin 白名单上传 5 个文件，旧版 tag／附件保留。

## 0.0.4 发布（2026-12-29）

`0.0.4` 为社区目录自动审核反馈的修正版：`manifest.json` 描述去掉 "Obsidian" 字样，设置页标题改用宿主 `Setting.setHeading()`；`README.md` 改为英文，中文说明移至 `README.zh-CN.md`。运行逻辑与 `0.0.3` 相同。GitHub Release 与 tag 均为 `0.0.4`；附件继续按 plugin 白名单上传，旧版 tag／附件保留。

## 0.0.3 发布（2026-12-29）

`0.0.3` 发布保留符号模式下的分隔线、列表圆点和可点击任务框修复，包含鼠标／键盘操作和撤销重做。GitHub Release 与 tag 均为 `0.0.3`；附件继续按 plugin 白名单上传，旧版 tag／附件保留。`versions.json` 记录插件版本与最低宿主版本的映射，随公开源码维护。

安装仍只覆盖运行文件，不覆盖既有设置。Obsidian 社区目录提交是独立步骤，见 [社区上架说明](community-submission.md)。

## 本地试用

`npm run stage` 将 `plugin` 白名单中的运行文件及许可复制到 `build/effie-compatible/`，核字节、SHA-256 和包内版本。此目录是完整本地试用插件，不是正式发布归档。将整个目录放入笔记库的 `.obsidian/plugins/`，即可由宿主加载。

运行依赖由 Obsidian 提供：`obsidian`、CodeMirror。独立解析器 `@lezer/markdown` 及其 common/highlight 依赖打包进入 `main.js`，避免依赖宿主的解析器版本；MIT 正文随 `NOTICE` 分发。不带开发依赖、调试映射、个人笔记、`data.json`、内部交接或本机启动脚本。

设置界面使用宿主控件与主题，文稿配色可独立选择 Effie 配色或保留宿主主题；平台与架构跟随 Obsidian。已验证平台与未测项见开发说明。没有按渠道拆分的功能或额外授权文件。

## 0.0.2 发布（2026-12-29）

- GitHub Release：<https://github.com/Henglie/Effie-Compatible/releases/tag/0.0.2>；tag 与插件运行版本均为 `0.0.2`。
- 附件按 `plugin` 白名单上传 5 个文件；发布前从白名单生成独立归档、解包核对文件集合／哈希，并在隔离宿主验证解包产物。公开源码按 `source` 白名单独立导出并重建。
- 新增保留符号编辑和 10 套文稿配色，改进打字机居中；设置及使用边界见 [写作外观](writing-appearance.md)。
- 升级覆盖运行文件，不覆盖 `data.json`、快捷键配置或笔记；旧插件备份放在库外。`0.0.1` 历史资产保持不变。

## 0.0.1 发布（2026-12-19）

- GitHub Release：<https://github.com/Henglie/Effie-Compatible/releases/tag/0.0.1>，tag `0.0.1` 与当时 `manifest.json` 版本一致。
- 发布当时的资产来自 `build/effie-compatible/`：`main.js`、`manifest.json`、`styles.css`、`LICENSE`、`NOTICE`；与当时 `npm run check` 后根目录同名文件逐字节一致。
- 安装方式：把资产放入 `<笔记库>/.obsidian/plugins/effie-compatible/`，重启后在第三方插件中启用。需手动安装，尚未上架社区插件市场。

## 正式发布

社区目录条目（id 17041）已上架：`0.0.3` 自动审核未通过，`0.0.4` 修正后审核通过并已 Publish；`0.0.6` 于 2026-12-30 重新送审，自动审核 Completed（0 Error，仅 Recommendation／Warning，BUILD VERIFICATION Pass），目录当前发行版本为 `0.0.6`，公开页为 <https://community.obsidian.md/plugins/effie-compatible>。源码归档使用 `source` 白名单，已包含 `介绍文章.md` 与 `docs/`（含 `docs/screenshots/`、`docs/effie-comparison.md`、`docs/effie-reference.md`）；每个源码目录只包含公开工程材料，构建在无内部文件的独立树中验证。

后续版本发布仍需独立解包、宿主加载、产物哈希冻结与发布授权。构建成功或本地暂存成功不等同于发布就绪。
