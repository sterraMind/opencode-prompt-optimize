# OpenCode Prompt Optimizer

OpenCode 输入框提示词优化插件。Desktop 端通过 GUI 插件契约（`AddComposerPill` + `AddCommand`）在输入框上方提供优化按钮；Web 端与 TUI 端通过服务端插件注册的 `/optimize` 命令调用。两者共用同一套提示词组装、上下文收集与模型配置逻辑，把用户草稿改写为包含目标、约束、交付内容、验收标准的结构化提示词。

## 版本

当前版本：**1.1.0**（语义化版本，遵循 MAJOR.MINOR.PATCH）

## 功能

- Desktop：输入框上方优化按钮，一键触发提示词改写
- Web / TUI：`/optimize <草稿>` 命令，结果写回当前会话且不自动启动 Agent
- 结构化输出：目标、约束、交付内容、验收标准、待确认项
- 原草稿逐字保留，一次撤销可精确恢复
- 项目上下文最小化收集（`AGENTS.md`、`README*`、顶层目录、`doc/`、`docs/`、已授权 `@` 提及文件）
- 复用 OpenCode 宿主已配置模型，不读取或保存密钥；支持自定义优化模型
- 界面中英文双语（跟随 Desktop 界面语言，`gui/locales/en.json` 与 `gui/locales/zh.json`）

## 使用

```bash
# Desktop：点击输入框上方的 Optimize Prompt（优化提示词）按钮

# Web / TUI：在输入框输入
/optimize 请制作一只鹈鹕骑自行车的 SVG 动画
```

## 目录结构

```
gui/          插件源码（plugin.toml、init.ts、index.ts、src/、locales/、icons/、test/）
scripts/      安装脚本与 locales 生成脚本
doc/          公开文档（安装、配置、竞品分析）
openspec/     OpenSpec 变更管理与规格
.notes/       内部调研、设计决策、测试报告（不发布）
```

## 开发

```bash
pnpm test               # 运行单元测试（node --test，144 个用例）
pnpm run typecheck      # TypeScript 类型检查
pnpm run build          # 用 esbuild 打包 gui/init.ts 生成 gui/init.js
node scripts/gen-locales.mjs   # 由 gui/src/i18n.ts 重新生成 gui/locales/*.json
```

## 安装

```bash
pnpm build
node scripts/install-plugin.mjs   # 安装到 Desktop 数据目录的 plugins/<id>/
```

Web 与 TUI 端需要把插件目录登记到 `opencode.json` 的 `plugins` 数组。完整步骤、手动安装位置与故障排查见 [doc/installation.md](doc/installation.md)。

## 许可

MIT
