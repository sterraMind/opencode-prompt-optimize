# Design

## Context

`gui/init.ts` 手写了两个设置行，把 `{ mode, customModel }` 存进 Store 值 `modelConfig`。`gui/index.ts`（服务端插件）从插件选项读取 `modelMode` 和 `model`，其余数值全部使用模块常量和 `DEFAULT_CONTEXT_CONFIG`。Desktop 端（`gui/src/context-collector.ts`）和服务端（`gui/index.ts` 的 `collectServerContext`）是两套独立的收集实现，而且已经不一致：服务端读 `doc/` 和 `docs/`，Desktop 端不读。

宿主事实（OpenCode Desktop 2.6.6，插件契约 1.22，已在 `packages/desktop/crates/opencode-plugin-spec/docs/api.md` 核对）：

- `ui.slider({ value, min, max, step, showValue, onChange })` 的事件带 `numberValue` 和 `committed`（1.22 起）。
- `ui.field({ editor, placeholder })` 需要一个由 `ctx.CreateEditor(initial)` 创建的 `Editor`；`Editor` 提供 `Text()`、`SetText()` 和 `Changed: Signal<[string]>`。
- `Sessions.Routed()` 返回当前窗口显示的会话对象（含 `id`）；`Server.RequestAsync("GET", path)` 不需要能力声明；`Server.EncodeUri(text)` 负责路径段的百分号编码。
- 服务端插件 SDK：`ctx.session.context({ sessionID })` 返回 `{ messages: Message[] }`，`Message` 是 AI SDK 的形状（`role`，`content` 为字符串或 `{ type: "text", text }` 数组）；命令的 `execute` 回调收到 `sessionID`。

## Goals / Non-Goals

目标：

- 一份设置定义同时驱动设置页、选项解析和文档里的设置表。
- 每个提取出来的默认值都等于 1.1.0 的数值。
- 会话上下文在 Desktop、Web 和 TUI 上按同样的上限工作。

非目标：

- 不开放系统提示词和输出格式的编辑，它们是插件与解析逻辑之间的约定，由测试固定。
- 排除关键字用逗号分隔的单行输入框即可，不做多行编辑器。

## Decisions

1. **设置定义是唯一的数据来源。** `SETTINGS_SCHEMA: SettingDefinition[]` 的每一项包含 `key`、`group`、`label`（`boolean | number | string-list | model-mode | model`）、`default`、`min`、`max`、`step`、`optionKey`、`titleKey`、`descriptionKey`，以及可选的设置行 `id`。`resolveSettings(options, stored)` 先取默认值，再套插件选项，最后套 Desktop 存储值（存储值优先，与 1.1.0 相同）；数值超出范围时截到边界；兼容旧的选项名 `model`（对应 `customModel`）和旧的存储字段 `mode`（对应 `modelMode`）。
2. **键名与默认值。** `modelMode`（`composer`）、`customModel`（空字符串）、`contextEnabled`（`true`）、`contextMaxChars`（`8000`，范围 1000 到 50000，步长 500）、`contextMaxFileKb`（`32`，范围 4 到 1024，步长 4）、`contextIncludeMentions`（`true`）、`contextDocDirectories`（`["doc", "docs"]`）、`contextExcludedKeywords`（`[".env", ".git/", "key", "secret", "credential", "password", "token", "auth"]`）、`sessionContextMessages`（`6`，范围 0 到 40）、`sessionContextMaxChars`（`6000`，范围 500 到 50000，步长 500）、`requestTimeoutSeconds`（`120`，范围 5 到 300，步长 5）。
3. **用排除关键字替换正则列表。** 判定规则是不区分大小写的子串匹配，这与 1.1.0 的八个正则（`/\.env/i`、`/key/i` 等）的实际效果相同。用户可以增删关键字，默认列表排除的文件与原来一致。
4. **单文件上限按 KiB 保存**，滑块显示 `32` 而不是 `32768`，收集器在读取时乘以 1024。
5. **Store 键仍为 `modelConfig`**，内容改为完整的设置对象。新增 `[[stores]]` 条目要改 `plugin.toml`，会让宿主重新弹出信任确认，沿用现有键可以避免这一点。读取时把 `mode` 归一为 `modelMode`。
6. **会话上下文的数据形状。** `gui/src/session-context.ts` 把两种返回形状统一成 `{ role: "user" | "assistant"; text: string }[]`：服务端 SDK 的 AI SDK 形状，以及 `GET /api/session/{id}/message` 返回的存储消息形状（`info.role`、`parts[].text`）。它只保留最近 `sessionContextMessages` 条，跳过其他角色和非文字的部分，并在 `sessionContextMaxChars` 的上限内按时间先后排好，放在 `## Recent Conversation` 标题下，每条前面标 `[user]` 或 `[assistant]`；上限不够时截断最早的一条。`sessionContextMessages` 为 0 时整节省略。
7. **请求的结构。** `buildOptimizationRequest(draft, contextBlock?, sessionBlock?)` 依次输出系统提示词、`## User Draft`、有内容时的 `## Recent Conversation`、有内容时的 `## Project Context`。系统提示词新增一条规则：用对话内容弄清草稿里的指代，改写结果要能单独读懂。
8. **Desktop 的读取路径。** `collectSessionContext(server, sessionId, settings)` 用 `EncodeUri` 拼出 `/api/session/<id>/message` 并调用 `server.RequestAsync("GET", ...)`；任何失败都返回空字符串，优化不会因为读不到上下文而失败。当前会话 id 来自 `sessions.Routed()?.id`；现有的 `RoutedChanged` 处理已经会在切换会话时取消运行。
9. **服务端的读取路径。** `/optimize` 命令处理器在 try/catch 里调用 `ctx.session.context({ sessionID })`，把 `result.messages` 交给同一个归一函数。
10. **设置页的渲染。** `registerSettingsPage()` 按组（模型、项目上下文、会话上下文、请求）遍历定义，每组一个 `ui.settingsList`，每项一个 `ui.settingsRow`；`boolean` 用 `ui.switch`，`number` 用 `ui.slider`（在 `committed` 时保存），`string-list` 用 `ui.field` 加一个按固定顺序在 setup 阶段创建的 `Editor`（`Changed` 时按逗号拆分），`model-mode` 和 `model` 沿用现有的开关和模型目录下拉。旧的设置行 id `prompt-optimizer.use-custom-model` 和 `prompt-optimizer.custom-model` 通过 `id` 字段保留。

## Risks / Trade-offs

- **默认开启会话上下文会改变从 1.1.0 升级用户的行为**：最近的对话会发给优化模型。Desktop 端默认用输入框里的模型，这个模型本来就接收这些消息；用户也可以把 `sessionContextMessages` 设为 0 关掉。
- **Desktop 端默认开始读取 `doc/` 和 `docs/`**，1.1.0 的 Desktop 版本不读。总上限仍然限制读取量，目录列表也可以清空。
- **关键字匹配比按路径匹配更宽**（`key` 也会匹配到 `keyboard.ts`），这是 1.1.0 原有的行为，刻意保留。
- **滑块在拖动过程中持续触发事件**，每次都写 Store 会产生大量写入；只在 `committed` 时保存，拖动过程中只更新界面上的数值。
- **热重载与编辑器**：setup 里第 n 个创建的编辑器在热重载后对应同一个输入框，所以编辑器必须按固定顺序创建。

## Migration Plan

- 已存储的 `modelConfig` 里如果有 `mode`，读取时按 `modelMode` 处理，下一次保存会写成新形状。
- `opencode.json` 里的插件选项 `modelMode` 和 `model` 继续有效；新选项全部可选，默认值等于 1.1.0 的数值。
- `plugin.toml` 的能力声明和 Store 声明都不变，已安装的插件按常规更新即可拿到新版本。

## Open Questions

- 没有阻塞项。最近 6 条消息和 6000 字符是经验值，两者都是设置项。
