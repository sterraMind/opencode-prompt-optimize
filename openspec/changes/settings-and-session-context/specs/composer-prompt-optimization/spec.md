# Spec Delta

## MODIFIED Requirements

### Requirement: Authorized project context

系统 SHALL 通过插件设置控制项目上下文的读取：是否读取、字符上限、单个文件的读取上限、架构文档目录和排除关键字，这些设置在 Desktop 设置页和 `opencode.json` 插件选项里都可修改，默认值与 1.1.0 写死的数值一致。默认读取用户授权的规则与结构信息（`AGENTS.md`、README、顶层目录列表、文档目录里的文件及选中文件）。系统 SHALL 排除文件名命中排除关键字的文件（默认覆盖 `.env`、密钥、凭据等），且不得在未授权时上传整个仓库。

#### Scenario: Project context enabled

- **WHEN** 用户启用项目上下文且工作区存在 `AGENTS.md`
- **THEN** 优化请求包含该规则文件内容与顶层目录结构，不包含 `.env` 或密钥文件

#### Scenario: Project context disabled

- **WHEN** 用户关闭项目上下文
- **THEN** 优化请求只基于草稿、会话上下文与显式提及的内容，不读取项目文件

#### Scenario: Documentation directories on Desktop

- **WHEN** 用户在 Desktop 上启用项目上下文且工作区存在 `doc/architecture.md`
- **THEN** 优化请求在上限内包含该文件的内容

#### Scenario: Custom exclusion keywords

- **WHEN** 用户把 `private` 加入排除关键字
- **THEN** 文件名含 `private` 的文件不再被读取
