# Tasks

## 1. 项目基线与代码索引

- [x] 1.1 建立项目 README.md、doc/ 目录说明与版本管理约定（v1.0.0），并验证 `git status` 显示 `.notes/` 被忽略、公开文档位于 `doc/`
- [x] 1.2 创建 `gui/` 插件目录骨架与 `package.json`（仅声明开发脚本与测试命令，不引入运行时依赖），验证 `node --test` 可运行
- [x] 1.3 使用 `gitnexus`、`serena`、`openviking` 为项目建立代码索引，验证三条命令均能输出索引状态或初始化结果
- [x] 1.4 核对本机 Desktop 2.6.5 的实际 contract 版本与 `opencode-desktop --plugin-index` 输出，把结论写入 `.notes/decisions/ADR-001-gui-plugin-runtime.md` 的核对记录

## 2. 核心纯逻辑与单元测试

- [x] 2.1 实现提示词组装模块，输出目标、约束、交付内容、验收标准与待确认项，并保留 `@` 提及和原始明确要求；用单元测试验证结构化字段齐全且不编造项目事实
- [x] 2.2 实现项目上下文收集模块，默认只读取 `AGENTS.md`、`README*`、顶层目录列表与已授权提及文件，排除 `.env*`、密钥与凭据文件；用单元测试断言请求体不含被排除文件内容
- [x] 2.3 实现优化状态机与撤销栈，覆盖 `idle → running → succeeded | cancelled`、操作标识过期与逐字恢复；用单元测试验证空草稿、模型失败、取消、手动发送后放弃写回四种场景
- [x] 2.4 为上述模块补充测试报告并写入 `.notes/design/core-module-tests.md`，验证 `node --test` 全部通过且无失败用例

## 3. 模型适配器与配置契约

- [x] 3.1 按本机 Desktop 契约确认已配置模型的文本生成通道，实现单一模型适配器，复用宿主连接且不读取或保存密钥；用单元测试验证适配层不接触凭据文件、不写本地草稿日志
- [x] 3.2 实现模型可用性校验与用户选择逻辑，优先使用用户选定模型，模型目录为空或调用失败时返回明确错误；用单元测试验证无模型、模型不可用、调用超时三类错误路径
- [x] 3.3 编写 `doc/configuration.md`（v1.0.0）说明插件选项、上下文开关、模型选择与最小权限，验证文档中每项配置名与代码一致

## 4. GUI 插件入口

- [x] 4.1 编写 `gui/plugin.toml` 与 `gui/init.ts`，用 `plugin.defineWindow` 注册 `AddComposerPill` 和 `AddCommand`，验证 `opencode-desktop --plugin-index` 能列出插件与贡献
- [x] 4.2 接入 `Composer.Text()`、`Composer.SetText()`、`Composer.Directory()`、`Composer.Model()` 与 `Models.List()`，实现按钮触发、结果写回、绝不自动发送和一次撤销；Desktop 2.6.5 实机截图确认输入框上方出现 "Optimize Prompt" 按钮，且发送前无会话消息
- [x] 4.3 实现进行中、成功、失败、可取消状态与取消入口，并确保运行中用户仍可编辑或手动发送；单元测试覆盖取消、过期写回与撤销路径（`gui/test/gui-controller.test.ts` 等）

> 4.2 与 4.3 的代码实现与单元测试已完成，Desktop 实机由用户提供的截图确认按钮出现；设置页人工验证见 5.6。

## 5. 模型配置设置页

- [x] 5.1 实现模型配置模块 `gui/src/model-config.ts`（`ModelConfig`、`parseModelRef`、`formatModelRef`、`normalizeModelConfig`、`resolveModelConfig`），用单元测试覆盖解析、格式化、非法值与选项/存储优先级
- [x] 5.2 扩展模型适配器支持 `composer` / `custom` 两种模式：custom 模式未配置模型或模型不在目录中时报明确错误，绝不回退到输入框模型；用单元测试覆盖两类错误与模式切换
- [x] 5.3 在 `gui/plugin.toml` 声明 `[[stores]] name = "modelConfig"`，通过宿主 Store 服务持久化配置并监听 `Changed` 实现跨窗口同步
- [x] 5.4 用 `ctx.AddSettingsPage` 注册 Settings → Prompt Optimizer 页面，提供「Use a custom model」开关与模型下拉框（选项来自 `Models.List()`），配置变更后刷新页面与输入框按钮
- [x] 5.5 切换会话时取消进行中的优化并清空撤销栈，避免上一个会话的结果写回新会话；输入框文本变化与提交信号同样使过期结果失效
- [ ] 5.6 人工验证：Desktop 中设置页可选择模型并生效、切换会话后按钮状态复位、custom 模型失效时提示明确错误

## 6. Web 与 TUI 端支持

- [x] 6.1 新增服务端入口 `gui/index.ts`，通过 `ctx.command.transform` 注册 `/optimize` 命令，使 Web 页面与 TUI 都能调用；用单元测试覆盖上下文收集、结构化渲染与模型选择
- [x] 6.2 服务端上下文收集读取 `AGENTS.md`、`README*`、顶层目录、`doc/`、`docs/` 与 @ 提及文件，排除凭据与密钥文件；用单元测试验证排除规则生效
- [x] 6.3 优化结果通过 `ctx.session.prompt({ resume: false })` 写回当前会话收件箱，不自动启动 Agent；用 `/api/session/{id}/command` 端到端验证收件箱内容与元数据
- [x] 6.4 支持通过插件选项 `model` 或 `modelMode: "custom"` 指定优化模型，custom 模式无效时报明确错误；用单元测试覆盖有效与无效两种路径
- [x] 6.5 更新 `README.md`、`doc/configuration.md`、`doc/installation.md` 说明三端使用方式，运行 `openspec validate --strict` 校验规格

## 7. 集成验收与回归

- [x] 7.1 按规格逐条执行验收清单：按钮与命令入口、空草稿、模型选择与失败、结构化输出、上下文授权、撤销、权限清单；把结果写入 `.notes/design/acceptance-report.md`（人工界面项在报告中列为待确认）
- [x] 7.2 编写公开文档 `doc/competitive-analysis.md`（v1.0.0），汇总竞品交互、用户需求证据与差异方向，并附可核验链接；验证所有链接与 `.notes/research/market-research.md` 一致
- [x] 7.3 运行 `node --test` 全量回归与 `openspec validate add-composer-prompt-optimization --strict`，验证测试全部通过且规格校验无错误
- [x] 7.4 按功能点完成约定式 git 提交，验证 `git log --oneline` 每条提交对应一个原子功能且不含 `.notes/` 私密调研文件

## 8. 界面语言与正式安装

- [x] 8.1 新增 `gui/src/i18n.ts` 作为文案唯一来源，内置英文与简体中文两套消息，覆盖按钮、菜单、命令、设置页与错误提示；由 `scripts/gen-locales.mjs` 生成 `gui/locales/en.json` 与 `zh.json`，用单元测试验证两种语言键集合一致且与源文件相同
- [x] 8.2 监听宿主 `I18n.Changed`，切换界面语言时撤销并重新注册按钮、命令与设置页；模型适配器错误改为稳定错误码再翻译；验证 `pnpm test` 144 个用例通过、`pnpm run typecheck` 无错误
- [x] 8.3 新增 `scripts/install-plugin.mjs`，把运行文件复制到 Desktop 数据目录 `plugins/opencode-prompt-optimizer/`（支持 `--target`、`--remove`，排除测试与构建元数据）；验证安装后目录 18 个文件、132449 字节，低于 16 MiB / 512 文件上限
- [x] 8.4 更新 `README.md`、`doc/installation.md`（1.0.5）、`doc/configuration.md`（1.3.0），区分 Desktop 界面插件安装位置与服务器 `plugins` 登记，补充界面语言说明；版本号升至 1.1.0

## 9. 发布

- [ ] 9.1 在 GitHub（sterraMind）创建仓库并推送，打 `v1.1.0` 标签；用 `gh repo view` 与 `git ls-remote --tags` 验证
- [ ] 9.2 发布到 npm：确认包名（`opencode-prompt-optimizer` 已被占用，需改用作用域包名）、`package.json` 增加非私有的发布配置与 `./gui-experimental` 导出、执行 `npm publish` 后用 `npm view` 验证

## 8. 界面语言与安装脚本

- [x] 8.1 新增 `gui/src/i18n.ts` 作为界面文案唯一来源，内置英文与简体中文两套消息，覆盖按钮、菜单、命令、设置页与错误提示；`scripts/gen-locales.mjs` 生成 `gui/locales/en.json` 与 `zh.json`，`gui/test/i18n.test.ts` 验证两种语言键集合一致且与 json 文件同步
- [x] 8.2 监听宿主 `I18n.Changed`，切换界面语言时撤销并用新语言重新注册按钮、命令与设置页；模型适配器错误改为携带稳定错误码，经翻译键输出本地化文案；用 `gui/test/init-wiring.test.ts` 与 `gui/test/gui-controller.test.ts` 覆盖
- [x] 8.3 新增 `scripts/install-plugin.mjs`，把 `plugin.toml`、`init.js`、`locales/`、`icons/` 复制到 Desktop 数据目录 `plugins/opencode-prompt-optimizer/`，支持 `--target` 与 `--remove`；验证安装目录 18 个文件 132449 字节，低于 16 MiB / 512 文件上限
- [x] 8.4 更新 `README.md`（1.1.0）、`doc/installation.md`（1.0.5）、`doc/configuration.md`（1.3.0），区分 Desktop 界面插件安装位置与服务器插件登记；运行 `openspec validate --strict` 校验
- [ ] 8.5 发版准备：创建 GitHub 仓库（sterraMind）、确定 npm 包名并登录 npm，发布 1.1.0

## Workflow follow-up

- 满足评审要求后运行 `openspec archive add-composer-prompt-optimization` 并验证归档结果。