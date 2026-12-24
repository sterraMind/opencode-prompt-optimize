# 配置文档

**版本**: 1.0.0  
**最后更新**: 2026-12-24

## 概述

OpenCode Prompt Optimizer 插件通过 OpenCode Desktop 的 GUI 插件契约运行，无需额外配置文件。所有配置通过插件清单（`plugin.toml`）和运行时能力声明管理。

## 插件清单

插件清单位于 `gui/plugin.toml`，声明插件元数据和能力需求：

```toml
[id]
name = "opencode-prompt-optimizer"
version = "1.0.0"
contract = "1.22"

[entry]
file = "init.ts"

[capabilities]
composer-read = true      # 读取输入框文本
composer-write = true     # 写入优化结果
models-read = true        # 读取可用模型列表
network = false           # 不使用外部网络（复用宿主连接）
server-write = false      # 不写入文件系统
```

### 能力说明

| 能力 | 说明 | 必需 |
|------|------|------|
| `composer-read` | 读取输入框当前文本和会话目录 | 是 |
| `composer-write` | 将优化结果写回输入框 | 是 |
| `models-read` | 列出可用模型供用户选择 | 是 |
| `network` | 外部网络访问 | 否（复用宿主） |
| `server-write` | 文件系统写入 | 否 |

## 上下文收集配置

插件默认启用最小化上下文收集，可通过 `ContextConfig` 调整：

```typescript
interface ContextConfig {
  enabled: boolean;        // 是否启用上下文收集（默认：true）
  maxChars: number;        // 最大字符数（默认：8000）
  includeMentions: boolean; // 是否包含 @ 提及的文件（默认：true）
}
```

### 默认行为

- 读取 `AGENTS.md`（如存在）
- 读取所有 `README*` 文件
- 列出顶层目录结构
- 读取草稿中 `@` 提及的文件

### 排除规则

以下文件类型自动排除：

- `.env*`（环境变量文件）
- `.git/`（版本控制目录）
- 包含 `key`、`secret`、`credential`、`password`、`token`、`auth` 的文件名

## 模型选择

插件使用 OpenCode Desktop 已配置的模型，通过宿主模型服务发起请求：

1. **模型列表**: 从 `Models.List()` 获取可用模型
2. **用户选择**: 用户在插件 UI 中选择模型
3. **调用执行**: 通过 `ModelAdapter.Complete()` 调用宿主服务

插件不存储或管理 API 密钥，所有模型调用复用宿主的连接配置。

## 安装与试运行

### 临时试运行

```bash
opencode-desktop --plugin-dir <项目路径>/gui
```

此命令启动 Desktop 并加载插件，用于开发和测试。

### 正式登记

在 `~/.config/opencode/opencode.json` 中注册插件：

```json
{
  "plugins": {
    "prompt-optimizer": {
      "path": "/absolute/path/to/gui"
    }
  }
}
```

重启 Desktop 后生效。

### 回滚

1. 在 Settings → Extensions → Plugins 中关闭插件
2. 或从配置文件中移除插件登记
3. 重启 Desktop

## 权限清单

插件在首次加载时会请求以下权限，用户需确认：

1. **读取输入框文本**: 用于获取待优化的草稿
2. **写入输入框**: 用于将优化结果写回
3. **读取模型列表**: 用于显示可用模型供选择

插件不会请求文件写入、网络访问或密钥管理权限。

## 故障排查

### 插件未加载

- 检查 `plugin.toml` 语法是否正确
- 验证 `init.ts` 导出 `init` 函数
- 查看 Desktop 日志（Help → Toggle Developer Tools → Console）

### 模型不可用

- 确认 Desktop 已配置模型（Settings → Models）
- 检查模型是否在 `Models.List()` 返回中
- 验证用户已选择模型

### 上下文收集失败

- 检查项目目录是否可读
- 验证文件未被排除规则过滤
- 查看 Console 日志中的错误信息

## 版本历史

| 版本 | 日期 | 变更 |
|------|------|------|
| 1.0.0 | 2026-12-24 | 初始版本，支持基础优化功能 |