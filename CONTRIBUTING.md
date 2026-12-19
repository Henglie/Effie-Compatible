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
- `npm test`：语法转换、保护边界和格式清理回归。
- `npm run stage`：构建并按 `release-files.json` 暂存本地试用文件，核对文件字节和哈希。

版本只在获得维护者确认后修改；`manifest.json` 为权威值，`package.json` 是构建检查的镜像。提交不包含编译输出、笔记或个人环境文件。

## 宿主检查

`tools/host-test.mjs` 创建独立临时笔记库及 Obsidian 配置，加载插件，通过 Playwright CDP 验证实际编辑器。只管理自己创建的进程。需要本机 Obsidian、可导入的 Playwright 模块及已存在的临时父目录：

```sh
node tools/host-test.mjs "<Obsidian executable>" "<Playwright module path>" "<existing temp parent>"
```

脚本输出测试库位置、构建哈希、检查结果和宿主 user-agent，并将报告及截图保存在独立临时目录。它不使用日常笔记库。测试里的组合输入事件覆盖 composition-end 路径，不替代真实输入法人工验收。

本轮实际运行环境：Windows 11、Obsidian 桌面版 1.13.7。最低版本按 1.5.7 类型定义约束，1.5.0 运行、其他桌面系统和移动端仍须分别实机验收，不把 API 类型检查计作平台运行通过。

## 修改原则

- 用户数据不在加载时自动改写；转换必须由输入、明确粘贴设置或选区命令触发。
- 新语法用真实语义与独立预期验证；代码、转义和原生注释不可误转换。
- 快捷键不得写入或覆盖宿主快捷键配置；逐项关闭与卸载须恢复原行为。
- UI 使用宿主设置组件、主题变量和中英文文案；无远程脚本或遥测。
- 报告问题时附版本、复现、期望与实际结果，使用不含私人内容的最小笔记。
