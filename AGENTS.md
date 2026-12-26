# AGENTS.md — opencode-prompt-optimize 项目指令

**版本：v1.1.0**
**日期：2026-12-25**

---

## 1. 桌面截图规则（强制）

**在截取任何屏幕截图之前，必须先确认前台窗口是预期的目标窗口；确认不了或者前台窗口不是目标窗口，就禁止截图。**

具体做法：

1. 截图前先取一次窗口快照（窗口列表/焦点窗口信息），读出当前前台窗口的标题。
2. 只有当标题确认是目标窗口（例如 OpenCode）时才允许截图；前台是微信、浏览器或其他无关窗口时，一律不截。
3. 如果目标窗口不在前台，先把目标窗口带到前台并再次确认标题，然后才截图；无法确认时放弃截图，改为请用户手动操作或描述界面状态。
4. 违反本规则截到无关窗口（尤其是含私人内容的聊天窗口）属于严重操作失误，必须立即向用户说明并停止后续截图动作。

## 2. 文档与版本管理

- 所有文档带版本号，变更记录写入文档末尾的版本表（版本 | 日期 | 变更）。
- 公开文档放 `doc/`；内部调研与设计记录放 `.notes/`（不发布）。
- 变更走 OpenSpec（`openspec/`），提交使用约定式提交，一个提交对应一个原子功能。

## 3. 开发与验证

- 测试：`pnpm test`；类型检查：`pnpm run typecheck`；打包：`pnpm build`（改 `gui/src/` 后必须重新打包并重启 Desktop）。
- 修改插件选项或上下文收集逻辑时，同步更新 `doc/configuration.md` 与 `doc/installation.md`。
- 禁止在代码或文档中硬编码密钥、密码等凭据。

---

## 4. 发布与包结构约定

- GitHub 仓库：`https://github.com/sterraMind/opencode-prompt-optimize`，默认分支 `main`；npm 包名：`@sterra-mind/opencode-prompt-optimizer`（`opencode-prompt-optimizer` 原名已被占用）。
- 一个包同时提供三端入口：`package.json` 的 `exports["."]` 指向 `gui/index.ts`（服务端 `/optimize` 命令），`exports["./gui-experimental"]` 指向 `./gui/plugin.toml`（Desktop 界面插件）；`files` 发布 `gui` 目录，并用 `gui/.npmignore` 排除 `test/`。
- 界面文案只在 `gui/src/i18n.ts` 修改，改完执行 `node scripts/gen-locales.mjs` 同步 `gui/locales/*.json`；新增文案必须中英文同时补齐，否则 i18n 单元测试失败。
- 发布前依次执行 `pnpm test`、`pnpm run typecheck`、`pnpm build`、`openspec validate --strict`；Git 标签格式为 `v<版本号>`，npm 发布用 `npm publish --access public`（`publishConfig.access` 已设为 public）。

## 5. 版本记录

| 版本 | 日期 | 变更 |
|------|------|------|
| 1.0.0 | 2026-12-25 | 首版：建立截图前台窗口确认规则、文档版本与约定式提交约束、开发验证约束 |
| 1.1.0 | 2026-12-25 | 新增第 4 节发布与包结构约定（GitHub 仓库、npm 作用域包名、三端 exports、i18n 文案生成流程与发布前检查命令） |