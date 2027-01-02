# optimizer-debug-logging Specification

## Purpose

给提示词优化器一套分级的调试日志：默认只记错误与警告的元数据，全量内容必须显式开启并告警，敏感内容掩码，失败可见但不中断优化，且默认不写日志文件、不记密钥。

## Requirements

### Requirement: Leveled structured logging

系统 SHALL 提供一个可配置的日志级别（`off`、`error`、`warn`、`info`、`debug`，默认 `warn`），并以统一前缀和级别标签输出结构化事件。默认级别下记录的事件 SHALL 只含元数据（事件名、会话标识、文件数、字节数、耗时、错误信息），不得包含用户草稿、项目上下文内容、组装出的提示词或模型请求/响应正文。

#### Scenario: Default level records metadata only

- **WHEN** 用户没有改动日志设置并触发一次优化
- **THEN** 日志包含事件名、耗时与错误信息（若有），但不包含草稿文本、收集的上下文正文或提示词正文

#### Scenario: Debug level adds event metadata

- **WHEN** 用户把 `logLevel` 设为 `debug` 并触发一次优化
- **THEN** 日志额外记录收集到的文件数量与字节数、会话消息条数、各阶段耗时等元数据，仍不含正文

#### Scenario: Level off disables logging

- **WHEN** 用户把 `logLevel` 设为 `off`
- **THEN** 系统不记录任何调试事件

### Requirement: Full-content logging is opt-in and warned

系统 SHALL 仅在用户显式开启全量内容日志（`logFullContent`）且 `logLevel` 为 `debug` 时，才记录草稿、收集到的上下文块、组装出的提示词和模型请求/响应正文。开启全量内容日志时系统 SHALL 给出明确警告，提示日志将包含敏感内容、仅用于临时排查。系统 SHALL 对正文中命中排除关键字或形似密钥/令牌的片段做掩码后再记录。

#### Scenario: Enabling full content shows a warning

- **WHEN** 用户打开 `logFullContent`
- **THEN** 系统提示全量内容日志会记录草稿、项目上下文与模型输出等敏感内容，仅建议临时开启

#### Scenario: Full content is masked

- **WHEN** `logFullContent` 打开且某段正文含疑似密钥或命中排除关键字的内容
- **THEN** 日志中该片段被替换为掩码，不以原文出现

#### Scenario: Default never logs content

- **WHEN** `logFullContent` 关闭（默认）
- **THEN** 即使 `logLevel` 为 `debug`，日志也不含任何正文，只有元数据

### Requirement: Silent failures become visible

系统 SHALL 在项目上下文收集、会话上下文读取和模型请求失败时按级别记录日志，而不是静默吞掉。记录失败 SHALL NOT 中断优化流程：允许以部分或空的上下文继续优化，与既有的"失败不破坏优化"行为一致。

#### Scenario: Context file failure is logged

- **WHEN** 某个项目文件超过单文件上限或读取抛异常
- **THEN** 系统记录该文件路径与原因（`debug`/`warn` 级），跳过该文件并继续收集其余文件

#### Scenario: Session fetch failure is logged

- **WHEN** 读取当前会话消息的请求返回非 2xx 或抛异常
- **THEN** 系统记录状态码或错误信息（`warn` 级），并以空会话上下文继续优化

#### Scenario: Model request failure is logged and surfaced

- **WHEN** 模型请求失败或超时
- **THEN** 系统记录错误（`error` 级），保留现有的用户可见错误提示，且不写回输入框

### Requirement: No secrets and no unprompted disk writes

系统 SHALL NOT 在日志中记录 API 密钥、令牌或凭据，也 SHALL NOT 在未经用户操作时把日志写入磁盘文件。日志输出到宿主控制台与一个有界的内存环形缓冲，环形缓冲不持久化。

#### Scenario: No credential material in logs

- **WHEN** 任何日志事件被记录
- **THEN** 其中不包含密钥、令牌或凭据原文

#### Scenario: No log files written by default

- **WHEN** 优化完成或失败
- **THEN** 插件不在磁盘上创建或追加任何日志文件
