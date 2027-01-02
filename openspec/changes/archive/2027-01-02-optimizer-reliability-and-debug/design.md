# Design

## Context

优化器有两条执行路径：Desktop 界面插件（`gui/init.ts`，走 `Composer`/`Sessions`/`Server`/`Models` 等宿主服务）和服务端插件（`gui/index.ts`，供 Web 与 TUI 的 `/optimize` 命令使用）。两条路径共用 `gui/src/` 下的上下文收集、会话上下文、提示词组装和模型适配代码。现状是失败一律静默（返回空串/`null`），切会话直接中止，且只有三处 `console.error`，没有分级、没有开关。

本轮要解决的三件事都受同一个约束限制：插件运行在宿主进程内，不能假设有一个宿主日志服务（已核对，宿主只暴露 `Composer`/`Models`/`Sessions`/`Server`/`Store`/`Toast`/`Workspace`/`I18n`，没有 Logger），也不能把用户内容随意落盘。

## Goals / Non-Goals

**Goals**

- 让每一次"没读到上下文/优化失败"都能在日志里查到原因，同时不改变"失败不中断优化"的现有行为。
- 提供分级调试日志，默认只记 warn/error 的元数据；全量内容日志必须显式开启并告警。
- 切会话时让进行中的优化在后台跑完，结果绑定发起会话，切回原会话才恢复；恢复方式由用户选择（手动确认／自动填回），绝不写进别的会话。
- 默认不写日志文件、不记密钥，避免把敏感内容持久化。

**Non-Goals**

- 不做日志查看 UI（属于低优先级的"查看优化过程"需求，另案）。
- 不开放系统提示词、输出节名、解析正则为用户设置（`doc/hardcoded-config-audit.md` 已定为内部约定）。
- 不引入第三方日志库，不改宿主，不新增磁盘写入。

## Decisions

### 决策 1：日志分级与"全量内容"分离

采用两个正交开关，而不是一个"调试模式"布尔：

- `logLevel` ∈ `off | error | warn | info | debug`，默认 `warn`。控制**哪些事件**被记录。
- `logFullContent` 布尔，默认 `false`。控制**事件是否带正文**（草稿、收集到的上下文块、组装出的提示词、模型请求/响应正文）。只有 `logLevel` 达到 `debug` 且 `logFullContent` 为真时才记正文。

依据（行业通行做法，见 `doc/hardcoded-config-audit.md` 同目录的调研记录）：生产默认关闭 debug/info 这类高容量级别；记录全量载荷（请求/响应体、用户输入）是最容易泄密和撑爆存储的做法，必须显式开启并告警；只记元数据（状态、长度、耗时）而非正文。因此默认 `warn` 只记错误与警告的元数据，正文一律不进日志，除非用户主动开 `logFullContent`。

为什么不直接用单个 `debugMode` 布尔：用户明确要求"配置相应级别"，级别可调比布尔更细；而"全量输出时提供警告"要求把"是否记正文"单独作为一个带告警的开关，和级别分开才能做到"开 debug 看事件流、但默认仍不记正文"。

### 决策 2：日志出口与落盘

- 出口：`console.*`，统一前缀 `[prompt-optimizer]` 并带级别标签。Desktop 里进 webview 控制台，服务端进服务进程日志。
- 不落盘：插件自身不写任何日志文件，避免把用户内容持久化到磁盘（与"Credential and permission hygiene"需求一致）。
- 内存环形缓冲：保留最近约 200 条事件（含级别、时间、事件名、元数据，正文只在 `logFullContent` 开启时短暂保留），供未来"查看优化过程"需求读取。环形缓冲只读、有界、不持久化。

### 决策 3：敏感内容掩码

即使 `logFullContent` 打开，正文里命中排除关键字（`contextExcludedKeywords`，默认含 `key`/`secret`/`token`/`password`/`credential`/`auth`/`.env` 等）或形似令牌/密钥的片段，用 `***` 替换后再记。掩码函数与 `settings-schema.ts` 的 `isExcludedName` 共用关键字来源，避免两套规则漂移。

### 决策 4：失败可见但不中断

三处静默失败改为"记日志＋照常返回空/部分结果"：

- `context-collector.ts`：单文件超限、目录不存在、单文件读取异常，记 `debug`/`warn`（含路径与原因），仍跳过该文件。
- `session-context.ts`：`Server.RequestAsync` 非 2xx 或抛异常，记 `warn`（含状态码/错误），仍返回空串。
- `model-adapter.ts`/`host-completion.ts`：请求失败、超时记 `error`（现有错误文案保留），仍走现有错误返回路径。

理由：现有规格已承诺"失败不破坏优化、允许部分上下文"，本轮只增加可见性，不改变契约，避免回归。

### 决策 5：切会话后台续跑与结果绑定

把一次优化的生命周期从"当前会话"解耦为"发起会话"：

- 触发优化时记录 `originSessionId`、`originDirectory`、原草稿与撤销快照。
- 会话切换（`Sessions.RoutedChanged`）时**不再中止**进行中的请求；让它在后台跑完。
- 结果返回时：
  - 若当前路由会话 == `originSessionId`：按现有逻辑写回输入框。
  - 否则：不写任何输入框，把结果存入"待取结果表"（`Map<sessionId, 结果＋撤销快照>`），上限约 5 个会话，超出按最近最少使用淘汰。
- 用户切回 `originSessionId` 时：若该会话有待取结果，提示"上次的优化结果已就绪"，提供"应用"动作；**不自动覆盖**——若用户在离开期间改过草稿，应用前需用户确认，避免覆盖新输入（呼应"保留完全控制权"）。
- 撤销快照按会话保存，应用后撤销恢复到原草稿。

这样既满足"后台跑、切回恢复"，又守住"绝不把结果写进别的会话"和"不自动发送/不覆盖用户输入"两条既有红线。

### 决策 6：结果应用方式由用户选择

新增设置 `resultApplyMode` ∈ `manual | auto`，默认 `manual`。用户切回发起会话且有待取结果时：

- `manual`（默认）：提示"上次的优化结果已就绪"并提供"应用"动作，等用户点击。
- `auto`：草稿自离开后没有改动，就直接把结果填回输入框（与不切会话时的正常写回效果一致，可撤销）；草稿在离开期间被改过，则转为确认，避免覆盖新输入。

理由：正常（不切会话）流程本来就会在成功后把结果写回输入框，`auto` 只是把这个写回提前到"切回会话的那一刻"，并以草稿比对做保护；默认仍取 `manual`，保持"未经确认不动输入框"的保守行为，想要全自动的用户在设置里打开即可。该设置只作用于 Desktop 路径；服务端 `/optimize` 是单次请求-响应，没有切会话概念。

### 决策 7：硬编码收尾

不新增设置去外置系统提示词/节名/正则（审计已定为内部约定）。只把"文档目录读取的文件类型"（当前写死 `.md`）记为后续小项：它是用户可调的，但属于 `prompt-optimizer-settings` 能力，等 `settings-and-session-context` 归档后再加 delta，避免两个变更同时改同一需求。本轮把这一结论写进 `doc/hardcoded-config-audit.md` v2。

## 已有成熟方案调研（2026-12-30）

实现前对四个方向做了现成方案调研，结论是：**没有可以直接引入的依赖，但每一项都有经过验证的成熟模式可以照搬**。

| 方向 | 候选方案 | 结论 | 依据 |
|------|---------|------|------|
| 日志分级 | `pino`、`winston` | 不采用。两者都是 Node 专用：pino 依赖 worker 线程/进程对象，winston 的 transport 面向文件输出，插件跑在 webview 里两者都用不上 | pino 文档明确面向 Node.js 服务端 |
| 日志分级 | `debug`（visionmedia） | 不引入，但借鉴其"用户自己控制开关"思路。它是浏览器端最成熟的日志库（约 4KB、零依赖、`localStorage` 控制命名空间），但模型只有命名空间白名单，没有级别、没有内容/元数据分离、没有掩码；且本插件配置已统一走 OpenCode Store，再引入 localStorage 开关会出现两个配置入口 | npmjs.com/package/debug#browser-support |
| 日志分级 | syslog 五级（off/error/warn/info/debug） | 采用。这是行业标准分级（源自 syslog RFC 5424，pino、log4j 等均沿用），自研约百行的小模块即可 | RFC 5424；各家日志库文档 |
| 掩码 | `fast-redact`/`redact`（pino 内置同款） | 不引入，但采用其两条经验：①必须在写入前掩码，序列化后再处理会漏（fast-redact 文档自述的 caveat）；②掩码值用固定占位符。我们是自由文本场景，按关键字＋正则匹配，路径式 redact 用不上 | github.com/davidmarkclements/fast-redact |
| 环形缓冲 | `ringbuffer-js`、blessed 内置实现 | 不引入。固定数组＋写满覆盖最旧条目的模式很成熟，200 条元数据体量极小，自研十行代码即可 | 各环形缓冲库 README |
| 切会话后台续跑 | 无现成库 | 这是宿主特有的业务编排，市面上没有对应库。采用的两条通用模式：结果绑定发起会话 ID（而非读取"当前会话"这类瞬时状态）；取消用浏览器标准 `AbortController` | — |

用过的搜索词：`pino vs winston vs debug Electron renderer logging`、`pino redact options secrets masking`、`debug npm package browser localStorage`、`fast-redact caveats performance`、`javascript ring buffer fixed size logging`、`opencode plugin console logging best practice`。没有命中的方向：没有搜到 OpenCode 官方或社区插件里现成的分级日志实现可参考。

来源链接：
- https://npmjs.com/package/debug（浏览器支持一节）
- https://github.com/davidmarkclements/fast-redact（README caveat）
- https://github.com/pinojs/pino（redact 配置与 Node-only 定位）

## Risks / Trade-offs

- **日志泄密**：全量内容日志可能带出敏感内容。缓解：默认关闭＋打开即告警＋关键字掩码＋不落盘。
- **日志噪声/体积**：`debug` 级别事件多。缓解：默认 `warn`；环形缓冲有界；正文不进事件流除非显式开启。
- **待取结果表内存占用**：保存多个会话的结果与撤销快照。缓解：上限 5、LRU 淘汰、应用或丢弃后清除。
- **切回时草稿已被改动**：自动覆盖会丢用户输入。缓解：`manual` 模式一律等用户确认；`auto` 模式在草稿被改过时也转为确认。
- **服务端路径（Web/TUI）无 `Sessions.Routed`**：服务端 `/optimize` 是单次请求-响应，没有"切会话"概念，切会话逻辑只作用于 Desktop 路径；服务端只享受日志与失败可见性。

## Migration Plan

- 三个新设置默认值（`logLevel=warn`、`logFullContent=false`、`resultApplyMode=manual`）保持现有行为：现状本就只 `console.error`，改后默认仍只记错误与警告的元数据；应用方式默认手动确认，与"提示后等确认"的设计一致。
- 旧存储里没有这两个字段，`resolveSettings` 按默认值补齐，老用户无感。
- 切会话行为变化只影响 Desktop 界面路径；服务端单次请求路径不受影响。
- 无破坏性变更，不需要用户迁移操作。

## Open Questions

- （已定）切回原会话时结果如何应用：提供 `resultApplyMode` 设置，`manual`（默认，提示后等用户点应用）与 `auto`（草稿未改动就直接填回，草稿被改过则转为确认），见决策 6。
- （已定）`logLevel` 默认值：按行业通行做法取 `warn`——生产环境默认只记异常，`debug`/`info` 这类高容量级别默认关闭，与"排查上下文没读到这类静默失败"的目标一致。
- 环形缓冲条数（暂定 200）与待取结果上限（暂定 5 个会话）属于工程参数，不影响用户可见行为，先按现值实现，实际使用不够再调。