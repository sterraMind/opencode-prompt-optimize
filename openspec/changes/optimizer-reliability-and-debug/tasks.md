# Tasks

## 1. 日志基础设施

- [x] 1.1 新建 `gui/src/debug-log.ts`：导出 `createLogger({ level, fullContent, keywords, capacity, sink })`，提供 `error/warn/info/debug` 方法与 `entries()`，统一前缀 `[prompt-optimizer]`，级别过滤（off < error < warn < info < debug），正文只在 `logLevel=debug` 且 `logFullContent` 时记录并经 `maskSecrets` 掩码，环形缓冲默认 200 条。验证：`gui/test/debug-log.test.ts` 17 个用例覆盖级别过滤、默认不含正文、开启后含正文、键值对/Bearer/关键字掩码、环形缓冲上限、sink 抛错不影响调用方。
- [x] 1.2 在 `gui/src/settings-schema.ts` 增加 `logLevel`（默认 `warn`）、`logFullContent`（默认 `false`）与 `resultApplyMode`（默认 `manual`），归入新分组 `advanced`，新增 `choice` 控件类型与 `choices` 字段，`coerceSetting` 对非法枚举值回落默认。验证：`gui/test/settings-schema.test.ts` 断言三个默认值、`advanced` 分组、旧存储缺字段回落默认、非法 `logLevel`/`resultApplyMode` 被纠正、合法值被接受。
- [x] 1.3 Desktop 设置页渲染这三个设置（`logLevel` 与 `resultApplyMode` 走 `case "choice"` → `ui.select`，`logFullContent` 走开关），`applySettings` 发现 `logFullContent` 由关变开时弹一次 `toastInfo` 提醒并记 `settings.fullContentEnabled`；`gui/src/i18n.ts` 补齐 `settings.sectionAdvanced`、三个设置的标题/说明、`toast.logFullContent*`、`toast.resultReady*`、`row.applyPending.*` 中英键，`node scripts/gen-locales.mjs` 输出 `en=73 zh=73 missingInZh=0`。验证：`gui/test/init-wiring.test.ts` 新增 5 个用例断言构建产物含 `case "choice"`、`ui.select(`、`settings.sectionAdvanced`、`toast.logFullContentTitle`、`createLogger({` 两处调用与 `adapter.setLogger(logger)`；`gui/test/i18n.test.ts` 通过。

## 2. 失败可见化

- [x] 2.1 `gui/src/context-collector.ts`：`collectContext` 增加可选 `log` 参数；Workspace 缺失记 `context.noWorkspace`（warn），顶层目录失败记 `context.listDirFailed`（warn），文档目录失败记 `context.docDirSkipped`（debug），`safeReadFile` 对不存在/超限/空内容记 `context.fileSkipped`（debug，带 `reason`），读取抛错记 `context.readFileFailed`（warn，带 `path` 与 `error`）；全部仍跳过并继续。验证：`gui/test/context-collector.test.ts` 注入 `ReadFileAsync` 抛错，断言 `context.readFileFailed` 带 `error`/`path` 且 `AGENTS.md` 仍被读到；`maxFileBytes=50` 时断言 `context.fileSkipped` 的 `reason` 为 `tooLarge`。
- [x] 2.2 `gui/src/session-context.ts`：`collectSessionContext` 增加可选 `log` 参数；非 2xx 记 `session.messagesFailed`（warn，带 `status`/`ok`/`error`），抛异常记同名事件（warn，带 `error`），成功记 `session.collected`（debug，带 `sessionId`/`messages`/`used`），缺 Server 记 `session.noServer`（debug）；仍返回空串。验证：`gui/test/session-context.test.ts` 注入 500 响应与抛错服务，断言两条 `warn` 事件的 `status`、`ok`、`error`；注入成功响应断言 `session.collected` 的计数。
- [x] 2.3 `gui/src/model-adapter.ts`：新增 `setLogger()`，`optimize` 的 catch 记 `model.requestFailed`（error，带 `code`/`error`/`timeout`）；`host-completion.ts` 抛出的超时、HTTP 失败、取消都经该 catch 记录，现有错误返回路径不变。验证：`gui/test/model-adapter.test.ts` 注入失败/超时/模型不可用三种 completion，断言 `optimize` 仍返回原错误对象、三条 `error` 事件的 `timeout` 与 `code` 正确、日志里不含草稿；成功调用不产生 `error` 事件。

## 3. 切会话后台续跑

- [x] 3.1 `gui/src/gui-controller.ts`：`start()` 记录 `originSessionId` 与 `opOrigins`（每个操作各记来源会话）；`onSessionChanged` 不再中止进行中的请求，只把状态切到 idle；请求未结束就切回发起会话时恢复 running 并可取消。验证：`gui/test/gui-controller.test.ts`「leaving the session keeps the request running and does not abort」断言 `signal.aborted === false`；「returning while still in flight restores the running pill」断言状态恢复为 running；「explicit cancel still works after returning」断言取消生效；「a second run in another session does not steal the first run's home」断言两次运行各自归属。
- [x] 3.2 `settle()` 按操作自己的来源会话决定去向：同会话写回，异会话存入 `pending`（`parkPending` 上限 5，Map 插入序即 LRU）；`onSessionChanged` 到达有结果的会话时，`manual` 触发 `onPendingResult` 并暴露 `applyPendingResult()`，`auto` 且草稿与 `op.originalText` 一致时直接写入，否则转为 `manual` 路径；失败结果不驻留。验证：测试覆盖「切走→完成→不写新会话」「手动模式切回→提示并可应用」「自动模式草稿未改→直接填回」「自动模式草稿已改→保持并等待确认」「失败结果不驻留」「上限 5 条最旧淘汰」「无会话信息时行为不变」。
- [x] 3.3 撤销栈改为 `undoBySession: Map<sessionId, UndoStack>`，写回与 `applyPendingResult()` 都把操作推入来源会话的栈；`canUndo()`/`undo()` 只作用于当前会话。验证：「undo stacks are kept per session」断言 B 会话不能撤销 A 的写入、回到 A 后 `undo()` 返回原草稿；「a late result is parked... (manual)」断言跨会话应用后 `canUndo()` 为 true。

## 4. 文档与校验

- [x] 4.1 `doc/hardcoded-config-audit.md` 升 v1.1.0：「新增的设置项」补上 `logLevel`、`logFullContent`、`resultApplyMode` 三行并说明来源；加 1.1.0 版本历史行。
- [x] 4.2 `doc/configuration.md` 升 1.5.0（设置表新增三行、设置页分组改为五组、新增「调试日志与后台结果」一节含事件表/全量正文日志/后台结果流程、Desktop 调用流程要点改为切换会话不中断）；`doc/installation.md` 升 1.0.10（「配置」常用项补三项、故障排查新增「优化没有读取项目或会话上下文」与「切换会话后找不到优化结果」、`maxChars` 更正为 `contextMaxChars`）；`README.md` 功能列表改为 14 个设置、新增日志与后台续跑两条、测试数 260。各加版本历史行。
- [x] 4.3 2026-12-30 执行：`pnpm run typecheck` 退出 0；`pnpm test` 261 通过 0 失败；`pnpm run build` 退出 0（`gui/init.js` 67.9 kB）；`openspec validate optimizer-reliability-and-debug --strict` → `Change 'optimizer-reliability-and-debug' is valid`；`rg -c "node:fs" gui/init.js` 无匹配（Desktop 沙箱约束仍满足）。
