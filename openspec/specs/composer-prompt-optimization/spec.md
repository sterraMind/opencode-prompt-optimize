# composer-prompt-optimization Specification

## Purpose

让用户在 OpenCode 桌面输入框中一键把含糊草稿优化为带条件约束与验收标准的明确需求，并在发送前保留完全控制权。

## Requirements

### Requirement: Composer optimization entry

系统 SHALL 在 OpenCode 桌面输入框上方提供一个优化按钮，并注册一个命令面板命令，二者都能对当前草稿触发优化。系统 SHALL 在输入框不存在或草稿为空时禁用触发并给出提示，不得创建空会话或发送消息。

#### Scenario: Trigger from the composer pill
- **WHEN** 用户在一处活动输入框中填写草稿并点击「优化提示词」按钮
- **THEN** 系统读取该草稿并在发送前开始优化，不向会话发送任何消息

#### Scenario: Trigger from the command palette
- **WHEN** 用户在命令面板执行优化命令
- **THEN** 系统对当前活动输入框的草稿执行与按钮相同的优化流程

#### Scenario: Empty draft or no composer
- **WHEN** 草稿为空或当前界面没有活动输入框
- **THEN** 系统拒绝触发并显示明确提示，输入内容和会话状态保持不变

### Requirement: Safe writeback and undo

系统 SHALL 将优化结果写回当前输入框，且不得自动发送。系统 SHALL 在本次优化前逐字保存原草稿，并提供一次撤销动作把输入框精确恢复为原草稿。

#### Scenario: Write optimized text back
- **WHEN** 优化成功返回
- **THEN** 系统使用 `Composer.SetText` 写回优化结果，会话中未产生用户消息，输入框保持可编辑

#### Scenario: Undo after optimization
- **WHEN** 用户点击撤销或执行撤销命令
- **THEN** 输入框文本逐字恢复为优化前的原草稿，包括空白、换行和 `@` 提及

#### Scenario: Model failure or cancellation
- **WHEN** 模型调用失败或用户在完成前取消
- **THEN** 系统显示错误或取消提示，输入框文本保持为原草稿且撤销动作不丢失

### Requirement: User-selected optimization model

系统 SHALL 允许用户选择优化所用模型：默认使用输入框当前选中的模型，用户也可以在设置页指定一个自定义模型并持久化保存。系统 SHALL NOT 在自定义模型缺失或失效时静默改用输入框模型，而应给出明确错误。

#### Scenario: Select an optimization model
- **WHEN** 用户在设置页（Settings → Prompt Optimizer）打开「Use a custom model」并选择一个宿主模型
- **THEN** 后续优化使用该模型，配置写入宿主 Store 并跨窗口、跨重启保留

#### Scenario: Use the composer model
- **WHEN** 用户关闭「Use a custom model」开关
- **THEN** 后续优化使用输入框当前选中的模型，会话输入框自身的模型选择不被强制更改

#### Scenario: No available model
- **WHEN** 宿主模型目录为空或所选模型不可用
- **THEN** 系统提示用户配置可用模型并中止优化，输入框文本保持不变，且不回退到其他模型

#### Scenario: Custom model not configured
- **WHEN** 「Use a custom model」已打开但没有选择任何模型
- **THEN** 系统提示需要选择模型或关闭该开关，输入框文本保持不变

### Requirement: Structured optimization output

系统 SHALL 生成包含目标、约束、交付内容和可验证验收标准的结构化提示词，并保留用户原有的明确指令与 `@` 提及。信息不足时系统 SHALL 列出待确认项，不得编造项目事实。

#### Scenario: Draft with clear intent
- **WHEN** 用户输入「给登录页加上验证码」
- **THEN** 优化结果包含目标、约束、交付内容、验收标准，并保留验证码这一原始意图

#### Scenario: Draft with missing information
- **WHEN** 用户输入缺少技术栈或范围信息的草稿
- **THEN** 优化结果列出待确认项，不虚构框架、文件路径或接口约定

#### Scenario: Draft with explicit mentions
- **WHEN** 草稿包含 `@` 文件提及或显式格式要求
- **THEN** 优化结果保留这些提及与要求，不删除或替换其目标

### Requirement: Authorized project context

系统 SHALL 通过插件配置控制是否读取项目上下文，默认只读取用户授权的规则与结构信息（如 `AGENTS.md`、README、顶层目录列表及选中文件）。系统 SHALL 排除密钥、凭据和环境文件，且不得在未授权时上传整个仓库。

#### Scenario: Project context enabled
- **WHEN** 用户启用项目上下文且工作区存在 `AGENTS.md`
- **THEN** 优化请求包含该规则文件内容与顶层目录结构，不包含 `.env` 或密钥文件

#### Scenario: Project context disabled
- **WHEN** 用户关闭项目上下文
- **THEN** 优化请求只基于草稿与显式提及的内容，不读取项目文件

### Requirement: Credential and permission hygiene

系统 SHALL 通过 OpenCode 已配置的模型连接或宿主服务发起优化请求，插件不得自行保存、记录或转发 API 密钥与草稿日志。`plugin.toml` SHALL 只声明实际使用的受限能力。

#### Scenario: Credential handling
- **WHEN** 优化请求发起
- **THEN** 插件不读取密钥文件、不写入本地凭据缓存，且不向第三方地址转发用户草稿

#### Scenario: Capability declaration
- **WHEN** 桌面应用展示插件申请的能力清单
- **THEN** 清单只包含插件实际调用的能力，不包含终端、剪贴板等高影响能力

### Requirement: Non-blocking operation state

系统 SHALL 在优化期间显示进行中、成功、失败与可取消的状态，不得阻塞用户在输入框中继续输入或手动发送消息。

#### Scenario: Ongoing optimization
- **WHEN** 优化请求尚未返回
- **THEN** 按钮显示进行中状态并提供取消入口，用户仍可编辑草稿或手动发送消息

#### Scenario: Manual send during optimization
- **WHEN** 用户在优化返回前按下发送
- **THEN** 系统按用户原草稿发送，并在优化结果返回时放弃写回，避免覆盖已发送后的输入
