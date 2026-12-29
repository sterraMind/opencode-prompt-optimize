# Tasks

## 1. 日志基础设施

- [ ] 1.1 新建 `gui/src/debug-log.ts`：导出 `createLogger({ level, fullContent, mask })`，提供 `error/warn/info/debug` 方法、统一前缀 `[prompt-optimizer]`、级别过滤、正文掩码（复用 `settings-schema.ts` 的排除关键字）和有界环形缓冲（约 200 条）。验证：`gui/test/debug-log.test.ts` 覆盖级别过滤、默认不含正文、`logFullContent` 开启后含正文、掩码生效、环形缓冲上限。
- [ ] 1.2 在 `gui/src/settings-schema.ts` 增加 `logLevel`（`off|error|warn|info|debug`，默认 `warn`）、`logFullContent`（布尔，默认 `false`）与 `resultApplyMode`（`manual|auto`，默认 `manual`）三个设置，归入新分组或 `request` 组；`resolveSettings` 对旧存储缺字段按默认补齐。验证：`gui/test/settings-schema.test.ts` 断言默认值、旧存储无字段时回落默认、`logLevel` 与 `resultApplyMode` 非法值被纠正。
- [ ] 1.3 在 Desktop 设置页渲染这三个设置（`logLevel` 用下拉、`logFullContent` 用开关、`resultApplyMode` 用下拉：手动确认／自动填回），开启 `logFullContent` 时触发一次警告 toast；`gui/src/i18n.ts` 与 `gui/locales/*.json` 补齐中英键并跑 `node scripts/gen-locales.mjs`。验证：`gui/test/init-wiring.test.ts` 断言构建产物创建这三个控件，`gui/test/i18n.test.ts` 通过。

## 2. 失败可见化

- [ ] 2.1 `gui/src/context-collector.ts`：单文件超限、目录不存在、读取异常时记 `debug`/`warn`（路径＋原因），仍跳过并继续。验证：`gui/test/context-collector.test.ts` 注入读取失败，断言日志出现且其余文件继续收集。
- [ ] 2.2 `gui/src/session-context.ts`：`collectSessionContext` 的 `Server.RequestAsync` 非 2xx 或抛异常时记 `warn`（状态码/错误），仍返回空串。验证：`gui/test/session-context.test.ts` 注入失败响应，断言日志记录且返回空串。
- [ ] 2.3 `gui/src/model-adapter.ts` 与 `gui/src/host-completion.ts`：请求失败/超时记 `error`，保留现有错误返回路径。验证：`gui/test/model-adapter.test.ts` 断言失败被记录且 `optimize` 返回错误对象。

## 3. 切会话后台续跑

- [ ] 3.1 `gui/src/gui-controller.ts`：触发优化时记录 `originSessionId`/`originDirectory`/原草稿/撤销快照；`onSessionChanged` 不再中止进行中的请求。验证：`gui/test/gui-controller.test.ts` 断言切会话后请求未被 abort。
- [ ] 3.2 结果返回时按当前路由会话决定是否写回：同会话写回，异会话存入待取结果表（上限约 5，LRU 淘汰）；切回原会话且有结果时按 `resultApplyMode` 处理——`manual` 提示并提供应用动作，`auto` 且草稿未改动时直接填回、草稿被改动时转为确认。验证：测试覆盖"切走→完成→不写新会话""手动模式切回→提示应用""自动模式草稿未改→直接填回""草稿改动→需确认"。
- [ ] 3.3 撤销快照按发起会话保存，应用后撤销恢复原草稿。验证：测试断言跨会话应用后撤销恢复到原草稿。

## 4. 文档与校验

- [ ] 4.1 更新 `doc/hardcoded-config-audit.md` 到 v2：记录系统提示词/节名/解析正则仍为内部约定，"文档目录文件类型"列为后续小项；加版本历史行。
- [ ] 4.2 更新 `doc/configuration.md`（新增 `logLevel`、`logFullContent`、`resultApplyMode`）、`doc/installation.md` 与 `README.md`；各加版本历史行。
- [ ] 4.3 执行 `pnpm run typecheck`、`pnpm test`、`pnpm run build` 和 `openspec validate optimizer-reliability-and-debug --strict`；验证：四条命令退出码均为 0。