# 保留符号的样式编辑与 Effie 配色

> 本页介绍 `0.0.2` 新增的写作外观功能，可从 [GitHub Release 0.0.2](https://github.com/Henglie/Effie-Compatible/releases/tag/0.0.2) 下载。升级保留既有设置，保留符号模式默认关闭。

## 同时看见语法符号与效果

在 **设置 → Effie 兼容 → 写作外观** 开启「保留 Markdown 符号的样式编辑」。也可在命令面板执行「切换保留符号的样式编辑」，自行绑定快捷键。

- `**粗体**`、`_斜体_`、`~~删除线~~`、`==标注==` 同时显示符号和文字效果。
- 开启评论渲染时，`++评论++` 的加号也始终可见。
- 光标进入或离开格式文字，不再触发隐藏／显示符号。保留宿主语法高亮，不用替换文字的富文本组件。
- 默认关闭；关闭或停用插件后恢复此前的编辑模式。原本就选择源码编辑的窗格仍保持源码编辑。

实现使用 Obsidian 的 **源码编辑模式**，不是在实时预览上强行显示被隐藏的符号。因此图片、表格、公式和提示框在编辑区显示源码，不显示实时预览组件；切到阅读视图仍正常渲染。此开关不改变文稿内容，也不增加撤销步骤。

![保留 Markdown 符号的样式编辑，Effie Light 配色](screenshots/09-visible-markdown-light.png)

模式切换本身会重新排版；本功能解决的是编辑期间光标移动造成的符号收起与富文本组件切换，不承诺任意第三方主题／插件组合都没有排版变化。

## 选择文稿配色

「文稿配色」与保留符号开关独立。它作用于打开的 Markdown 文稿编辑区和阅读区，不替换 Obsidian 全局主题、侧栏或设置界面。

可选：

- **跟随宿主主题**：默认值，不附加 Effie 颜色。
- **Effie 明暗跟随宿主**：跟随宿主的明暗状态，在 Effie Light／Dark 之间切换。
- **10 套固定配色**：Effie Light、Effie Dark、Solarized Light、Solarized Dark、Summer Rain、Dracula、Ayu Light、Ayu Dark、Deep Sea、Nord。

固定配色不会随宿主明暗变化。颜色不只是正文背景：粗体、斜体、删除线、标注、评论和相应符号分别有颜色；标题与行内代码也采用对应颜色。

![保留 Markdown 符号的样式编辑，Effie Dark 配色](screenshots/10-visible-markdown-dark.png)

**对比度取舍：** 原版部分符号和删除线颜色偏浅，本插件保留其数值，没有把它们标为无障碍配色。若影响辨认，选择「跟随宿主主题」。

## 打字机模式

在同一区域单独开启「打字机模式」，或用 `Ctrl+7`（macOS 为 `Cmd+7`）。输入和移动光标时，当前行保持在编辑区中部；上下留白按当前窗格高度计算，分栏或调整窗格后重新计算。手动滚动不触发强制回中。

保留符号、配色和打字机三项可以自由组合。

![写作外观设置](screenshots/11-settings-writing.png)

## 配色依据与边界

颜色依据为 Effie Windows **7.6.1.190** 主程序的 `TwmColor*` 文稿颜色 getter，2026-12-29 只读核对。通过 `editor_bold_text`、`editor_italic_text`、`editor_delete_text`、`editor_marked_*`、`editor_comment_*` 等语义字段定位，按 Windows `TColor` 的 BGR 顺序转换为 CSS RGB；不是从截图估色，也不是直接套用同名主题的通用调色板。

运行时色值唯一来源为 [`src/palettes.json`](../src/palettes.json)：每套 25 个文稿颜色角色。开发核查工具见 [`tools/inspect-effie.py`](../tools/inspect-effie.py)，只读取本地程序并输出色值报告，不运行、不修改 Effie，不读取私人文稿。插件不附带 Effie 主程序、图标、字体或其他程序资源，也不需要安装 Effie 才能使用。

移植的是文稿配色与编辑习惯，不是 Effie 全套界面、字体排版或私有文件格式。第三方主题样式冲突、真实中文输入法及尚未实机验证的平台仍须分别验收。
