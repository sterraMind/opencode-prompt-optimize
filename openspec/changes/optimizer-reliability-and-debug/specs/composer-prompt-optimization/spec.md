# Spec Delta

## MODIFIED Requirements

### Requirement: Non-blocking operation state

系统 SHALL 在优化期间显示进行中、成功、失败与可取消的状态，不得阻塞用户在输入框中继续输入或手动发送消息。用户在优化完成前切换到另一个会话时，系统 SHALL 让该次优化在后台继续执行，不得中止，也不得把结果写入用户当前所在的其他会话的输入框；结果 SHALL 绑定到发起优化时的那个会话。用户切回发起会话时，系统 SHALL 提供该次结果（恢复写回，或提示可应用并由用户确认），且不得在用户未确认时覆盖用户切换期间重新输入的内容。撤销快照 SHALL 按发起会话保存。

#### Scenario: Ongoing optimization

- **WHEN** 优化请求尚未返回
- **THEN** 按钮显示进行中状态并提供取消入口，用户仍可编辑草稿或手动发送消息

#### Scenario: Manual send during optimization

- **WHEN** 用户在优化返回前按下发送
- **THEN** 系统按用户原草稿发送，并在优化结果返回时放弃写回，避免覆盖已发送后的输入

#### Scenario: Switch session while optimizing

- **WHEN** 用户在优化返回前切换到另一个会话
- **THEN** 优化在后台继续执行不中止，系统不把结果写入新会话的输入框，结果绑定到发起优化的会话

#### Scenario: Return to the originating session with a pending result

- **WHEN** 用户切回发起优化的会话且该会话存在待取结果
- **THEN** 系统提示结果已就绪并提供应用动作；若草稿在离开期间被改动，应用前需用户确认，不自动覆盖

#### Scenario: Result never leaks to another session

- **WHEN** 优化在用户停留在其他会话期间完成
- **THEN** 该结果不出现在其他会话的输入框中，只保留为发起会话的待取结果