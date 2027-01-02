# optimizer-session-context Specification

## Purpose

优化请求携带当前会话最近的对话内容，让接着上文写的草稿（「上面的测试」「同上」）保留指代对象。该功能在 Desktop、Web 和 TUI 上的行为一致，并受两个设置的上限约束。

## Requirements

### Requirement: Recent conversation in the optimization request

插件 SHALL 把当前会话最近 `sessionContextMessages` 条用户消息和助手消息中的文字放进优化请求，格式为 `## Recent Conversation` 一节，位置在用户草稿之后、项目上下文之前。

#### Scenario: Follow-up draft refers to an earlier turn

- **WHEN** 会话最近几条消息在讨论一个失败的测试，草稿是「把上面的测试也补上」
- **THEN** 发给优化模型的请求在 `## Recent Conversation` 下包含这些消息

#### Scenario: Only text is included

- **WHEN** 某条消息只有工具调用部分或没有文字，或者它的角色既不是用户也不是助手
- **THEN** 这条消息或这个部分被省略

#### Scenario: Message count limit

- **WHEN** 会话有 30 条消息，`sessionContextMessages` 为 6
- **THEN** 请求只包含最后 6 条

#### Scenario: Character budget

- **WHEN** 选中的消息总字数超过 `sessionContextMaxChars`
- **THEN** 最早的一条被截断，超出上限的内容不发送

#### Scenario: Disabled

- **WHEN** `sessionContextMessages` 为 0
- **THEN** 请求里没有 `## Recent Conversation` 一节

#### Scenario: Unreadable session

- **WHEN** 会话消息读取失败
- **THEN** 优化在没有对话内容的情况下继续进行，不为此报错

### Requirement: Self-contained output

系统提示词 SHALL 要求优化模型用对话内容弄清草稿里的指代，并且让改写后的提示词单独拿出来也能读懂。

#### Scenario: Reference resolved

- **WHEN** 草稿写的是「把这个也修了」，而对话里提到了具体的缺陷
- **THEN** 优化后的提示词写出那个缺陷，而不是「这个」
