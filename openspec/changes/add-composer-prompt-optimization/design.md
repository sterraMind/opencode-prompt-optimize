# Design

## Context

见 `proposal.md` 的 Why 与 `.notes/research/opencode-gui-plugin-api.md`。本机 CLI 为 2.6.7、Desktop 为 2.6.5；官方 GUI 插件契约文档目标为 contract 1.22，dev 分支 API 参考标注 1.23。桌面端不再加载旧版 Electron `.cjs` 包，因此只能用 `gui/plugin.toml` + `init.ts` 的窗口半部实现。核心约束是：按钮在 OpenCode 页面输入框上方，结果写回输入框，绝不自动发送，凭据走 OpenCode 已有配置。

## Goals / Non-Goals

**Goals:**

- 用官方 `AddComposerPill` 与 `AddCommand` 提供提示词优化入口，不注入 DOM、不修改宿主源码。
- 优化结果包含目标、约束、交付内容与验收标准；信息不足时列出待确认项。
- 原草稿逐字保留，一次撤销可精确恢复；模型失败、取消或空草稿都不破坏输入。
- 项目上下文读取范围可由用户配置，默认最小集合，排除密钥与环境文件。

**Non-Goals:**

- 不自动发送优化结果，不代替用户做最终确认。
- 不修改项目文件，不扫描或上传整个仓库。
- 不自行管理 API 密钥，不承诺优化必然提升模型输出质量。
- 不实现 TUI 按钮、网页版浮窗或独立桌面应用。

## Decisions

### 1. 使用 GUI 插件契约并锁定稳定接口

窗口入口 `init.ts` 导出 `plugin.defineWindow`，清单声明 `id`、`name`、`version`、`contract`、`entry` 与最小 `capabilities`。使用 `ctx.AddComposerPill`、`ctx.AddCommand` 注册入口；用 `Composer.Text()`、`Composer.SetText()`、`Composer.Directory()`、`Composer.Model()` 与 `Models.List()` 读写输入框。`Composer.Text/SetText` 自 contract 1.14 提供，避免依赖 1.22/1.23 新增接口。

备选：旧版 `.cjs` 插件（Desktop 2.6 已拒绝加载）、TUI 插件（无页面按钮）、自定义 slash 命令（无按钮且读不到输入框文本）。

### 2. 优化调用收敛到单一模型适配器

插件将「生成优化提示词」封装为独立适配器，输入为草稿、授权的项目上下文、用户选定模型与固定优化系统提示词，输出为结构化文本。适配器只通过 OpenCode 宿主已配置的模型连接或宿主服务发起请求，不读取本机密钥文件，不持久化草稿日志。这样即使本机 Desktop 的具体调用端点与文档 dev 分支存在差异，也只需替换适配器实现，不影响界面与状态机。

备选：插件内置 OpenAI 兼容客户端并要求用户另填密钥（增加泄露面、重复配置）；把草稿拼成模板写入输入框（无法结合上下文与模型）。

### 3. 状态机与并发控制

每次优化生成操作标识，状态依次为 `idle → running → succeeded | failed | cancelled`。保存 `originalText` 与 `operationId`，仅在 `operationId` 仍为最新且用户未手动发送、未编辑覆盖时写回。写回前记录撤销栈；点击撤销或执行撤销命令后按 `originalText` 逐字恢复。用户在运行中按发送时，当前操作标记为过期并放弃写回。

备选：直接覆盖输入框不保留撤销（有数据丢失风险）；打开独立弹窗让用户复制粘贴（打断输入流，不符合「页面按钮」目标）。

### 4. 项目上下文最小化

上下文收集器只在用户开启时运行，最多读取 `AGENTS.md`、`README*`、顶层目录列表和草稿中 `@` 提及的已授权文件，并设置总字符上限。对 `.env*`、`.git/`、`*key*`、`*secret*`、`*credential*` 等模式一律排除；请求体在测试中断言不含这些文件内容。

备选：默认读取整个仓库（体积、速度与泄密风险都不可控）；完全不读项目文件（无法结合架构文档与项目约束）。

### 5. 测试与索引分工

纯逻辑（提示词组装、上下文过滤、撤销状态机、模型可用性判断）拆成独立模块，用 Node 内置测试运行器做单元测试；GUI 入口保持薄层，通过 `opencode-desktop --plugin-dir` 和 `--plugin-index` 做人工验收。用 `gitnexus`、`serena`、`openviking` 建立代码索引，辅助跨文件检索与回归检查。

## Risks / Trade-offs

- 宿主 GUI 插件 API 仍是实验接口，contract 可能变化 → 只使用自 1.14 起稳定的接口，并在文档中记录本机 Desktop 的契约核对步骤。
- 本机 Desktop 2.6.5 与 CLI 2.6.7 版本不一致 → 以 Desktop 实际表现为准，安装前运行 `opencode-desktop --plugin-index` 核对。
- 调用模型可能需要额外声明 `network` 或 `server-write` 能力 → 遵循最小权限，首次审批时向用户明示；拒绝时优雅降级并保留原草稿。
- 优化结果可能漏掉用户隐含约束 → 输出固定包含待确认项，不编造项目事实，且结果始终由用户审阅后发送。
- 提示词优化可能增加等待时间与 token 消耗 → 允许取消、显示进行中状态，并让用户自行选择轻量模型。

## Migration Plan

1. 在 `gui/` 下实现插件与 `plugin.toml`，不改动用户全局配置。
2. 用户通过 `opencode-desktop --plugin-dir <项目>\gui` 临时试运行，在审批弹窗确认能力清单。
3. 确认后，用户在 `C:\Users\jaggar\.config\opencode\opencode.json(c)` 中按官方说明登记插件目录并重启桌面应用。
4. 回滚方式：在 Settings › Extensions › Plugins 关闭开关，或删除配置中的插件登记；不产生项目文件副作用。

## Open Questions

- 本机 Desktop 2.6.5 实际支持的 contract 版本，以及已配置模型发起文本生成的精确宿主端点，需要在实现第一步从本机安装与官方 API 参考中确认；该确认只影响适配器内部实现，不改变规格与任务划分。
