# 提示词优化功能竞品分析与市场空缺

- 版本：v1.0.0
- 日期：2026-12-24
- 范围：OpenCode 桌面输入框提示词优化，以及同类编码助手的提示词增强交互

## 1. 竞品交互对照

| 产品 | 已核实的交互与限制 | 来源 |
| --- | --- | --- |
| Augment | 官方资料确认存在 Prompt Enhancer；按钮位置、原文保留、模型选择、项目上下文与撤销行为未在公开资料中核实 | [官方公告](https://www.augmentcode.com/blog/prompt-enhancer-live-in-augment-chat)、[官方文档](https://docs.augmentcode.com/cli/interactive/prompt-enhancer) |
| Kilo Code | 在聊天输入框增强草稿，结果替换原草稿，用户检查后按 Enter 或点击发送；支持 `Ctrl+Z` / `Cmd+Z` 撤销，使用 Small Model 配置；增强请求不注入工作区、文件路径或选区上下文 | [官方文档](https://kilo.ai/docs/code-with-ai/features/enhance-prompt)、[实现文档](https://github.com/Kilo-Org/kilocode/blob/main/packages/kilo-docs/pages/code-with-ai/features/enhance-prompt.md) |
| Roo Code | 增强后替换草稿，用户检查后再发送；支持 `Ctrl+Z` / `Cmd+Z` 撤销 | [官方文档](https://docs.roocode.com/features/enhance-prompt) |
| Cursor | 官方论坛有多个 Enhance Prompt、Improve Prompt、Prompt Rewriter 功能请求，未确认是否已内置 | [Enhance Prompt](https://forum.cursor.com/t/enhance-prompt-button/111706)、[Improve Prompt](https://forum.cursor.com/t/feature-request-improve-prompt-button/139730)、[Prompt Rewriter](https://forum.cursor.com/t/prompt-rewriter-assistant/100601) |
| Cline | GitHub Discussion 存在提示词增强按钮讨论，未核实当前版本是否内置 | [Discussion #4532](https://github.com/cline/cline/discussions/4532) |

## 2. OpenCode 生态现状

OpenCode 官方截至 2026-12-24 没有内置提示词优化功能：issue #10237（Context-Aware Prompt Enhancement）标记为 `not_planned`，issue #12941 关闭时建议用自定义命令实现，PR #17502（TUI `ctrl+x p` 提示词增强）未合并。

社区插件中，`rwjxrj/opencode-prompt-optimization`、`ConnorYyy/opencode-prompt-expand` 等桌面 GUI 插件使用旧版 Electron `.cjs` 包格式；OpenCode Desktop 2.6 已停止加载该格式，因此按钮不会在当前桌面版生效。TUI 插件 `dnth/opencode-enhance-prompt`、`thinakaranmanokaran/opencode_prompt_enhancer`、`tontide1/better-prompt` 提供命令或快捷键，但不能在页面输入框上方提供按钮。

OpenCode 2.6 的 GUI 插件契约提供 `AddComposerPill`、`AddCommand` 与 `Composer.Text()` / `Composer.SetText()`，可以在不注入 DOM 的前提下实现页面按钮。参见 [GUI 插件文档](https://opencode.ai/docs/build/plugins/gui) 与 [API 参考](https://github.com/anomalyco/opencode/blob/dev/packages/desktop/crates/opencode-plugin-spec/docs/api.md)。

## 3. 用户痛点与证据

- Cursor 官方论坛用户请求提示词重写助手，希望在发送前快速改写草稿：[Prompt Rewriter Assistant](https://forum.cursor.com/t/prompt-rewriter-assistant/100601)。
- Cline GitHub Discussion 发帖者指出需求表达含糊会让 AI 结果偏离预期，并提出增加便捷优化功能：[Prompt Enhancement Button](https://github.com/cline/cline/discussions/4532)。

这两条属于功能请求，支持「用户需要降低表达歧义、减少手动改写」的判断。本轮没有找到足够可核验的 Reddit、Hacker News、V2EX 或知乎用户抱怨实例，因此不把产品宣传文案当作用户证据。

## 4. 已验证的市场空缺与差异方向

已核实的事实：Kilo Code 的增强请求不注入工作区、文件路径或选区上下文。基于这一事实，本项目计划验证以下差异方向：

1. 在用户授权范围内读取 `AGENTS.md`、README、顶层目录结构和 `@` 提及文件，让优化结果贴合项目结构。
2. 固定输出目标、约束、交付内容、可验证验收标准与待确认项，信息不足时明确列出待确认项，不编造项目事实。
3. 结果写回输入框但绝不自动发送，保留一次撤销并逐字恢复原草稿。
4. 用户可自行选择优化模型，复用 OpenCode 已配置连接，插件不保存或转发密钥。
5. 运行期间显示状态并允许取消，用户手动发送后过期结果不会覆盖输入。

其他竞品在「验收标准」「凭据保护」上的现状尚未逐项核实，这里只作为待验证假设，不下结论。

## 5. 范围边界

- 不做：自动发送优化结果、自动修改项目文件、未授权时扫描或上传整个仓库、自行管理模型凭据。
- 不承诺：优化后的提示词必然提高模型输出质量。

## 6. 版本记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v1.0.0 | 2026-12-24 | 首版，汇总竞品交互、用户需求证据、已验证空缺与差异方向 |
