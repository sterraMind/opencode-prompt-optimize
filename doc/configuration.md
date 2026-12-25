# 配置文档

**版本**: 1.3.0  
**最后更新**: 2026-12-25

## 概述

OpenCode Prompt Optimizer 插件通过 OpenCode Desktop 的 GUI 插件契约（1.22）运行，无需额外配置文件。所有配置通过插件清单（`gui/plugin.toml`，扁平 TOML 键值）和代码内的 `ContextConfig` 管理。

## 插件清单

插件清单位于 `gui/plugin.toml`，契约为扁平键值格式（不是 `[id]` / `[entry]` / `[capabilities]` 表）：

```toml
id = "opencode-prompt-optimizer"
name = "OpenCode Prompt Optimizer"
version = "1.0.0"
contract = "1.22"
entry = "init.js"
description = "Optimize the composer draft into a structured prompt"
capabilities = ["server-write"]

# 插件配置存放位置（Store 服务），用于保存模型选择
[[stores]]
name = "modelConfig"
```

`capabilities` 是字符串数组。契约 1.22 的合法取值包括：`process`、`network`、`workspace-write`、`terminal`、`server-write`、`servers`、`secrets`、`embeds`、`windows`、`microphone`、`clipboard-read`、`power`、`server-rpc`、`shaders`。

### 能力说明

| 能力 | 说明 | 本插件 |
|------|------|--------|
| `server-write` | 允许通过 `Server.RequestAsync` 发起非 GET/HEAD 请求（POST） | 是 |
| 其余全部能力 | 外部网络、密钥、文件系统写入、终端等 | 否 |

为什么只声明 `server-write`：优化请求经宿主 Server 服务以 POST 发往本地 OpenCode 服务器——创建隔离会话 `POST /api/session`、发送提示词 `POST /api/session/{id}/prompt`，这两步自契约 1.20 起需要 `server-write`；读取模型列表（`Models.List()`）、读取输入框文本（`Composer.Text()`）和轮询消息（GET）都不需要能力声明。插件不声明 `network`、`secrets`、`workspace-write`，契约 1.22 中也不存在 `composer-read`、`composer-write`、`models-read` 这些能力值。

### 入口文件

`entry = "init.js"`。`gui/init.js` 由 `pnpm build`（esbuild）从 `gui/init.ts` 打包生成，是 CommonJS 文件，只 `require("@opencode/plugin")` 与 `require("@opencode/ui")`，不包含 `node:fs` 等 Node 内置模块——Desktop 插件沙箱不提供这些模块。入口默认导出 `plugin.defineWindow(...)`：

```ts
import plugin from "@opencode/plugin";

export default plugin.defineWindow((ctx) => {
  // ctx.AddComposerPill / ctx.AddCommand / ctx.AddSettingsPage / ctx.GetService(...)
});
```

`plugin.toml` 同目录下还有 `locales/en.json` 与 `locales/zh.json`（由 `node scripts/gen-locales.mjs` 从 `gui/src/i18n.ts` 生成，打包时一并打进 `init.js`，两份 json 供宿主与后续翻译工具读取）和 `icons/sparkles.svg`（按钮与设置页图标）。

不是导出 `init` 函数，也不存在全局 `__PLUGIN_CONTEXT__` 对象。`@opencode/plugin` 与 `@opencode/ui` 由宿主在运行时提供，本仓库不安装这两个依赖；类型检查用 `gui/src/host-types.d.ts` 中的环境声明（ambient module declaration）满足。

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

插件不自带模型、不读取凭据，所有模型调用都复用宿主已配置的连接。

### 两种模型选择模式

配置结构 `ModelConfig`（`gui/src/model-config.ts`）：

```typescript
interface ModelConfig {
  mode: "composer" | "custom"; // composer 为默认值
  customModel: string;          // "providerId/modelId"，仅 custom 模式使用
}
```

| 模式 | 使用的模型 | 说明 |
|------|-----------|------|
| `composer`（默认） | 输入框当前选中的模型（`Composer.Model()`） | 不需要额外配置，切换输入框模型即切换优化模型 |
| `custom` | 设置页选择的模型 | 与输入框模型解耦；未选择或模型不在目录中时报错，**不会**回退到输入框模型 |

配置入口在 Desktop 的 Settings → **Prompt Optimizer** 页面（由 `ctx.AddSettingsPage` 注册，id 为 `opencode-prompt-optimizer`），包含一个开关「Use a custom model」和一个模型下拉框（选项来自 `Models.List()`，显示为 `模型名 (providerId)`）。

配置写入宿主 Store 服务的 `modelConfig`（`plugin.toml` 中的 `[[stores]]` 声明），因此跨窗口同步、重启后保留；其他窗口修改配置时，本窗口通过 `StoreValue.Changed` 信号自动重新应用。

## 调用流程

Desktop 界面（`gui/init.js`）与 Web / TUI（`gui/index.ts` 服务端插件）使用同一套纯逻辑模块，但调用通道不同。

### Desktop 界面（GUI 插件）

1. **模型目录**：`Models.List()`；列表为空时报错 "No models available. Configure models in OpenCode settings."
2. **模型解析**：`composer` 模式取 `Composer.Model()`，未选模型报 "No model selected. Please choose a model first."；`custom` 模式取 `customModel`，未设置报 "Custom model is enabled, but no valid custom model is selected."
3. **可用性校验**：解析出的模型必须在 `Models.List()` 中，否则报 "Model ... is no longer available."（composer 模式）或 "Custom model ... is not available."（custom 模式）
4. **调用执行**：`Server.RequestAsync` 三步走——创建隔离会话 `POST /api/session`（标题 "Prompt Optimizer"）→ 发送提示词 `POST /api/session/{id}/prompt`（携带 `{ model: { providerID, modelID }, parts: [...] }`，超时 60 秒）→ 轮询 `GET /api/session/{id}/message` 直到出现助手消息文本。

要点：

- 整个过程使用新创建的隔离会话，**从不**向用户当前活跃的会话发送消息
- 插件不读取、不存储任何 API 密钥或凭据，也不把草稿写入日志
- 整体超时 120 秒，超时后报 "Model call timed out"，与"模型不可用""无可用模型""已取消"是不同的错误消息
- 切换会话时进行中的优化会被取消，撤销栈清空，避免上一个会话的结果写回新会话的输入框

### Web 与 TUI（服务端插件）

`gui/index.ts` 是服务端入口，OpenCode 服务器加载后通过 `ctx.command.transform` 注册 `/optimize` 命令，Web 页面与 TUI 都能看到并调用：

```bash
/optimize 请制作一只鹈鹕骑自行车的 SVG 动画
```

- 服务端插件用 `ctx.experimental.generate.text` 做无状态生成，不创建会话、不写会话历史；`ctx.options.model` 或 `modelMode: "custom"` 可指定优化模型，未指定时使用服务器默认模型
- 结果通过 `ctx.session.prompt({ resume: false })` 写回当前会话的收件箱，**不会**自动启动 Agent；用户确认后再手动发送
- 服务端入口读取项目上下文（`AGENTS.md`、`README*`、顶层目录、`doc/`、`docs/` 与 @ 提及文件），排除规则与 Desktop 一致

## 界面语言

界面文案由 `gui/src/i18n.ts` 统一管理，内置英文（`en`）与简体中文（`zh`）两套消息，覆盖输入框按钮、菜单、三个命令、设置页与全部错误提示。语言来源与切换行为：

- 宿主的 `I18n` 服务按当前界面语言读取插件目录下的 `locales/<语言>.json`，找不到对应语言时回退到 `locales/en.json`；宿主没有 `I18n` 服务（旧版本）或查不到某个键时，插件用 `gui/src/i18n.ts` 内置的英文文案兜底，界面不会显示原始消息键
- 监听 `I18n.Changed` 信号，切换语言时先撤销（Withdraw）已注册的按钮、命令与设置页，再用新语言重新注册，不需要重启 Desktop
- 错误提示按错误类型映射到翻译键（`errorMessageKey`），带参数的消息用 `{{name}}` 占位符插值；没有对应翻译键的错误回退为英文原文

新增或修改文案时只改 `gui/src/i18n.ts`，然后执行 `node scripts/gen-locales.mjs` 重新生成两份 json；单元测试 `gui/test/i18n.test.ts` 会检查两种语言的键集合一致。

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

### 正式安装

Desktop 界面插件与服务器插件读取不同的位置，需要分别处理：

- **Desktop 界面插件**：执行 `pnpm build` 后运行 `node scripts/install-plugin.mjs`，把 `plugin.toml`、`init.js`、`locales/`、`icons/` 复制到 Desktop 数据目录的 `plugins/opencode-prompt-optimizer/`（Windows 为 `%APPDATA%\rune-opencode.stable\plugins\`）。首次加载会出现信任确认弹窗。`--plugin-dir` 只对当次启动生效，不是正式安装方式。
- **服务器插件（Web / TUI 的 `/optimize` 命令）**：在 `~/.config/opencode/opencode.json` 的 `plugins` 数组中登记插件目录（字符串数组），然后重启正在提供服务的 OpenCode 服务器进程：

```json
{
  "plugins": [
    "/absolute/path/to/gui"
  ]
}
```

安装位置表与故障排查见 [installation.md](installation.md)。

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
- composer 模式下确认输入框选中的模型仍然有效；custom 模式下确认设置页选择的模型仍然有效
- 提示 "Custom model is enabled, but no valid custom model is selected." 时，到 Settings → Prompt Optimizer 选择模型，或关闭「Use a custom model」开关

### 设置页未出现

- 确认 Desktop 版本支持 `AddSettingsPage`（契约 1.22）
- 在 Desktop 设置界面搜索 "Prompt Optimizer"
- 查看 Console 日志中是否有设置页注册错误

### 上下文收集失败

- 检查项目目录是否可读
- 验证文件未被排除规则过滤
- 查看 Console 日志中的错误信息

## 版本历史

| 版本 | 日期 | 变更 |
|------|------|------|
| 1.0.0 | 2026-12-24 | 首版：扁平清单与 `server-write` 能力、`plugin.defineWindow` 入口、上下文开关、模型选择与隔离会话调用流程、超时与模型选择错误说明 |
| 1.1.0 | 2026-12-25 | 新增模型选择模式（composer / custom）、Settings → Prompt Optimizer 设置页、Store 持久化 `modelConfig`、custom 模型不回退规则与错误文案、入口改为打包后的 `init.js` |
| 1.2.0 | 2026-12-25 | 新增服务端入口 `gui/index.ts`，Web 与 TUI 通过 `/optimize` 命令调用；结果写回当前会话收件箱且不自动启动 Agent；服务端上下文收集包含 `doc/`、`docs/` 与 @ 提及文件 |
| 1.3.0 | 2026-12-25 | 新增「界面语言」一节（中英文双语、语言切换即时重注册、locales 生成流程）；「正式登记」改为「正式安装」，区分 Desktop 界面插件安装脚本与服务器插件登记；入口文件补充 `locales/` 与 `icons/` |