# Spec Delta

## Purpose

让用户能只读地回看某次优化到底做了什么：收集了哪些文件、组装出的提示词、发给模型的请求和模型的响应，用于排查"为什么没读到上下文"这类问题。数据来自调试日志的有界环形缓冲，不新增磁盘存储。本需求为规格先行，实现排在 `optimizer-reliability-and-debug` 之后。

## ADDED Requirements

### Requirement: Inspect a past optimization

系统 SHALL 提供一个只读视图，展示选定优化的：收集到的文件清单（路径、字节数、是否被跳过及原因）、组装出的提示词分节、模型请求的目标模型与参数、模型响应的状态或正文摘要。该视图 SHALL 只读，不修改输入框、会话或设置。

#### Scenario: View collected files

- **WHEN** 用户打开某次优化的详情
- **THEN** 视图列出收集到的文件路径与字节数，以及被跳过的文件和原因

#### Scenario: View assembled prompt

- **WHEN** 用户查看某次优化
- **THEN** 视图展示组装出的提示词各节内容（受 `logFullContent` 与掩码约束，默认不展示正文时给出提示）

#### Scenario: View is read-only

- **WHEN** 用户在查看过程中
- **THEN** 视图不修改输入框、不发送消息、不更改任何设置

### Requirement: Inspection respects privacy defaults

系统 SHALL 默认不在查看视图里展示草稿、上下文或提示词正文，除非 `logFullContent` 已开启；展示时 SHALL 沿用日志的掩码规则。系统 SHALL NOT 因查看操作而把内容写入磁盘。

#### Scenario: Default hides content

- **WHEN** `logFullContent` 关闭
- **THEN** 查看视图只显示元数据（文件数、字节数、耗时、状态），不显示正文

#### Scenario: No disk write from viewing

- **WHEN** 用户查看优化详情
- **THEN** 系统不因查看而创建或追加任何日志文件