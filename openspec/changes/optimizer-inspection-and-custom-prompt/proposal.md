# Proposal

## Why

两个在排查和使用中被反复提到、但本轮不实现的能力，先把需求固定下来，待 `optimizer-reliability-and-debug` 落地后再排实现：

1. **查看一次优化的过程与提示词。** 用户看不到某次优化到底收集了哪些文件、拼出的提示词长什么样、模型请求发了什么、返回了什么。排查"为什么没读到上下文"时只能靠猜。`optimizer-reliability-and-debug` 引入的分级日志与环形缓冲为此提供了数据，但还缺一个只读的查看入口。

2. **自定义优化提示词。** 现在优化用的系统提示词写死在 `gui/src/prompt-assembler.ts`。用户希望能换成自己的提示词（例如团队有自己的提示词规范）。范围限定为"优化用的提示词"，**不触碰 OpenCode 自带的 agent 系统提示词**——那是宿主与会话模型之间的约定，不属于本插件。

## What Changes

- 新增"查看优化过程"能力：只读展示某次优化的收集清单、组装出的提示词、模型请求与响应摘要，数据来自调试日志的环形缓冲，不新增磁盘存储。
- 新增"自定义优化提示词"能力：允许用户配置优化所用的系统提示词，默认等于内置提示词，提供一键恢复默认；只影响优化请求，不影响宿主 agent 的系统提示词。
- 本变更只产出需求规格（proposal ＋ specs），不写实现任务；实现排在 `optimizer-reliability-and-debug` 之后另行安排。

## Capabilities

### New Capabilities

- `optimizer-process-inspection`：只读查看某次优化的收集清单、组装提示词与模型请求/响应。
- `optimizer-custom-prompt`：用户可配置优化所用的系统提示词，默认回退到内置提示词。

### Modified Capabilities

- 无。

## Impact

- 仅为需求规格，不改代码、不改设置、不改文档。
- 依赖 `optimizer-reliability-and-debug` 的环形缓冲与日志字段；自定义提示词会扩展 `prompt-optimizer-settings`（需等 `settings-and-session-context` 归档后再加 delta）。
- 实现与文档（`doc/configuration.md` 等）在本变更被排期实现时补充。