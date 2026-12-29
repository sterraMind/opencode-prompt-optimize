# Proposal

## Why

提示词优化器在真实使用里有三个说不清、查不到的失败点：

1. **失败被静默吞掉。** 项目上下文收集、会话上下文读取、模型请求这三条链路出错时，代码一律 `catch` 后返回空字符串或 `null`（`gui/src/session-context.ts:163,171`、`gui/src/context-collector.ts:52,94,117,185`），既不记日志也不提示。用户看到"优化没读到上下文"时，无从判断是工作区没有文件、读取被排除规则挡了、还是会话接口失败了。用户反馈的"更新后还是没读取相关上下文"正是这类静默失败：没有任何痕迹可查。

2. **切换会话会丢失正在跑的优化。** `gui/src/gui-controller.ts:166-178` 的 `onSessionChanged` 在会话切换时直接中止进行中的优化、清空撤销栈、复位状态。用户点优化后手快切到别的会话，结果就被丢弃；切回来也没有任何恢复入口。用户希望优化在后台继续跑、结果绑定到发起时的会话、切回时能恢复。

3. **没有调试手段。** 插件目前只在三处用 `console.error`（`gui/init.ts:125,215,230`），没有分级、没有开关，也看不到收集了哪些文件、组装出的提示词长什么样、请求耗时多久。要定位问题只能靠猜。

硬编码外置（原计划第①项）经核对已基本完成：`doc/hardcoded-config-audit.md` 记录 1.1.0 写死的 11 处数值与列表都已在 `settings-and-session-context` 变更里变成设置项；系统提示词、输出节名、解析正则被该清单明确定为"插件与模型之间的内部约定，由单元测试固定，不开放给用户"。因此本轮不再重复外置，只把审计清单收尾到 v2，并记录唯一仍写死、又确属用户可调的"文档目录文件类型"作为后续小项。

## What Changes

- 新增分级调试日志：内部日志模块按 `off/error/warn/info/debug` 级别输出结构化事件，默认 `warn`，事件只含元数据（事件名、会话 id、文件数、字节数、耗时、错误信息），不含用户草稿、项目上下文、提示词正文或模型返回正文。
- 全量内容日志改为显式opt-in：新增 `logFullContent` 设置，默认关闭；只有用户主动打开后才记录草稿、收集到的上下文、组装出的提示词和模型请求/响应正文。打开时给出明确警告（toast＋日志各一条），提示日志将包含敏感内容、仅用于临时排查；即使打开，仍对疑似密钥/令牌做掩码。
- 把静默失败变成可见：上下文收集、会话读取、模型请求的失败按级别记日志，但都不中断优化（允许部分上下文），与现有"失败不破坏优化"的行为一致。
- 重新设计切会话行为：进行中的优化切到别的会话时不再中止，而是在后台继续，结果绑定到发起优化时的那个会话；只有用户回到原会话才提供该结果，应用方式由新设置 `resultApplyMode` 选择（手动确认／自动填回），绝不把结果写进用户当前所在的其他会话的输入框。
- 新增"结果应用方式"设置 `resultApplyMode`（默认 `manual`）：手动确认模式下回到原会话时提示并由用户点"应用"；自动模式下草稿未改动就直接把结果填回输入框，草稿在离开期间被改过则转为确认。
- 文档：更新 `doc/hardcoded-config-audit.md` 到 v2，`doc/configuration.md` 增加两个新设置，`README.md` 与版本历史同步。

## Capabilities

### New Capabilities

- `optimizer-debug-logging`：分级调试日志、全量内容显式开启并告警、敏感内容掩码、失败可见但不中断、默认不落盘不泄密。

### Modified Capabilities

- `composer-prompt-optimization`：「Non-blocking operation state」这条需求补充切会话时的后台续跑与"结果绑定原会话、切回才恢复"的约束；撤销快照同样绑定发起会话。

## Impact

- 代码：新增 `gui/src/debug-log.ts`；改动 `gui/src/settings-schema.ts`、`gui/src/i18n.ts`（＋`gui/locales/*.json`）、`gui/init.ts`、`gui/src/gui-controller.ts`、`gui/src/context-collector.ts`、`gui/src/session-context.ts`、`gui/src/model-adapter.ts`、`gui/src/host-completion.ts`、`gui/src/types.ts`。
- 测试：新增 `gui/test/debug-log.test.ts`；扩展 `gui-controller`、`context-collector`、`session-context`、`model-adapter`、`settings-schema`、`init-wiring` 的现有测试。
- 文档：`doc/hardcoded-config-audit.md`、`doc/configuration.md`、`doc/installation.md`、`README.md`（均加版本历史行）。
- 存储：Desktop Store 的 `modelConfig` 里新增 `logLevel`、`logFullContent`、`resultApplyMode` 三个字段，旧存储缺省按默认值解析，不影响已有用户。
- 依赖：`settings-and-session-context` 变更（已实现、待发布与归档）。本变更只修改 `composer-prompt-optimization` 的「Non-blocking operation state」需求，与该变更修改的「Authorized project context」需求不冲突。
- 不在本轮范围：查看优化过程与自定义提示词两个低优先级需求，单独走 `optimizer-inspection-and-custom-prompt` 变更，先出需求规格、待本轮落地后再排实现。