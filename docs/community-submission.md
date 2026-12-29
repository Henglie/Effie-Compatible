# Obsidian 社区插件上架

GitHub Release 与 Obsidian 社区目录是两件事。Release 可供手动安装；完成社区目录提交与审核后，用户才能在 Obsidian 的「社区插件」中搜索、安装和更新。

本文按 2026-12-29 的官方指南整理。当前推荐入口是 [community.obsidian.md](https://community.obsidian.md)，不是旧教程中手动修改目录 JSON 的提交步骤。

## 仓库与发行准备

本插件的仓库是 <https://github.com/Henglie/Effie-Compatible>。

- 仓库根目录提供 `README.md`（英文，中文版为 `README.zh-CN.md`）、`LICENSE`、`manifest.json`，公开源代码可供审阅。
- 默认分支根目录的 `manifest.json` 应与实际发行一致；插件 ID 为 `effie-compatible`，提交入口会校验唯一性。
- 版本必须采用 `x.y.z`，GitHub tag 与 manifest 的版本逐字相同，例如 `0.0.3`，不能额外加 `v` 前缀。
- Release 必须把 `main.js`、`manifest.json` 作为独立附件；使用样式时附上 `styles.css`，不能只上传 ZIP。本项目还提供 `LICENSE`、`NOTICE`。
- `versions.json` 放在仓库根目录，映射插件版本与最低 Obsidian 版本。当新版最低宿主要求提高时，客户端据此查找旧宿主仍可安装的版本。它不是所有版本都必须增加一行的上架门槛；本仓库显式维护已有版本的映射。
- 最低宿主与跨平台支持不能只凭类型检查认定通过。实际测试范围和未测项见 [开发与验证](../CONTRIBUTING.md)。

## 首次提交

1. 打开 [社区目录](https://community.obsidian.md)，选择 **Sign in**，登录自己的 Obsidian 账号。
2. 在个人资料的 GitHub 区域选择 **Connect**，在 GitHub 确认授权。官方说明此连接用于读取公开资料、校验仓库归属；实际授权范围以页面为准。
3. 进入 **Plugins → New plugin**，填写仓库地址 `https://github.com/Henglie/Effie-Compatible`，选择个人或组织归属。
4. 阅读并确认开发者政策及维护责任，选择 **Submit**。
5. 根据目录显示的自动审核反馈修正问题；代码修改后发布递增版本。完善目录说明并选择 **Publish**。自动审核错误未解决前，插件不会在客户端变成可安装状态。

首次提交后，新版本通常通过 GitHub Release 提供，不需要每次重新申请收录；继续保持默认分支 manifest、tag 与附件一致。

## 账号与授权边界

Obsidian 登录、验证码或 GitHub 授权需要账号持有人在官方页面完成。不要把密码、验证码、恢复码或访问令牌发到聊天、提交进仓库或写进发布说明。

发布到 GitHub 不代表已经收录或通过社区审核。没有实际完成目录提交时，不应声称插件已经上架。

## 官方来源

- [提交插件](https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin)
- [目录设置与归属验证](https://docs.obsidian.md/Community+directory/Set+up+and+claim)
- [插件提交要求](https://docs.obsidian.md/Community+directory/Submission+requirements+for+plugins)
- [Manifest](https://docs.obsidian.md/Reference/Manifest)
- [Versions](https://docs.obsidian.md/Reference/Versions)
- [官方目录仓库的客户端下载规则](https://github.com/obsidianmd/obsidian-releases#how-community-plugins-are-pulled)
