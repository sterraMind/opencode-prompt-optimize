# Proposal

## Why

OpenCode 页面目前没有类似 Augment 的提示词优化入口，用户在发送前需要自己把含糊草稿补成带条件约束和验收标准的清晰需求。官方 issue #10237、#12941 与 PR #17502 都没有形成内置功能，社区两个桌面 GUI 插件又因为 OpenCode 2.6 停止加载旧版 Electron `.cjs` 包而失效，形成可验证的功能空缺。

## What Changes

- 新增 OpenCode Desktop GUI 插件，使用 `gui/plugin.toml` 契约与 `plugin.defineWindow`，通过 `AddComposerPill` 在输入框上方提供优化按钮，通过 `AddCommand` 提供命令面板与快捷键入口。
- 读取输入框草稿、当前工作区目录与已选模型，结合用户授权的项目规则文件、目录结构和架构文档，生成包含目标、约束、交付内容、验收标准与待确认项的结构化优化提示词。
- 优化结果写回输入框但绝不自动发送；保留原草稿并支持一次撤销恢复逐字一致的内容。
- 支持用户选择优化模型，复用 OpenCode 已配置的模型连接，插件不保存或转发凭据。
- 提供可调的项目上下文读取范围、运行状态与错误提示，并交付公开的安装使用文档、竞品分析和自动化测试。
- 新增服务端入口 `gui/index.ts`，Web 页面与 TUI 通过 `/optimize <草稿>` 命令调用同一套优化逻辑；结果写回当前会话收件箱，不自动启动 Agent。
- Desktop 界面文案提供英文与简体中文两套消息，跟随宿主界面语言切换；提供安装脚本把插件装进 Desktop 数据目录的 `plugins/` 文件夹。
- **BREAKING**：无。本变更是新增插件，不修改现有 OpenCode 配置或已有插件。

## Capabilities

### New Capabilities

- `composer-prompt-optimization`：在 OpenCode 桌面输入框中触发提示词优化，在发送前安全地预览、写回与撤销优化结果，并控制模型与项目上下文边界。

### Modified Capabilities

无。

## Impact

- 新增插件目录 `gui/`（`plugin.toml`、`init.ts`、本地化与图标资源）。
- 用户需在 OpenCode 全局配置中加载本插件目录并审批 `plugin.toml` 声明的能力；不修改用户既有模型配置。
- 新增文档 `doc/`（公开安装、配置、竞品分析）与 `.notes/`（内部调研、设计、决策，已加入 `.gitignore`）。
- 引入代码索引工具 `gitnexus`、`serena`、`openviking` 辅助实现与验证；运行时不增加第三方依赖。
