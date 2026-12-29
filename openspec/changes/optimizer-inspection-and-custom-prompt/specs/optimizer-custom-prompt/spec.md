# Spec Delta

## Purpose

允许用户自定义"优化用的系统提示词"，以便套用团队或个人的提示词规范。范围仅限优化请求所用的提示词，明确不涉及 OpenCode 自带的 agent 系统提示词。本需求为规格先行，实现排在 `optimizer-reliability-and-debug` 之后。

## ADDED Requirements

### Requirement: Custom optimization prompt

系统 SHALL 允许用户配置优化所用的系统提示词；未配置或选择恢复默认时，使用内置提示词。自定义提示词 SHALL 只影响优化请求，系统 SHALL NOT 修改宿主或会话的 agent 系统提示词。用户 SHALL 能一键恢复内置提示词。

#### Scenario: Use a custom prompt

- **WHEN** 用户填写自定义优化提示词并保存
- **THEN** 后续优化请求使用该自定义提示词，宿主 agent 的系统提示词不受影响

#### Scenario: Restore the built-in prompt

- **WHEN** 用户执行恢复默认
- **THEN** 优化请求回到内置提示词，自定义内容被清除

#### Scenario: Custom prompt does not touch the agent system prompt

- **WHEN** 自定义优化提示词被保存或生效
- **THEN** OpenCode 会话自身的 agent 系统提示词保持不变

### Requirement: Custom prompt validation and fallback

系统 SHALL 在校验自定义提示词非空且未超出合理长度后才启用它；当自定义提示词为空、缺失或无效时，系统 SHALL 回退到内置提示词并提示，而不是发起缺少系统提示词的请求。

#### Scenario: Empty custom prompt falls back

- **WHEN** 自定义提示词被清空
- **THEN** 系统回退到内置提示词并提示用户，不使用空提示词发起优化

#### Scenario: Overly long custom prompt

- **WHEN** 自定义提示词超出设定上限
- **THEN** 系统提示超出上限并不启用该提示词，继续使用内置提示词