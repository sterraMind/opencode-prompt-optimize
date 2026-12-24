# OpenCode Prompt Optimizer

OpenCode Desktop 输入框提示词优化插件，通过 GUI 插件契约（`AddComposerPill` + `AddCommand`）在输入框上方提供优化按钮，将用户草稿改写为包含目标、约束、交付内容、验收标准的结构化提示词。

## 版本

当前版本：**1.0.0**（语义化版本，遵循 MAJOR.MINOR.PATCH）

## 功能

- 输入框上方优化按钮，一键触发提示词改写
- 结构化输出：目标、约束、交付内容、验收标准、待确认项
- 原草稿逐字保留，一次撤销可精确恢复
- 项目上下文最小化收集（`AGENTS.md`、`README*`、顶层目录、已授权 `@` 提及文件）
- 复用 OpenCode 宿主已配置模型，不读取或保存密钥

## 目录结构

```
gui/          GUI 插件源码（plugin.toml、init.ts、src/、test/）
doc/          公开文档（安装、配置、竞品分析）
openspec/     OpenSpec 变更管理与规格
.notes/       内部调研、设计决策、测试报告（不发布）
```

## 开发

```bash
cd gui
npm test          # 运行单元测试（node --test）
npm run typecheck # TypeScript 类型检查
```

## 安装

见 [doc/installation.md](doc/installation.md)。

## 许可

MIT