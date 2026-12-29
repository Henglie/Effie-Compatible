# 开发与验证

## 开发

构建环境：Node.js 18+、npm；依赖固定在 `package-lock.json`。实际工具版本使用项目外的环境管理记录，用户运行不需要 Node.js。

```sh
npm ci
npm run check
npm run stage
```

- `npm run dev`：监听构建，输出 `main.js`，带内联 source map。
- `npm run build`：类型检查、核对版本镜像、构建无 source map 的插件。
- `npm test`：语法转换、保护边界、格式清理和 10 套 Effie 配色色值回归。
- `npm run stage`：构建并按 `release-files.json` 暂存本地试用文件，核对文件字节和哈希。

版本只在获得维护者确认后修改；`manifest.json` 为权威值，`package.json` 是构建检查的镜像。提交不包含编译输出、笔记或个人环境文件。

## 宿主检查

`tools/host-test.mjs` 创建独立临时笔记库及 Obsidian 配置，加载插件，通过 Playwright CDP 验证实际编辑器。只管理自己创建的进程。需要本机 Obsidian、可导入的 Playwright 模块及已存在的临时父目录：

```sh
node tools/host-test.mjs "<Obsidian executable>" "<Playwright module path>" "<existing temp parent>"
```

脚本输出测试库位置、构建哈希、检查结果和宿主 user-agent，并将报告及截图保存在独立临时目录。它不使用日常笔记库。`tools/writing-test.mjs` 由此脚本调用，覆盖符号与实际几何位置、10 套编辑区颜色、阅读颜色、明暗跟随、分栏、原模式恢复、打字机输入／导航／窗格调整、撤销历史及卸载重载。失败时额外保存 `failure.json` 和 `failure.png`。测试里的组合输入事件覆盖 composition-end 路径，不替代真实输入法人工验收。

`tools/block-test.mjs` 随宿主检查运行，验证混合编辑的横线、嵌套圆点、任务鼠标／键盘切换、位置映射、撤销重做、保护区域、开关／卸载清理和打字机滚动稳定。任务位置通过当前文档解析，不保存会过期的绝对坐标；所有控件替换范围均不跨行。

本轮实际运行环境：Windows 11、Obsidian 桌面版 1.13.7。最低版本按 1.5.7 类型定义约束，1.5.0 运行、其他桌面系统和移动端仍须分别实机验收，不把 API 类型检查计作平台运行通过。

## 文档截图

`tools/screenshots.mjs` 使用与宿主检查相同的方式启动隔离环境：只创建自己的临时库（`Effie 兼容演示`）、独立 Obsidian profile 和进程，加载当前构建，在中文与英文界面下截取 12 张中性示例截图并写入 `docs/screenshots/`。第 4 个参数可指定输出目录；证据（`report.json`，含每张图的尺寸、字节与 SHA-256）留在本次临时目录：

```sh
node tools/screenshots.mjs "<Obsidian executable>" "<Playwright module path>" "<existing temp parent>" "docs/screenshots"
```

- 覆盖：实时预览（标注、评论、注释提示框、代码块）、编辑评论时显示 `++`、斜杠菜单、阅读视图、输入转换设置、默认启用的快捷键预设与键位列表、帮助弹窗、英文示例笔记，以及保留符号的明暗文稿配色和写作外观设置。写作开关与配色通过真实设置控件点击／选择验证。
- 新版宿主的斜杠菜单与设置位于独立的弹出文档：脚本先取主窗口截图，再把弹出文档中透明的菜单层按居中偏移合成到主窗口截图上，不抓取桌面或其他窗口。
- 脚本同时核对默认设置（快捷键预设启用、29 项键位已启用、粘贴转换关闭等）、界面文案语言和 0 个页面运行错误；任何一步不符会直接失败。
- 截图只含示例笔记与插件界面。重新截图后请人工检查画面，不要换成个人笔记库或包含用户名、路径的窗口。

## 配色核查（可选开发工具）

`src/palettes.json` 是运行时配色唯一来源。若需复核本地合法安装的 Effie Windows 主程序，可使用装有 `pefile`、`capstone` 的 Python：

```sh
python -I tools/inspect-effie.py "<effie.exe>" "<new report.json>"
```

只读扫描 Delphi 颜色类与方法表、解析返回常量和颜色别名，按 BGR 转 CSS RGB。报告包含程序版本、SHA-256、语义方法、getter 地址及色值；输出文件必须尚不存在。当前依据为 Effie 7.6.1.190。其他版本若改变结构应人工复核，不绕过未知实现。此工具不运行或修改 Effie，不读私人文稿，不进入插件包；Python 和这两个包不是插件运行依赖。

## 修改原则

- 用户数据不在加载时自动改写；转换必须由输入、明确粘贴设置或选区命令触发。
- 新语法用真实语义与独立预期验证；代码、转义和原生注释不可误转换。
- 快捷键不得写入或覆盖宿主快捷键配置；逐项关闭与卸载须恢复原行为。
- 设置 UI 使用宿主控件和中英文文案；文稿配色可单独选择或恢复宿主主题，不更改全局外观。无远程脚本或遥测。
- 报告问题时附版本、复现、期望与实际结果，使用不含私人内容的最小笔记。
