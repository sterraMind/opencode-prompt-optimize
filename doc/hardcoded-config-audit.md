# 硬编码配置清单

**版本**: 1.1.0  
**最后更新**: 2026-12-30  
**对照提交**: `8e3fb7f`（对应 npm 包 `@sterra-mind/opencode-prompt-optimizer@1.1.0`）

## 目的

这份清单逐项列出提示词优化器在 1.1.0 版本里写死在代码中的每一个数值和列表，说明它在当前代码里的位置、用途，以及它在 `settings-and-session-context` 这个 OpenSpec 变更里变成了哪个设置项。系统提示词、输出格式的节名（`## Goal`、`## Constraints` 等）和解析正则不在这份清单里，因为它们是插件和优化模型之间的约定，由单元测试固定，用户不需要调整它们。

下表里的行号都对应提交 `8e3fb7f` 的文件内容，可以用 `git show 8e3fb7f:gui/src/types.ts` 核对。

## 清单

| 位置 | 写死的内容 | 用途 | 去向 |
|------|-----------|------|------|
| `gui/src/types.ts:87` | `maxChars: 8000` | 项目上下文的总字符上限，`AGENTS.md`、顶层目录、文档目录和提及文件共用这个上限 | 设置项 `contextMaxChars`，默认 8000，范围 1000 到 50000 |
| `gui/src/context-collector.ts:132`、`gui/index.ts:74` | `MAX_FILE_BYTES = 32 * 1024` | 单个文件最多读取 32 KiB，超过就整个跳过（`context-collector.ts:141`、`index.ts:83`） | 设置项 `contextMaxFileKb`，默认 32，范围 4 到 1024；两端共用同一个值，收集时乘以 1024 |
| `gui/index.ts:131` | `["doc", "docs"]` | 服务端 `/optimize` 命令读取架构文档的目录；只读取其中的 `.md` 文件（`index.ts:136`） | 设置项 `contextDocDirectories`，默认 `["doc", "docs"]`；Desktop 端原来不读文档目录，这次改为读取同一组目录 |
| `gui/src/types.ts:92-101` | 八个排除正则：`.env`、`.git/`、`key`、`secret`、`credential`、`password`、`token`、`auth` | 文件名命中其中任何一个就不读取；Desktop 端（`gui/src/context-collector.ts:13`）和服务端（`gui/index.ts:23`）都引入这同一个数组 | 设置项 `contextExcludedKeywords`，默认是同样八个关键字，判定规则改为不区分大小写的子串匹配，效果与原来的正则相同 |
| `gui/src/types.ts:86` | `enabled: true` | 是否读取项目上下文 | 设置项 `contextEnabled`，默认 `true` |
| `gui/src/types.ts:88` | `includeMentions: true` | 是否读取草稿里 `@` 提及的文件（`context-collector.ts:87`、`index.ts:152`） | 设置项 `contextIncludeMentions`，默认 `true` |
| `gui/src/host-completion.ts:103` | `DEFAULT_REQUEST_TIMEOUT_MS = 120_000` | 一次优化请求的总超时，同时换算成接口参数 `timeout`（秒，范围 1 到 300，`host-completion.ts:240`） | 设置项 `requestTimeoutSeconds`，默认 120，范围 5 到 300 |
| `gui/init.ts:202` | `collectContext(dir, mentions, undefined, workspace)` 的第三个参数传 `undefined` | Desktop 端每次优化都把第三个参数传成 `undefined`，收集器的参数默认值（`gui/src/context-collector.ts:41`）于是回落到 `DEFAULT_CONTEXT_CONFIG`，没有任何入口可以改 | 改为传入由设置解析出的 `ContextConfig` |
| `gui/index.ts:98` | `const config = DEFAULT_CONTEXT_CONFIG` | 服务端 `/optimize` 每次都用默认配置，`opencode.json` 里只能改模型，不能改上下文 | 改为从插件选项解析出的 `PluginSettings` |
| `gui/src/model-adapter.ts:278-281` | 调用 `completion.complete` 时没有传 `requestTimeoutMs` | 超时永远是 `host-completion.ts` 里的默认值 | 把设置里的超时经 `optimize` 的参数传给宿主请求 |
| `gui/src/model-adapter.ts:169` | 错误文案 “...or raise the timeout in the plugin settings.” | 超时失败时提示用户去插件设置里调大超时，但 1.1.0 并没有这样的设置 | 文案保留；`requestTimeoutSeconds` 落地后这句话才成立 |

## 仍然保留为常量的内容

- `gui/src/host-completion.ts:240` 的 `Math.min(300, Math.max(1, ...))`：这是宿主接口对 `timeout` 参数的合法范围，不是插件自己的偏好。设置项的滑块范围（5 到 300）落在它里面。
- `gui/src/host-completion.ts:200` 的 `Math.round(timeoutMs / 1000)`：只用于把毫秒换算成错误文案里的秒数。
- `gui/src/prompt-assembler.ts` 的节名和解析正则：改掉它们会让 `parseOptimizedResult` 无法识别优化结果，所以不开放为设置。

## 两端不一致的地方

1.1.0 的 Desktop 端和服务端是两套独立实现，这次变更让它们共用同一份设置：

- 服务端读取 `doc/` 和 `docs/`（`gui/index.ts:131`），Desktop 端不读取任何文档目录。
- 服务端有自己的 `MAX_FILE_BYTES`（`gui/index.ts:74`），Desktop 端另有一个同名常量（`gui/src/context-collector.ts:132`），数值相同但没有共用代码。
- 排除规则是共用的（两端都引入 `gui/src/types.ts:92-101` 的 `EXCLUDED_PATTERNS`），但两端各写了一遍调用它的判断逻辑。

## 新增的设置项（1.1.0 里没有对应的常量）

| 设置项 | 默认值 | 说明 |
|--------|--------|------|
| `sessionContextMessages` | 6 | 优化请求携带当前会话最近几条消息，范围 0 到 40，0 表示关闭 |
| `sessionContextMaxChars` | 6000 | 这些消息的总字符上限，范围 500 到 50000 |
| `logLevel` | `warn` | Desktop 诊断日志级别（`off` / `error` / `warn` / `info` / `debug`），默认只记异常 |
| `logFullContent` | 关闭 | 日志是否附带草稿、上下文与模型输出正文；只在 `logLevel` 为 `debug` 时生效，写入前掩码 |
| `resultApplyMode` | `manual` | 切回发起优化的会话时如何应用后台结果：`manual` 先提示再应用，`auto` 在草稿未改动时直接写入 |

后三项来自 `optimizer-reliability-and-debug` 变更：1.1.0 里这些行为没有对应的常量，而是固定的 `console.error` 输出与「切换会话即取消」的硬编码流程，现在改为可配置。

## 核对方法

在仓库根目录执行下面的命令可以重新得到上表「位置」列里的行号：

```powershell
git grep -n -E "MAX_FILE_BYTES|maxChars: 8000|includeMentions: true|120_000|\.env|for \(const dirName of|DEFAULT_CONTEXT_CONFIG" 8e3fb7f -- gui
```

## 版本历史

| 版本 | 日期 | 变更内容 |
|------|------|----------|
| 1.0.0 | 2026-12-27 | 首版：列出 1.1.0（提交 `8e3fb7f`）里写死的 11 处数值与列表、仍然保留为常量的内容、两端的不一致，以及新增的两个会话上下文设置项 |
| 1.1.0 | 2026-12-30 | 「新增的设置项」补上 `logLevel`、`logFullContent`、`resultApplyMode`（来自 `optimizer-reliability-and-debug` 变更） |
