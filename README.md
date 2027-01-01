# OpenCode Prompt Optimizer

OpenCode 输入框提示词优化插件。Desktop 端通过 GUI 插件契约（`AddComposerPill` + `AddCommand`）在输入框上方提供优化按钮；Web 端与 TUI 端通过服务端插件注册的 `/optimize` 命令调用。两者共用同一套提示词组装、上下文收集与模型配置逻辑，把用户草稿改写为包含目标、约束、交付内容、验收标准的结构化提示词。

## 版本

当前版本：**1.2.0-rc.5**（预发布版本，npm 标签为 `rc`；稳定版为 1.1.0，npm 标签为 `latest`。版本号遵循语义化版本 MAJOR.MINOR.PATCH）

仓库：https://github.com/sterraMind/opencode-prompt-optimize

## 功能

- Desktop：输入框上方优化按钮，一键触发提示词改写
- Web / TUI：`/optimize <草稿>` 命令，结果写回当前会话且不自动启动 Agent
- 结构化输出：目标、约束、交付内容、验收标准、待确认项
- 原草稿逐字保留，一次撤销可精确恢复
- 项目上下文最小化收集（`AGENTS.md`、`README*`、顶层目录、文档目录、已授权 `@` 提及文件），字符上限与排除关键字可调
- 结合当前会话最近的对话改写草稿，「把上面的测试也补上」这类草稿不会丢失指代对象
- 14 个设置集中在 `gui/src/settings-schema.ts`，Desktop 设置页与 `opencode.json` 插件选项共用同一份定义
- 五级诊断日志（默认 `warn`，只记事件与元数据），上下文读取失败、会话消息请求失败、模型调用失败都会留下事件，可在设置页临时调到 `debug` 排查「没有读取上下文」
- 切换会话不中断优化：结果绑定在发起会话上，切回时提示应用（或草稿未改动时自动填入），撤销记录按会话分开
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
pnpm test               # 运行单元测试（node --test，260 个用例）
pnpm run typecheck      # TypeScript 类型检查
pnpm run build          # 用 esbuild 打包 gui/init.ts 生成 gui/init.js
node scripts/gen-locales.mjs   # 由 gui/src/i18n.ts 重新生成 gui/locales/*.json
```

## 安装

### 从 npm 安装（推荐，一次装上三端）

在 `~/.config/opencode/opencode.json`（或项目的 `.opencode/opencode.json`）的 `plugins` 数组里加入包名：

```json
{
  "plugins": ["@sterra-mind/opencode-prompt-optimizer"]
}
```

OpenCode 会自动拉取并加载全部入口：Desktop 第一次加载时会弹确认框，确认后在 Settings → Extensions → Plugins 里可以看到「OpenCode Prompt Optimizer」；Web 与 TUI 直接使用 `/optimize <草稿>`。想安装预发布版本用 `@sterra-mind/opencode-prompt-optimizer@rc`，想固定版本可以写成 `"@sterra-mind/opencode-prompt-optimizer@1.1.0"`。

### 从源码安装（开发调试）

```bash
git clone https://github.com/sterraMind/opencode-prompt-optimize.git
cd opencode-prompt-optimize
pnpm install
pnpm build
```

然后在 `opencode.json` 的 `plugins` 数组写 `gui` 目录的绝对路径，服务端与 Desktop 界面都由这一条加载：

```json
{
  "plugins": ["C:\\path\\to\\opencode-prompt-optimize\\gui"]
}
```

Desktop 2.6.5 及更早版本只扫描本地目录，需要额外执行 `node scripts/install-plugin.mjs`。完整步骤、手动安装位置与故障排查见 [doc/installation.md](doc/installation.md)。

## 发布（维护者）

发布由 GitHub Actions 的 `.github/workflows/publish.yml` 完成，本机不需要 `npm login`。推送 `v` 开头的标签后，工作流依次检查标签与版本号、运行类型检查、单元测试、构建，然后用 npm 的可信发布（Trusted Publishing，OIDC）发布到 npm，并创建 GitHub Release：

- 正式版（版本号不含连字符）：发布到 npm 的 `latest` 标签，GitHub Release 为正式版
- 预发布版（如 `1.2.0-rc.2`）：发布到 npm 的 `rc` 标签，GitHub Release 标记为 pre-release

发版步骤：同时修改 `package.json` 与 `gui/plugin.toml` 的 `version` 并提交，然后打标签并推送：

```bash
git tag v1.2.0-rc.2
git push origin v1.2.0-rc.2
```

可信发布关系在 npm 上按包配置一次：`npm trust github @sterra-mind/opencode-prompt-optimizer --file publish.yml --repo sterraMind/opencode-prompt-optimize --allow-publish`，配置后只有该仓库的 `publish.yml` 能发布这个包。

## 许可

MIT（见 [LICENSE](LICENSE)）
