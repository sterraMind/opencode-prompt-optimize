# 配置文档

**版本**: 1.0.0  
**最后更新**: 2026-12-24

## 概述

OpenCode Prompt Optimizer 插件通过 OpenCode Desktop 的 GUI 插件契约（1.22）运行，无需额外配置文件。所有配置通过插件清单（`gui/plugin.toml`，扁平 TOML 键值）和代码内的 `ContextConfig` 管理。

## 插件清单

插件清单位于 `gui/plugin.toml`，契约为扁平键值格式（不是 `[id]` / `[entry]` / `[capabilities]` 表）：

```toml
id = "opencode-prompt-optimizer"
name = "OpenCode Prompt Optimizer"
version = "1.0.0"
contract = "1.22"
entry = "init.ts"
description = "Optimize the composer draft into a structured prompt"
capabilities = ["server-write"]
```

`capabilities` 是字符串数组。契约 1.22 的合法取值包括：`process`、`network`、`workspace-write`、`terminal`、`server-write`、`servers`、`secrets`、`embeds`、`windows`、`microphone`、`clipboard-read`、`power`、`server-rpc`、`shaders`。

### 能力说明

| 能力 | 说明 | 本插件 |
|------|------|--------|
| `server-write` | 允许通过 `Server.RequestAsync` 发起非 GET/HEAD 请求（POST） | 是 |
| 其余全部能力 | 外部网络、密钥、文件系统写入、终端等 | 否 |

为什么只声明 `server-write`：优化请求经宿主 Server 服务以 POST 发往本地 OpenCode 服务器——创建隔离会话 `POST /api/session`、发送提示词 `POST /api/session/{id}/prompt`，这两步自契约 1.20 起需要 `server-write`；读取模型列表（`Models.List()`）、读取输入框文本（`Composer.Text()`）和轮询消息（GET）都不需要能力声明。插件不声明 `network`、`secrets`、`workspace-write`，契约 1.22 中也不存在 `composer-read`、`composer-write`、`models-read` 这些能力值。

### 入口文件

`entry = "init.ts"`。入口文件使用契约 1.22 的注册方式，默认导出 `plugin.defineWindow(...)`：

```ts
import plugin from "@opencode/plugin";

export default plugin.defineWindow((ctx) => {
  // ctx.AddComposerPill / ctx.AddCommand / ctx.GetService(...)
});
```

不是导出 `init` 函数，也不存在全局 `__PLUGIN_CONTEXT__` 对象。`@opencode/plugin` 由宿主在运行时提供，本仓库不安装该依赖；类型检查用 `gui/src/host-types.d.ts` 中的环境声明（ambient module declaration）满足。

## 上下文收集配置

插件默认启用最小化上下文收集，可通过 `ContextConfig` 调整（`gui/src/types.ts`）：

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

## 模型选择与调用

插件使用 OpenCode Desktop 已配置的模型，模型调用全部走宿主的 Server 服务：

1. **模型列表**：从 `Models.List()` 获取可用模型；列表为空时报错 "No models available. Configure models in OpenCode settings."
2. **模型选择**：优先使用输入框当前选中的模型（`Composer.Model()`），其次是显式选择（`setModel()`）；选中的模型不在列表中时报错 "Model ... is no longer available."
3. **调用执行**：`Server.RequestAsync` 三步走——创建隔离会话 `POST /api/session`（标题 "Prompt Optimizer"）→ 发送提示词 `POST /api/session/{id}/prompt`（携带 `{ model: { providerID, modelID }, parts: [...] }`，超时 60 秒）→ 轮询 `GET /api/session/{id}/message` 直到出现助手消息文本。

要点：

- 整个过程使用新创建的隔离会话，**从不**向用户当前活跃的会话发送消息
- 插件不读取、不存储任何 API 密钥或凭据，所有调用复用宿主已配置的模型连接
- 整体超时 120 秒，超时后报 "Model call timed out"，与"模型不可用""无可用模型"是三条不同的错误消息
- 草稿文本不会被写入日志

## 安装与试运行

### 临时试运行

```bash
# 从指定目录加载（绝对路径），每次启动重新加载
opencode-desktop --plugin-dir <项目路径>/gui

# 输出已加载插件索引（Windows 上 GUI 启动时可能不打印到 stdout，以 Settings 界面为准）
opencode-desktop --plugin-index

# 热重载
opencode-desktop --plugin-hot
```

### 正式登记

在 `~/.config/opencode/opencode.json` 中登记插件目录（字符串数组）：

```json
{
  "plugins": [
    "/absolute/path/to/gui"
  ]
}
```

重启 Desktop 后生效。

### 回滚

1. 在 Settings → Extensions → Plugins 中关闭或卸载插件
2. 或从 `opencode.json` 的 `plugins` 数组中移除对应路径
3. 重启 Desktop

## 故障排查

### 插件未加载

- 检查 `plugin.toml` 是否为扁平键值格式、`capabilities` 是否为字符串数组
- 验证 `init.ts` 默认导出 `plugin.defineWindow(...)` 注册（不是 `init` 函数）
- 查看 Desktop 日志（Help → Toggle Developer Tools → Console）

### 模型不可用

- 确认 Desktop 已配置模型（Settings → Models）
- 检查模型是否在 `Models.List()` 返回中
- 确认输入框选中的模型仍然有效；失效时换模型重试

### 上下文收集失败

- 检查项目目录是否可读
- 验证文件未被排除规则过滤
- 查看 Console 日志中的错误信息

## 版本历史

| 版本 | 日期 | 变更 |
|------|------|------|
| 1.0.0 | 2026-12-24 | 初始版本，支持基础优化功能 |
| 1.0.0 | 2026-12-24 | 按插件契约 1.22 修正：扁平清单与 `server-write` 能力、`plugin.defineWindow` 入口、隔离会话调用流程、超时与模型选择错误说明 |