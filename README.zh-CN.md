# Effie Compatible

[English](README.md) | [介绍文章](介绍文章.md) | [Effie 功能对照](docs/effie-comparison.md) | [Effie 快捷键与私有标记参考](docs/effie-reference.md)

在 Obsidian 中使用 Effie 的输入语法和可选快捷键。标准格式直接保存为 Obsidian Markdown；`++评论++` 保留源码并自渲染。纯本地运行，无网络、账号或遥测。

## 写作外观

- **保留 Markdown 符号的样式编辑**：`**`、`_`、`~~`、`==`、`++` 与文字效果同时显示，光标移入移出不收起符号。独立开关，默认关闭；关闭恢复此前编辑模式。
- **Effie 文稿配色**：从 Effie Windows 7.6.1 核对的 10 套配色，分别给粗体、斜体、删除线、标注、评论及符号着色；可固定选择、跟随宿主明暗，或保留宿主主题。只改变文稿区。
- **链接与图片**：`[文字](地址)`、`[[笔记|别名]]`、自动链接只显示文字；左键点击默认回到源码编辑（右键或 `Alt+左键` 同样回源码），`Ctrl`／`Cmd+左键` 才打开链接或新标签页跳转；`![说明](图片)`、`![[图片.png|宽度]]` 直接显示图片，点击图片回到源码。光标移入源码也会显示原文，移开恢复渲染。
- **表格与公式**：GFM 表格按宿主样式渲染为原生表格，保留表头对齐与单元格内的粗体、代码、链接；`$行内公式$` 与 `$$块级公式$$` 由宿主 MathJax 渲染。点击或右键表格单元格回到黑曜石原生 Markdown 表格源码，并把光标定位到该单元格，可直接选中、编辑与增删行列；公式点击或右键回到对应源码编辑；`$5`、`$10` 这类货币写法及代码、转义、属性保持原样。
- **打字机模式**：输入和移动光标时居中，留白随窗格高度调整，可与前两项自由组合。

入口：**设置 → Effie 兼容 → 写作外观**。行内符号保持可见；`---` 渲染为横线，普通及嵌套列表显示圆点，`- [ ]`／`- [x]` 变成可点击任务框，勾选只更新 Markdown 状态字符，可撤销；链接、图片、表格与公式按宿主样式渲染。提示框、代码块围栏、引用 `>`、属性、脚注定义以及引用或列表内的表格仍显示源码，阅读视图不受影响。详见 [使用说明、配色依据与限制](docs/writing-appearance.md)。

`0.0.9` 将表格编辑恢复为黑曜石原生源码编辑（点击单元格定位光标）、链接改为左键默认编辑而 `Ctrl`／`Cmd+左键` 跳转、`.effie` 打开后可编辑并自动保存回原文件且与 Markdown 双向互转；`0.0.8` 修复社区审核兼容问题；`0.0.7` 新增 `.effie` 文档支持；表格、公式、链接与图片渲染以及结构渲染修复已包含在 `0.0.6`／`0.0.5`／`0.0.3`。升级保留既有设置，旧版 Release 保留。

![行内保留符号，分隔线、列表与任务框正常渲染](docs/screenshots/12-mixed-markdown.png)

## 截图

实时预览（`==标注==`、`++评论++`、note 提示框、代码块）：

![实时预览](docs/screenshots/01-live-preview.png)

阅读视图：

![阅读视图](docs/screenshots/04-reading-view.png)

设置页中的 Effie 快捷键预设（默认启用，可逐项或整体关闭）：

![Effie 快捷键预设](docs/screenshots/06-settings-shortcuts.png)

截图见 [docs/screenshots/](docs/screenshots/)：原版 8 张演示，加上保留符号编辑的明暗配色与写作外观设置。完整说明见 [介绍文章](介绍文章.md) 和 [写作外观](docs/writing-appearance.md)。

## 安装与开始使用

当前版本 `0.0.9`，可从 [GitHub Releases 0.0.9](https://github.com/Henglie/Effie-Compatible/releases/tag/0.0.9) 下载；也已上架 Obsidian 社区插件市场（在「设置 → 第三方插件 → 浏览」搜索 **Effie Compatible**）。

1. 在笔记库中新建 `.obsidian/plugins/effie-compatible/`。
2. 从 Release 0.0.9 下载 `main.js`、`manifest.json`、`styles.css` 放入该目录（`LICENSE`、`NOTICE` 一并附上）；或者从源码构建：`npm ci`，执行 `npm run stage`，把生成的 `build/effie-compatible` 整个文件夹复制到 `.obsidian/plugins/`。
3. 重启 Obsidian，在「设置 → 第三方插件」中启用 **Effie Compatible**。
4. 新建笔记，输入 `::标注::`，结果保存为 `==标注==`。

安装后不需要 Node.js，也不需要联网。开发环境与验证命令见 [CONTRIBUTING.md](CONTRIBUTING.md)；文件白名单和交付方式见 [发布说明](docs/release.md)。

## 输入语法

| Effie 输入 | 保存和显示方式 |
|---|---|
| `::标注::` | 闭合后转为 `==标注==` |
| 行首 `%%` 加空格 | 生成可见的 `> [!note] 注释` 提示框（英文界面为 `Note`） |
| 行首两个反引号加空格 | 生成标准围栏代码块，光标进入代码区 |
| `++评论++` | 保留符号；实时预览和阅读模式使用评论样式 |
| 标题、粗体、斜体、删除线、列表、引用、行内代码 | 沿用 Obsidian 原生 Markdown |

- 普通实时预览编辑评论时显示 `++`；开启保留符号模式后始终显示。支持同一行内的评论及其中的粗体等 Markdown。
- 行首或空白后输入 `/`，选择标记；`Esc` 关闭菜单并保留斜杠。
- 代码、YAML 属性、链接、公式、HTML、转义文本和原生隐藏注释中的符号保持原样。
- **行首 `%% ` 在本插件中表示可见注释。** 使用 Obsidian 原生隐藏注释时，关闭插件设置中的「注释转提示框」。
- 粘贴转换默认关闭，可单独开启。现有文本：选中后从命令面板执行「Effie Compatible：转换选中的 Effie 语法」。操作可撤销。
- 打开笔记不会自动转换历史内容。包含歧义的未闭合标记、交叉标记和含 `==` 的标注保留原样。

## 快捷键与冲突

设置中的 **Effie 快捷键预设默认启用**。可逐项取消键位，也可整体关闭交还原快捷键。预设只在 Markdown 编辑区生效；停用插件即可恢复宿主键位，不修改 Obsidian 的快捷键配置。

支持格式编辑、一至六级标题、列表、引用、代码、评论、注释、清除格式、表格、链接、库内图片、脚注、时间戳、折叠、侧栏、统计和打字机模式。`Tab`／`Shift+Tab` 列表缩进使用宿主原生行为。

例如：`Ctrl+D` 删除线、`Ctrl+Shift+M` 标注、`Ctrl+Alt+M` 评论、`Ctrl+T` 表格、`Ctrl+K` 链接、`Ctrl+L` 清除选中格式。完整预设显示在插件设置中；macOS 上 `Ctrl` 对应 `Cmd`。所有命令也可直接使用命令面板或在 Obsidian「快捷键」中自行绑定。29 个预设键位与 Effie Windows 键位表的逐条对照见 [Effie 快捷键与私有标记参考](docs/effie-reference.md)。

库内图片命令选择已有附件；新增图片沿用 Obsidian 粘贴或拖入文件的方式。统计按当前选区或整篇源码计算；打字机模式使输入行保持在编辑区中部。

## 兼容范围

面向 Obsidian 1.5.0+ 的 CodeMirror 6 编辑器；实际宿主验证范围见 [CONTRIBUTING.md](CONTRIBUTING.md)。旧式编辑器不在范围内。移动端可使用输入语法和命令，尚未进行真机验收；macOS／Linux 键盘行为尚未实机验证。

## .effie 文档与互转

- 库内 `.effie` 文件可直接打开并编辑：以 Markdown 源码呈现解码后的正文、表格与图片（内嵌 `media/` 图片即时预览），停止输入约 0.9 秒或按 `Ctrl+S` 自动写回原 `.effie`；多文稿可用页眉下拉切换，未修改的文稿与全部媒体原样保留。
- 命令面板或文件右键菜单提供「.effie 转换为 Markdown」与「Markdown 导出为 .effie」；当前活动文件为相应类型时，也可直接执行转换命令。
- `.effie → .md`：解包 NC/ZIP 容器与 `sheet` 文稿，解码 `![img:…]`、`![lnk:…]`、`![tbl:…]`；`media/` 内图片按内容 SHA-256 去重写入附件目录（设置 → Effie 兼容 → 图片附件目录，默认 `_attachments/effie`），Markdown 以相对路径引用。多文稿按 `名称.md`、`名称~2.md` 输出；缺失图片保留原标记并给出提示。
- `.md → .effie`：将库内图片（`![说明](图片.png)`、`![[图片.png|300]]`）打包进 `.effie` 的 `media/`，正文写回 `![img:…]`；GFM 表格编码为 `![tbl:…]`，高亮、可见注释与围栏代码转回 Effie 语法。外部网址图片不下载，保留原样并提示。
- 双向往返：导出的 `.effie` 可直接再打开编辑并转换回 Markdown；编辑已有 `.effie` 时已打包的 `media/` 图片按内容复用原名，新插入的库内图片自动去重避免重名覆盖。
- 纯本地实现，不联网、不依赖 Effie 客户端；思维导图、AI、EffieSheet 和 Effie 专属导出仍不属于此插件。逐项比较见 [Effie 功能对照](docs/effie-comparison.md)。转换得到的原生 Markdown 可在停用插件后继续使用；评论停用后显示为原始 `++评论++`。

## 更新与许可

`0.0.9` 更新：

- 表格编辑恢复为黑曜石原生编辑
- 链接左键默认编辑，Ctrl 点击打开
- .effie 文档支持直接编辑并自动保存
- .effie 与 .md 双向互转

`0.0.8` 更新：

- 修复了审核兼容问题
- 移除了后行断言用法
- 改用节点克隆还原单元格

`0.0.7` 更新：

- 修复了表格点击退回源码
- 新增了表格单元格就地编辑
- 新增了 .effie 文档预览
- 新增了 .effie 与 md 互转
- 完善了图片提取与打包

历史见 [CHANGELOG.md](CHANGELOG.md)。

Copyright 2026 Henglie。源码采用 [Apache-2.0](LICENSE)，第三方许可见 [NOTICE](NOTICE)。这是独立兼容插件，与 Effie 官方无关联。

语义依据：[Effie 标记语法](https://blog.effie.co/effie-标记语法快速入门/)、[Effie Windows 教程](https://blog.effie.co/effie-tutorial-win/)。
