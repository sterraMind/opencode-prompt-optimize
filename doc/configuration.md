# 配置文档

**版本**: 1.5.2  
**最后更新**: 2027-01-02

## 概述

OpenCode Prompt Optimizer 插件通过 OpenCode Desktop 的 GUI 插件契约（1.22）运行，不需要额外的配置文件。全部用户设置集中在一份定义里（`gui/src/settings-schema.ts`）：Desktop 设置页按它逐行渲染，服务端插件按它的选项名从 `opencode.json` 的插件选项读取，本文档的表格与它一致。插件清单（`gui/plugin.toml`）只声明入口、能力与存储位置。

## 设置项

下表是全部设置。每一行都对应 `SETTINGS_SCHEMA` 里的一项：Desktop 端保存在宿主 Store 的 `modelConfig` 里，Web 与 TUI 端写在 `opencode.json` 的插件选项里。默认值与 1.1.0 版写死在代码里的数值相同，不配置任何一项时行为与升级前一致。

| 设置项 | 类型 | 默认值 | 范围 | 说明 |
|--------|------|--------|------|------|
| `modelMode` | 开关 | `composer` | — | 关闭时使用输入框选中的模型，打开时使用下面指定的模型 |
| `model` | 模型下拉 | 空 | — | 优化使用的模型，格式为 `providerId/modelId`；只在 `modelMode` 打开时使用 |
| `contextEnabled` | 开关 | 开启 | — | 是否读取项目文件作为优化上下文 |
| `contextMaxChars` | 数字 | 8000 | 1000–50000 | 项目上下文的总字符上限 |
| `contextMaxFileKb` | 数字 | 32 | 4–1024 | 单个文件的读取上限，超过就整个跳过 |
| `contextIncludeMentions` | 开关 | 开启 | — | 是否读取草稿里 `@` 提及的文件 |
| `contextDocDirectories` | 文本 | `doc, docs` | — | 从中读取 `.md` 文件的目录名，用逗号分隔 |
| `contextExcludedKeywords` | 文本 | `.env, .git/, key, secret, credential, password, token, auth` | — | 文件名包含其中任何一个词就不读取 |
| `sessionContextMessages` | 数字 | 6 | 0–40 | 优化请求携带当前会话最近几条消息，0 表示关闭 |
| `sessionContextMaxChars` | 数字 | 6000 | 500–50000 | 这些消息的总字符上限 |
| `requestTimeoutSeconds` | 数字 | 120 | 5–300 | 一次优化请求的超时时间 |
| `logLevel` | 下拉 | `warn` | `off` / `error` / `warn` / `info` / `debug` | 诊断日志记录到哪一级；只影响 Desktop 开发者工具里的控制台输出与内存中的最近事件，不写磁盘 |
| `logFullContent` | 开关 | 关闭 | — | 打开且 `logLevel` 为 `debug` 时，日志附带草稿、收集到的上下文与模型输出正文；密钥样式的内容会被替换为 `***`。打开时会弹出一次提醒 |
| `resultApplyMode` | 下拉 | `manual` | `manual` / `auto` | 切回发起优化的会话时如何应用后台完成的结果：`manual` 先提示、点「应用」才写入；`auto` 在草稿没被改动时直接写入（仍可撤销），改过则转为提示 |

设置页按五组显示：模型、项目上下文、会话上下文、请求、高级。数字项用滑块调整，松开时才保存；文本项按逗号分隔解析，空项会被去掉。

`opencode.json` 里的写法：

```json
{
  "plugins": [
    {
      "package": "@sterra-mind/opencode-prompt-optimizer",
      "options": {
        "contextMaxChars": 20000,
        "sessionContextMessages": 10
      }
    }
  ]
}
```

选项名与设置项名字相同。1.1.0 及更早版本的 `model` 与 `modelMode` 选项仍然有效；Desktop 存储里旧的 `mode` 字段读取时会按 `modelMode` 处理。

### 上下文收集规则

开启 `contextEnabled` 后，插件读取以下内容，共用 `contextMaxChars` 这一份上限：

- `AGENTS.md`（存在时）
- 所有 `README*` 文件
- 顶层目录与文件的名称列表
- `contextDocDirectories` 里每个目录下的 `.md` 文件（按名称排序）
- 草稿中 `@` 提及的文件（`contextIncludeMentions` 打开时）

文件名命中 `contextExcludedKeywords` 中任何一词的文件都不读取。默认关键字覆盖环境变量文件、版本控制目录与常见的密钥文件，因此 `.env`、`credentials.json`、`auth.json` 这类文件不会进入请求。

### 会话上下文

优化请求里会带一段 `## Recent Conversation`，内容是当前会话最近 `sessionContextMessages` 条用户与助手消息中的文字，超过 `sessionContextMaxChars` 时从最早的一条开始截断。工具调用、文件附件等非文字部分不会出现，其他角色的消息也会被跳过。

这一节让「把上面的测试也补上」这类接着上文写的草稿保留指代对象：优化模型能看到被引用的内容，改写出来的提示词会写出具体对象，而不是留下「上面」两个字。Desktop 端优先读取宿主 `Timeline` 服务的 `Turns()` 会话摘要（契约 1.15 起可用，不需要请求服务器）；Timeline 为空或读取失败时，回退到 `GET /api/session/{id}/message`（GET 请求不需要能力声明）。Web 与 TUI 端通过插件接口 `ctx.session.context` 读取；任何一边读取失败都不影响优化继续，只是没有这一节。

## 插件清单

插件清单位于 `gui/plugin.toml`，契约为扁平键值格式（不是 `[id]` / `[entry]` / `[capabilities]` 表）：

```toml
id = "opencode-prompt-optimizer"
name = "OpenCode Prompt Optimizer"
version = "1.2.2"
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

为什么只声明 `server-write`：优化请求经宿主 Server 服务以 POST 发往本地 OpenCode 服务器的无状态生成接口 `/api/experimental/generate/text`，这一步自契约 1.20 起需要 `server-write`；读取模型列表（`Models.List()`）、读取输入框文本（`Composer.Text()`）、读取当前会话消息（`GET /api/session/{id}/message`）都不需要能力声明。插件不声明 `network`、`secrets`、`workspace-write`，契约 1.22 中也不存在 `composer-read`、`composer-write`、`models-read` 这些能力值。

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

## 模型选择与调用

插件不自带模型、不读取凭据，所有模型调用都复用宿主已配置的连接。

### 两种模型选择模式

`modelMode` 设置（`gui/src/settings-schema.ts`）决定用哪个模型：

| 模式 | 使用的模型 | 说明 |
|------|-----------|------|
| `composer`（默认） | 输入框当前选中的模型（`Composer.Model()`） | 不需要额外配置，切换输入框模型即切换优化模型 |
| `custom` | 设置页 `model` 选择的模型 | 与输入框模型解耦；未选择或模型不在目录中时报错，**不会**回退到输入框模型 |

设置入口在 Desktop 的 Settings → **Prompt Optimizer** 页面（由 `ctx.AddSettingsPage` 注册，id 为 `opencode-prompt-optimizer`）。页面按 `SETTINGS_SCHEMA` 的五组渲染：模型（开关 + 模型下拉）、项目上下文、会话上下文、请求、高级（日志级别下拉、正文日志开关、后台结果应用方式下拉）。模型下拉的选项来自 `Models.List()`，显示为 `模型名 (providerId)`。

配置写入宿主 Store 服务的 `modelConfig`（`plugin.toml` 中的 `[[stores]]` 声明），因此跨窗口同步、重启后保留；其他窗口修改配置时，本窗口通过 `StoreValue.Changed` 信号自动重新应用。

## 调用流程

Desktop 界面（`gui/init.js`）与 Web / TUI（`gui/index.ts` 服务端插件）使用同一套纯逻辑模块，但调用通道不同。

### Desktop 界面（GUI 插件）

1. **模型目录**：`Models.List()`；列表为空时报错 "No models available. Configure models in OpenCode settings."
2. **模型解析**：`modelMode` 关闭时取 `Composer.Model()`，未选模型报 "No model selected. Please choose a model first."；打开时取设置里的 `model`，未设置报 "Custom model is enabled, but no valid custom model is selected."
3. **可用性校验**：解析出的模型必须在 `Models.List()` 中，否则报 "Model ... is no longer available."（输入框模型）或 "Custom model ... is not available."（设置里的模型）
4. **调用执行**：`Server.RequestAsync` 向本地服务器发一个无状态请求 `POST /api/experimental/generate/text`，请求体带 `{ model: { providerID, modelID }, messages: [...] }` 与 `timeout`（秒，取 `requestTimeoutSeconds`）。插件不创建会话，也不写会话历史
5. **上下文拼装**：按 `## User Draft` → `## Recent Conversation` → `## Project Context` 的顺序拼进提示词，会话上下文优先来自宿主 `Timeline` 服务的 `Turns()`（为空或失败时来自 `GET /api/session/{id}/message`）

要点：

- 优化请求是一次独立的无状态生成，插件**从不**向用户当前活跃的会话发送消息
- 插件不读取、不存储任何 API 密钥或凭据；默认不把草稿写入日志，只有 `logFullContent` 打开且 `logLevel` 为 `debug` 时才记录正文，并且先做掩码
- 超时后报 "Model call timed out"，与"模型不可用""无可用模型""已取消"是不同的错误消息；超时时长由 `requestTimeoutSeconds` 决定
- 切换会话时进行中的优化**继续在后台运行**，结果绑定在发起它的会话上；用户切回该会话时按 `resultApplyMode` 应用，撤销记录按会话分别保存。在别的会话里提交消息不会取消后台的那次优化，只有显式点「取消」才会中断

### Web 与 TUI（服务端插件）

`gui/index.ts` 是服务端入口，OpenCode 服务器加载后通过 `ctx.command.transform` 注册 `/optimize` 命令，Web 页面与 TUI 都能看到并调用：

```bash
/optimize 请制作一只鹈鹕骑自行车的 SVG 动画
```

- 服务端插件用 `ctx.experimental.generate.text` 做无状态生成，不创建会话、不写会话历史；`modelMode` 与 `model` 两个选项可指定优化模型，未指定时使用服务器默认模型
- 结果通过 `ctx.session.prompt({ resume: false })` 写回当前会话的收件箱，**不会**自动启动 Agent；用户确认后再手动发送
- 服务端入口读取项目上下文（`AGENTS.md`、`README*`、顶层目录、`contextDocDirectories` 里的目录与 @ 提及文件），并用 `ctx.session.context` 取最近对话，与 Desktop 端共用同一套设置

## 界面语言

界面文案由 `gui/src/i18n.ts` 统一管理，内置英文（`en`）与简体中文（`zh`）两套消息，覆盖输入框按钮、菜单、三个命令、设置页与全部错误提示。语言来源与切换行为：

- 宿主的 `I18n` 服务按当前界面语言读取插件目录下的 `locales/<语言>.json`，找不到对应语言时回退到 `locales/en.json`；宿主没有 `I18n` 服务（旧版本）或查不到某个键时，插件用 `gui/src/i18n.ts` 内置的英文文案兜底，界面不会显示原始消息键
- 监听 `I18n.Changed` 信号，切换语言时先撤销（Withdraw）已注册的按钮、命令与设置页，再用新语言重新注册，不需要重启 Desktop
- 错误提示按错误类型映射到翻译键（`errorMessageKey`），带参数的消息用 `{{name}}` 占位符插值；没有对应翻译键的错误回退为英文原文

新增或修改文案时只改 `gui/src/i18n.ts`，然后执行 `node scripts/gen-locales.mjs` 重新生成两份 json；单元测试 `gui/test/i18n.test.ts` 会检查两种语言的键集合一致。

## 调试日志与后台结果

### 日志分级

Desktop 端有一套按级别过滤的诊断日志（`gui/src/debug-log.ts`），输出前缀为 `[prompt-optimizer]`，在 菜单栏「查看 → 切换开发人员工具」（英文 View → Toggle Developer Tools）打开的 Console 里查看。级别沿用 syslog 的五级：`off`、`error`、`warn`、`info`、`debug`，配置到某一级就记录该级及更严重的全部事件。默认 `warn`，所以生产环境下只看到异常，不刷屏。

日志只记录事件名和元数据，例如：

| 事件名 | 级别 | 何时记录 | 元数据 |
|--------|------|----------|--------|
| `context.noWorkspace` | warn | 拿不到宿主 Workspace 服务，项目上下文整段为空 | `projectDir` |
| `context.listDirFailed` | warn | 列顶层目录失败 | `projectDir`、`error` |
| `context.fileSkipped` | debug | 文件不存在、超过 `contextMaxFileKb` 或读出来是空的 | `path`、`reason`（`missing` / `tooLarge` / `empty`） |
| `context.readFileFailed` | warn | 单个文件读取抛错 | `path`、`error` |
| `session.noServer` | debug | 拿不到 Server 服务，会话上下文为空 | `hasSessionId` |
| `session.collectedFromTimeline` | debug | `Timeline.Turns()` 返回了最近对话，直接采用，不请求服务器 | `sessionId`、`turns`、`used` |
| `session.timelineEmpty` | debug | Timeline 返回空列表，回退到服务器接口读取 | `sessionId` |
| `session.timelineFailed` | warn | Timeline 读取抛错，回退到服务器接口读取 | `sessionId`、`error` |
| `session.messagesFailed` | warn | `GET /api/session/{id}/message` 返回非 2xx 或抛错 | `sessionId`、`status`、`ok`、`error` |
| `session.collected` | debug | 会话上下文收集完成 | `sessionId`、`messages`、`used` |
| `model.requestFailed` | error | 模型调用失败、超时或被取消 | `code`、`error`、`timeout` |

排查「优化没有读取上下文」时，把 `logLevel` 临时调到 `debug`，看 `context.*` 与 `session.*` 事件就能定位是哪一步返回了空。日志不写磁盘；内存里只保留最近 200 条事件，供后续「查看优化过程」功能读取。

### 全量正文日志

`logFullContent` 打开且 `logLevel` 为 `debug` 时，`optimization.started`、`prompt.assembled` 等事件会附带草稿、拼装后的提示词与模型输出正文。写入前会经过掩码：`token: xxx`、`password=xxx` 这类键值对的值替换为 `***`，`Bearer xxx` 替换为 `Bearer ***`，任何包含 `contextExcludedKeywords` 里关键词的词替换为 `***`。打开这个开关时界面会弹一次提醒，排查完请关掉。

### 切换会话后的后台结果

优化在请求期间切换会话不再中断：

1. 请求继续跑，结果绑定在发起它的会话 id 上（每个操作各记自己的来源会话，在别的会话里再发起一次也不会改动前一次的归属）
2. 结果到达时用户在别的会话 → 结果放进内存里的待取表（按会话 id 存放，最多 5 条，超出按最久未用淘汰），不碰当前输入框
3. 切回发起会话时按 `resultApplyMode` 处理：`manual` 提示「结果已就绪」，输入框上方按钮菜单里出现「应用」一项；`auto` 在当前草稿与发起时的草稿完全一致时直接写入并保留撤销记录，不一致时转为 `manual` 的提示方式
4. 请求还没结束就切回发起会话，按钮恢复显示「正在优化」，可以点「取消」
5. 撤销记录按会话分别保存，切到别的会话后「撤销」只作用于当前会话收到的结果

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
- 查看 Desktop 日志（菜单栏「查看 → 切换开发人员工具」（英文 View → Toggle Developer Tools）打开的 Console）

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
| 1.4.0 | 2026-12-28 | 新增「设置项」一节，11 个设置集中在 `gui/src/settings-schema.ts`，Desktop 设置页与 `opencode.json` 插件选项共用；新增「会话上下文」说明（`sessionContextMessages`、`sessionContextMaxChars`）；修正 Desktop 调用流程为无状态的 `/api/experimental/generate/text`，超时时长改为可配置 |
| 1.5.0 | 2026-12-30 | 新增 `logLevel`、`logFullContent`、`resultApplyMode` 三个设置（设置页「高级」分组）；新增「调试日志与后台结果」一节（五级日志、事件表、全量正文日志与掩码规则、切换会话后后台结果的归属与应用方式）；Desktop 调用流程要点改为切换会话不中断、日志默认不含正文 |
| 1.5.1 | 2026-12-31 | 修正 Desktop 开发者工具菜单路径说明 |
| 1.5.2 | 2027-01-02 | 插件清单示例的 `version` 更正为 1.2.2；「会话上下文」「调用流程」与调试日志事件表补充 Desktop 端优先读取 `Timeline.Turns`、为空或失败时回退服务器接口的说明 |
| 1.5.1 | 2026-12-31 | 修正查看 Desktop 日志的菜单路径：开发人员工具在菜单栏「查看」下（英文 View → Toggle Developer Tools），不在「帮助」下 |