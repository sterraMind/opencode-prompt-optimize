# 安装指南

**版本**: 1.0.12  
**最后更新**: 2027-01-02

## 概述

OpenCode Prompt Optimizer 是 OpenCode Desktop 的 GUI 插件（插件契约 1.22），提供输入框提示词优化功能。插件只在清单中声明一项能力 `server-write`，用于向本地 OpenCode 服务器发送无状态的文本生成请求（`/api/experimental/generate/text`，不创建会话）；不请求外部网络、密钥或文件系统写入权限，也不会读取或存储任何凭据。上下文收集通过宿主的 `Workspace` 服务只读完成，不使用 `node:fs`、`node:path` 等 Node 内置模块。

## 系统要求

- OpenCode 2.6.6 或更高版本（一条 `plugins` 登记同时加载服务端与 Desktop 界面）；Desktop 2.6.5 需用方式 C 的目录安装（插件契约 1.22）
- Node.js 18+（开发测试用）
- TypeScript 5.7+（开发用）

## 构建入口

Desktop 插件运行在受限的 PsychoScript 环境中，入口是 CommonJS 的 `gui/init.js`（`module.exports = plugin.defineWindow(...)`，只 `require("@opencode/plugin")`）。源码位于 `gui/init.ts` 与 `gui/src/`，在项目根目录执行 `pnpm build` 会用 esbuild 打包生成 `gui/init.js`；`gui/plugin.toml` 的 `entry` 指向 `init.js`。修改源码后必须重新执行 `pnpm build` 并重启 Desktop。

## 临时试运行

开发阶段使用命令行参数临时加载插件：

```bash
# 从指定目录加载插件（每次启动重新加载）
opencode-desktop --plugin-dir /absolute/path/to/gui

# 输出当前已加载的插件索引
opencode-desktop --plugin-index

# 启用插件热重载（改动 gui/ 下的文件后自动重新加载）
opencode-desktop --plugin-hot
```

**注意**：
- `--plugin-dir` 使用绝对路径
- Windows 上，通过 GUI 方式启动的 Desktop 进程，`--plugin-index` 的结果可能不会打印到终端 stdout；请改用 Settings → Extensions → Plugins 界面查看插件列表来验证
- 命令行参数适合开发和测试，不适合日常使用

## 正式安装

OpenCode 2.6.6 起，一条 `opencode.json` 的 `plugins` 登记同时覆盖服务端（Web / TUI 的 `/optimize` 命令）和 Desktop 界面插件：服务器加载 `exports["."]`（`gui/index.ts`），并把 `exports["./gui-experimental"]`（`gui/plugin.toml`）通过 `/api/plugin/gui` 提供给客户端，Desktop 从本地后台服务器同步这个目录后加载界面。

### 方式 A：从 npm 安装（推荐）

编辑 `~/.config/opencode/opencode.json`（Windows 为 `%USERPROFILE%\.config\opencode\opencode.json`），把包名加入 `plugins` 数组：

```json
{
  "plugins": ["@sterra-mind/opencode-prompt-optimizer"]
}
```

也可以直接运行 `opencode plugin add @sterra-mind/opencode-prompt-optimizer`。OpenCode 会从 npm 拉取 `@sterra-mind/opencode-prompt-optimizer`（`latest` 标签当前为 1.2.2；预发布版在 `rc` 标签），服务端与 Desktop 界面都由这一条加载，不需要单独的 Desktop 安装步骤，也不需要 `--plugin-dir`。

- 用 `opencode plugin list` 确认显示 `opencode-prompt-optimizer 1.2.2 @sterra-mind/opencode-prompt-optimizer`
- 更新用 `opencode plugin update`；安装预发布版本用 `opencode plugin add @sterra-mind/opencode-prompt-optimizer@rc`；固定版本时写 `"@sterra-mind/opencode-prompt-optimizer@1.2.2"`
- Desktop 第一次加载会弹确认框；在 Settings → Extensions → Plugins 可以看到开关与 Reload 按钮

### 方式 B：本地源码目录（开发用）

在 `plugins` 数组写 `gui/` 目录的绝对路径：

```json
{
  "plugins": ["C:\\path\\to\\opencode-prompt-optimize\\gui"]
}
```

该目录没有 `package.json`，服务端按约定取 `index.ts` 作服务器入口、取 `plugin.toml` 作界面清单，同样一条覆盖两端。修改源码后执行 `pnpm build` 重新生成 `gui/init.js`，再重启 Desktop。

### 方式 C：Desktop 2.6.5 及更早版本的目录安装（旧版兼容）

Desktop 2.6.5 只扫描本地目录，不读取服务器提供的界面清单。旧版本需要把插件复制到 Desktop 数据目录，并在 `opencode.json` 登记该目录供服务器使用：

```bash
pnpm build
node scripts/install-plugin.mjs
```

脚本复制到 `%APPDATA%\rune-opencode.stable\plugins\opencode-prompt-optimizer\`。Desktop 按以下位置扫描目录（目录内必须有 `plugin.toml`）：

| 位置 | 作用 |
|------|------|
| `--plugin-dir <folder>` | 仅本次启动生效 |
| `<data>/plugins/<id>/`（Windows 为 `%APPDATA%\rune-opencode.stable\plugins\<id>`） | 永久安装 |
| `~/.config/opencode/plugins/<id>/` | 永久安装；该目录也会被服务器当作服务器插件扫描 |
| `<config>/plugins-override/<id>/` | 覆盖同名内置插件，首次运行需确认 |

2.6.6 起不需要这一步；同时保留目录副本与 `plugins` 里的包名登记会让同一个插件被加载两次，应二选一。

### 重启 Desktop

改完配置后重启 OpenCode Desktop 以加载界面插件；若 `/optimize` 未出现，重启正在提供服务的 `opencode serve` 进程。

### Web 与 TUI 端

`plugins` 登记生效后，OpenCode 服务器加载 `gui/index.ts` 并注册 `/optimize` 命令，Web 页面与 TUI 输入框都能用：

```bash
/optimize 请制作一只鹈鹕骑自行车的 SVG 动画
```

结果写回当前会话的收件箱，不会自动启动 Agent。需要指定优化模型时，在 `opencode.json` 的插件选项中配置：

```json
{
  "plugins": [
    {
      "package": "@sterra-mind/opencode-prompt-optimizer",
      "options": { "modelMode": "custom", "model": "providerID/modelID" }
    }
  ]
}
```

不配置时使用服务器默认模型。

### 能力声明

插件清单 `gui/plugin.toml` 只声明一项能力：

```toml
capabilities = ["server-write"]
```

原因：优化请求通过 `Server.RequestAsync` 以 POST 方式发给本地 OpenCode 服务器的无状态接口 `/api/experimental/generate/text`——该请求只返回模型生成文本，不创建会话、不写入会话历史。按契约 1.22，非 GET/HEAD 请求需要 `server-write` 能力；读取输入框文本与读取模型列表都不需要能力声明。契约 1.22 没有交互式的逐能力授权弹窗，能力以清单声明为准；插件不声明 `network`、`secrets`、`workspace-write` 等权限。

## 验证安装

### 检查插件列表

打开 Settings → Extensions → Plugins，确认 `opencode-prompt-optimizer` 出现在列表中且处于启用状态。

也可以在终端运行 `opencode-desktop --plugin-index` 查看插件索引，但如前所述，Windows 上 GUI 启动的进程可能不会把结果输出到 stdout，请以 Settings 界面为准。

### 检查功能

1. 在任意会话中，输入框上方出现带星形图标的 "Optimize Prompt"（中文界面为「优化提示词」）按钮
2. 点击按钮弹出菜单，选择 "Optimize" 后，当前草稿被发送到模型优化
3. 优化完成后，输入框内容替换为结构化提示词；菜单中出现 "Undo"，可恢复原始草稿
4. 优化进行中时菜单中有 "Cancel"；也可以直接编辑草稿或提交提示词，插件会检测到输入框变化并丢弃本次优化结果，不会覆盖你的输入
5. 命令面板中还有 "Optimize Prompt"、"Cancel Optimization"、"Undo Optimization" 三个命令（中文界面分别为「优化提示词」「取消优化」「撤销优化」）
6. 界面文案跟随 Desktop 的界面语言：在 Settings → General 切换语言后，按钮、菜单、设置页与错误提示立即切换为中英文对应版本

## 配置

14 个设置集中在 `gui/src/settings-schema.ts`，Desktop 端在 Settings → **Prompt Optimizer** 里调整，Web 与 TUI 端写在 `opencode.json` 的插件选项里，两处的键名相同：

```json
{
  "plugins": [
    {
      "package": "@sterra-mind/opencode-prompt-optimizer",
      "options": {
        "modelMode": "custom",
        "model": "providerID/modelID",
        "contextMaxChars": 20000,
        "sessionContextMessages": 10
      }
    }
  ]
}
```

常用几项：`contextMaxChars`（项目上下文字符上限，默认 8000）、`contextMaxFileKb`（单文件上限，默认 32）、`contextDocDirectories`（读取 `.md` 的目录，默认 `doc, docs`）、`contextExcludedKeywords`（排除关键字）、`sessionContextMessages`（携带最近几条会话消息，默认 6，0 关闭）、`sessionContextMaxChars`（这些消息的字符上限，默认 6000）、`requestTimeoutSeconds`（超时，默认 120）、`logLevel`（Desktop 诊断日志级别，默认 `warn`）、`logFullContent`（日志附带正文，默认关）、`resultApplyMode`（切回会话时后台结果的应用方式，默认 `manual`）。全部设置的默认值、范围与说明见 [configuration.md](configuration.md)。

`logLevel`（诊断日志级别，默认 `warn`）、`logFullContent`（日志附带正文，默认关闭）与 `resultApplyMode`（切回会话时如何应用后台结果，默认 `manual`）只影响 Desktop 界面插件，在设置页「高级」分组里调整；它们同样可以作为 `opencode.json` 插件选项写入，但对 Web / TUI 的 `/optimize` 命令没有作用。

模型选择不需要改代码：在 Desktop 的 Settings → **Prompt Optimizer**（中文为「提示词优化器」）中打开「Use a custom model」（中文为「使用自定义模型」）并选择模型即可；关闭该开关时使用输入框当前选中的模型。配置保存在宿主 Store 的 `modelConfig` 中，重启后保留。

## 回滚

### 方法 1：在 Desktop 中禁用

1. 打开 Settings → Extensions → Plugins
2. 找到 "Prompt Optimizer"
3. 关闭开关（或选择卸载）
4. 重启 Desktop

### 方法 2：从配置中移除

编辑 `~/.config/opencode/opencode.json`，从 `plugins` 数组中删除对应条目（包名或目录路径）：

```json
{
  "plugins": []
}
```

重启 Desktop。

## 故障排查

### 插件未出现

- 确认 Desktop 版本 ≥ 2.6.5
- 确认 `opencode.json` 的 `plugins` 数组里有 `@sterra-mind/opencode-prompt-optimizer`（npm 方式）或指向包含 `plugin.toml` 的 `gui` 目录的绝对路径（源码方式）；运行 `opencode plugin list` 应能看到 `opencode-prompt-optimizer`
- 确认 `plugin.toml` 为扁平键值格式（`id`、`entry`、`capabilities` 等直接作为顶层键，不是 `[id]` 表）
- 确认 `plugin.toml` 的 `entry` 指向 `init.js`，且 `init.js` 是由 `pnpm build` 生成的 CommonJS 文件（仅 `require("@opencode/plugin")`，不含 `require("node:...")`）；Desktop 的沙箱不提供 `node:fs` 等 Node 内置模块
- 确认插件目录总大小低于 16 MiB、文件数低于 512 个、单文件低于 2 MiB；Desktop 的 `read_files_checked` 只跳过点目录、`node_modules` 和 `target`，会把 `node_modules` 等依赖目录一并计入并因超限拒绝加载整份插件，因此 `pnpm` 的依赖目录、`package.json`、`pnpm-lock.yaml` 等开发工具必须放在插件目录之外（本项目的插件目录仅为 `gui/`，开发依赖与测试脚本在项目根目录）
- 查看 Desktop 日志（菜单栏「查看 → 切换开发人员工具」（英文 View → Toggle Developer Tools）打开的 Console）

### 模型不可用

- 确认 Desktop 已配置模型（Settings → Models）。未配置时插件提示 "No models available. Configure models in OpenCode settings."
- 默认使用输入框当前选中的模型；输入框模型被移除时，插件提示 "Model ... is no longer available."，换一个模型后重试
- 在 Settings → Prompt Optimizer 打开「Use a custom model」后，插件只使用所选模型；未选择模型时提示 "Custom model is enabled, but no valid custom model is selected."，模型失效时提示 "Custom model ... is not available."，插件不会自动回退到输入框模型
- 插件不读取也不保存 API 密钥，所有模型调用复用宿主已配置的连接

### 优化超时或失败

- 单次模型请求默认超时 120 秒，超时后提示 "Model call timed out"（中文为「模型调用超时」），可重试
- 检查本地 OpenCode 服务器状态与日志
- 优化结果不理想时，尝试调整 `contextMaxChars` 或换用更强的模型

### 优化没有读取上下文

- 在 Settings → Prompt Optimizer 的「高级」分组里把 `logLevel`（「日志级别」）临时调到 `debug`，打开 菜单栏「查看 → 切换开发人员工具」（英文 View → Toggle Developer Tools）打开的 Console，看前缀为 `[prompt-optimizer]` 的输出
- `context.noWorkspace`（warn）表示拿不到宿主 Workspace 服务，项目上下文整段为空；`context.listDirFailed`（warn）表示列目录被拒绝；`context.fileSkipped`（debug，带 `reason`）表示单个文件被跳过
- `session.messagesFailed`（warn，带 `status`）表示会话消息接口返回非 2xx；`session.collected`（debug）里的 `messages` 为 0 表示会话里还没有可用的对话
- 需要看草稿、拼装后的提示词或模型输出正文时，再打开 `logFullContent`（「记录完整正文」）；密钥样式的内容会替换为 `***`，但打开时仍会弹一次提醒，排查完请关掉

### 切换会话后找不到优化结果

- 优化在请求期间切换会话不会中断，结果记在发起它的会话名下；切回该会话时，输入框上方按钮菜单里有「应用」一项（`resultApplyMode` 为 `manual`），或已自动填入（`auto`，且草稿没被改动）
- 在别的会话里提交消息不会取消后台的那次优化；只有显式点「取消」才会中断
- 内存里最多保留 5 个会话的待取结果，重启 Desktop 后清空

## 卸载

1. 按"回滚"章节移除配置并重启 Desktop
2. 删除插件目录（建议移入回收站而不是直接永久删除）
3. 重启 Desktop

## 版本历史

| 版本 | 日期 | 变更 |
|------|------|------|
| 1.0.0 | 2026-12-24 | 初始版本；按插件契约 1.22 修正：`plugins` 数组登记、`server-write` 单项能力、`--plugin-dir/--plugin-index/--plugin-hot` 说明、`plugin.defineWindow` 入口 |
| 1.0.1 | 2026-12-24 | 补充插件目录 16 MiB / 512 文件 / 2 MiB 单文件上限与依赖外置要求；开发依赖迁至项目根目录 |
| 1.0.2 | 2026-12-24 | 上下文收集改用宿主 Workspace 服务，移除 `node:fs` 与 `node:path` 依赖；入口改为 esbuild 打包的 CommonJS `init.js`，新增 `pnpm build` |
| 1.0.3 | 2026-12-25 | 新增 Settings → Prompt Optimizer 设置页与模型选择模式说明（composer / custom），custom 模型不回退规则与错误文案 |
| 1.0.4 | 2026-12-25 | 新增 Web / TUI 端 `/optimize` 命令说明与插件选项（`modelMode`、`model`）配置方式；结果写回收件箱且不自动启动 Agent |
| 1.0.5 | 2026-12-25 | 明确 Desktop 与服务器两套插件目录：新增 `scripts/install-plugin.mjs` 安装脚本（复制到 `<data>/plugins/<id>/`）、手动安装位置表与首次信任确认说明；更正 Web/TUI 需服务器加载 `index.ts` 与 120 秒超时改为无状态单次请求说明 |
| 1.0.6 | 2026-12-25 | 新增 npm 包 `@sterra-mind/opencode-prompt-optimizer` 安装方式（一次装齐三端）与 `./gui-experimental` 导出说明 |
| 1.0.7 | 2026-12-27 | 安装方式按 2.6.7 行为重写：npm 包名登记为推荐方式（服务端与 Desktop 界面同一条生效），源码目录为开发方式，`scripts/install-plugin.mjs` 改为 Desktop 2.6.5 旧版兼容 |
| 1.0.8 | 2026-12-28 | 「配置」一节改为指向 `gui/src/settings-schema.ts` 的 11 个设置与 `opencode.json` 插件选项示例，不再要求编辑 `DEFAULT_CONTEXT_CONFIG` |
| 1.0.9 | 2026-12-28 | 补充 `rc` 标签预发布版本的安装命令，说明 npm 的 `latest` 与 `rc` 两个标签 |
| 1.0.10 | 2026-12-30 | 「配置」常用项补充 `logLevel`、`logFullContent`、`resultApplyMode`；故障排查新增「优化没有读取项目或会话上下文」（按日志事件定位、临时打开正文日志），修正过时的 `maxChars` 为 `contextMaxChars` |
| 1.0.11 | 2026-12-31 | 修正 Desktop 开发者工具菜单路径说明 |
| 1.0.12 | 2027-01-02 | npm 安装一节的 `latest` 标签、示例输出与固定版本示例更正为 1.2.2；「配置」一节设置数量由 11 更正为 14 |
| 1.0.11 | 2026-12-31 | 修正查看 Desktop 日志的菜单路径：开发人员工具在菜单栏「查看」下，不在「帮助」下 |