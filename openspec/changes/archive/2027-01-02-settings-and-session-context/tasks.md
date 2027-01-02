# Tasks

## 1. 设置定义

- [x] 1.1 新建 `gui/src/settings-schema.ts`，导出 `SETTINGS_SCHEMA`、`PluginSettings`、`DEFAULT_SETTINGS`、`resolveSettings(options, stored)`、`contextConfigFrom(settings)` 和 `parseStringList(value)`；验证：`gui/test/settings-schema.test.ts` 覆盖默认值等于原常量、解析顺序、范围截断和旧键名兼容。
- [x] 1.2 让 `gui/src/types.ts` 导出扩展后的 `ContextConfig`（新增 `maxFileBytes`、`docDirectories`、`excludedKeywords`），并用 `DEFAULT_SETTINGS` 生成 `DEFAULT_CONTEXT_CONFIG`；验证：测试断言 `contextConfigFrom(DEFAULT_SETTINGS)` 与 `DEFAULT_CONTEXT_CONFIG` 深度相等。

## 2. 上下文收集

- [x] 2.1 用两端共用的关键字匹配函数 `isExcluded(name, keywords)` 替换正则排除列表；验证：`gui/test/context-collector.test.ts` 仍然排除 `.env`、`key.pem`、`auth.json` 并放行 `src/main.ts`。
- [x] 2.2 让 `gui/src/context-collector.ts` 遵守 `maxFileBytes`，并读取 `docDirectories` 里各目录的文件（按名称排序，总量受 `maxChars` 限制）；验证：测试读取到 `doc/architecture.md`，目录不存在时跳过。
- [x] 2.3 让 `gui/index.ts` 的 `collectServerContext` 接收 `PluginSettings` 参数，不再使用模块常量；验证：`gui/test/server-plugin.test.ts` 用 `contextMaxChars: 20000` 收集到比默认更多的内容，`contextEnabled: false` 时返回空字符串。

## 3. 会话上下文

- [x] 3.1 新建 `gui/src/session-context.ts`，导出 `normalizeSessionMessages`、`selectRecentMessages`、`formatSessionContext` 以及 Desktop 与服务端两个读取函数；验证：`gui/test/session-context.test.ts` 覆盖两种返回形状、角色过滤、条数上限、上限截断和关闭状态。
- [x] 3.2 扩展 `buildOptimizationRequest(draft, contextBlock?, sessionBlock?)`，并在系统提示词里加入指代规则；验证：`gui/test/prompt-assembler.test.ts` 断言各节的顺序和新增规则。
- [x] 3.3 接入 Desktop：在 `runOptimization` 依赖里通过 `sessions.Routed()?.id` 调用 `collectSessionContext(server, id, settings)`；验证：`gui/test/init-wiring.test.ts` 在构建出的 `gui/init.js` 里找到该调用。
- [x] 3.4 接入服务端：在 `/optimize` 处理器里调用 `ctx.session.context({ sessionID })`；验证：服务端插件测试传入含两条消息的假上下文，并断言请求里包含这两条。

## 4. Desktop 设置页

- [x] 4.1 在 `gui/src/host-types.d.ts` 里补充 `slider`、`field` 和窗口上下文的 `CreateEditor` 类型；验证：`pnpm run typecheck` 通过。
- [x] 4.2 按 `SETTINGS_SCHEMA` 渲染设置页（开关、滑块、输入框、模型模式开关、模型目录下拉），每个列表项对应一个 `Editor`；验证：`gui/test/init-wiring.test.ts` 断言构建产物遍历设置定义并创建编辑器。
- [x] 4.3 把设置里的 `requestTimeoutMs` 经 `ModelAdapter.optimize` 传给宿主请求；验证：`gui/test/model-adapter.test.ts` 断言转发的数值，`gui/test/host-completion.test.ts` 断言默认 120 秒。
- [x] 4.4 在 `gui/src/i18n.ts` 补齐新增文案的英文和简体中文，并执行 `node scripts/gen-locales.mjs`；验证：`gui/test/i18n.test.ts` 通过，两个语言文件都包含新键。

## 5. 文档与发布

- [x] 5.1 编写 `doc/hardcoded-config-audit.md`，逐项记录原来写死的数值所在文件、行号、当前值、用途，以及它变成了哪个设置或为什么仍保留为常量；验证：清单里的每个文件和行号都能在 `git show 8e3fb7f:<路径>` 里找到。
- [x] 5.2 更新 `doc/configuration.md`（Desktop 与插件选项的设置表）、`doc/installation.md`（会话上下文不需要新的能力声明，以及升级说明）和 `README.md`；验证：三份文档都新增版本历史行。
- [x] 5.3 执行 `pnpm run typecheck`、`pnpm test`、`pnpm build` 和 `openspec validate settings-and-session-context --strict`；验证：四条命令的退出码都是 0。
- [x] 5.4 把 `package.json` 和 `gui/plugin.toml` 升到 1.2.0 并发布；验证：`npm view @sterra-mind/opencode-prompt-optimizer version` 输出 1.2.0。
- [x] 5.5 更新后在 Desktop 里人工验证：设置页显示三个新的分组、接着上文写的草稿能结合对话完成优化、滑块的数值在重启后保留（2027-01-02 在 Desktop 2.6.x 实机、插件 1.2.2 上完成：设置页「提示词优化器」按顺序显示「模型、项目上下文、会话上下文、请求、高级」五组，项目上下文组含开关、两个滑块与两个文本项，会话上下文组含两个滑块，请求组含超时滑块；在已有对话的会话里输入「把上面的测试也补上」并点「优化」，结果的 ## Goal 直接解析为"为会话上下文功能补充单元测试"，并引用只存在于该会话消息里的事实（`pnpm test` 269 通过、验收子智能体写 `accept-1.2.2.log`、任务 5.5），「撤销」逐字恢复原草稿；Desktop 11:03 重启后从 Store 读到 `customModel` 仍为重启前选的 `google/gemini-4-hydrogen`，`requestTimeoutSeconds` 120、`sessionContextMessages` 6、`sessionContextMaxChars` 6000、`logLevel` warn、`resultApplyMode` manual 与设置页显示一致。证据：设置页截图与 UIA 元素清单、`accept-1.2.2.log`、`acc-result.txt`，存于 `.tmp-run/opc-accept/`）
