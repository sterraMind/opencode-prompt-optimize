# Proposal

## Why

插件 1.1.0 把所有可调数值都写死在代码里：项目上下文的字符上限（8000）、单个文件的读取上限（32 KiB）、架构文档目录（`doc`、`docs`）、凭据文件的排除规则、请求超时（120 秒），以及几个开关。用户只能选择优化模型，想调大上限或换一组目录没有任何受支持的入口。

优化模型也从来看不到当前会话的对话内容。`gui/src/prompt-assembler.ts` 的 `buildOptimizationRequest` 只接收草稿和项目文件，所以像「把上面的测试也补上」这类接着上文写的草稿会丢失指代对象，改写出来的提示词说不清「上面」是什么。用户明确要求优化时结合当前会话上下文。

## What Changes

- 新增一份数据驱动的设置定义（`gui/src/settings-schema.ts`）。每个设置项记录键名、类型、默认值、取值范围、对应的插件选项名，以及界面标题和说明的文案键。Desktop 设置页按这份定义逐行渲染，服务端插件（`/optimize` 命令，供 Web 与 TUI 使用）也按同一份定义从 `opencode.json` 的插件选项里读取。
- 默认值与 1.1.0 写死的数值一致，用户什么都不配置时行为不变。唯一的例外是会话上下文：用户要求结合，所以它默认开启，取最近 6 条消息。
- 优化请求新增会话上下文：取当前会话最近若干条用户消息和助手消息里的文字，条数和字符数都有上限。Desktop 通过 `Server` 服务调用 `GET /api/session/{id}/message` 读取，不需要新的能力声明；服务端插件通过 `ctx.session.context({ sessionID })` 读取。
- Desktop 端的上下文收集器开始读取架构文档目录（之前不读），两端共用同一份排除关键字列表。
- `doc/configuration.md` 逐项说明全部设置；`doc/hardcoded-config-audit.md` 记录原来写死的每个数值的位置、当前值和去向。

## Capabilities

### New Capabilities

- `prompt-optimizer-settings`：一份设置定义同时决定 Desktop 设置页、服务端插件选项和文档里的设置表。
- `optimizer-session-context`：优化请求携带当前会话最近的对话文字，条数与字符数可配置且有上限。

### Modified Capabilities

- `composer-prompt-optimization`：「Authorized project context」这条需求里的上限、单文件上限、文档目录和排除关键字改为可配置，Desktop 端也读取文档目录。

## Impact

- 代码：`gui/src/settings-schema.ts`（新增）、`gui/src/session-context.ts`（新增）、`gui/src/context-collector.ts`、`gui/src/prompt-assembler.ts`、`gui/src/types.ts`、`gui/src/model-config.ts`、`gui/src/model-adapter.ts`、`gui/src/host-completion.ts`、`gui/src/i18n.ts`、`gui/src/host-types.d.ts`、`gui/init.ts`、`gui/index.ts`。
- 文档：`doc/configuration.md`、`doc/installation.md`、`doc/hardcoded-config-audit.md`（新增）、`README.md`。
- 测试：新增 `gui/test/settings-schema.test.ts` 与 `gui/test/session-context.test.ts`，并更新上下文收集、提示词组装、服务端插件和构建产物检查的现有测试。
- 存储：Desktop 的 Store 值仍叫 `modelConfig`，但里面保存完整的设置对象；旧字段 `mode` 在读取时按 `modelMode` 处理。
