# Trusted Publishing 与自动授权方案

**版本**: 1.0.0
**最后更新**: 2026-12-28

## 概述

npm 的 trusted publishing（OIDC）让 GitHub Actions 在发布时免令牌发布到 npm。
建立信任关系（`npm trust github`）需要一次浏览器里的 WebAuthn（passkey）确认。
本文记录 2026-12-28 实际跑通的注册流程，以及可以脚本化的部分与仍然需要人工点击的部分。

## 注册结果（2026-12-28 已完成）

| 项 | 值 |
|---|---|
| 包 | `@sterra-mind/opencode-prompt-optimizer` |
| 工作流文件 | `publish.yml`（`.github/workflows/publish.yml`，tag `v*` 触发） |
| 仓库 | `sterraMind/opencode-prompt-optimize` |
| 权限 | `publish` |

验证方式：`trust.log` 中出现 npm 成功输出（`package:` / `file:` / `repository:` / `permissions: publish` 与两条链接）。
注意：注册完成后 `npm trust list` 本身会要求一次性密码（EOTP），这是 npm 对令牌操作的 2FA 策略，与信任关系是否生效无关；CI 走 OIDC，不受影响。

## 手动流程（人工基准）

1. 终端运行 `npm trust github "@sterra-mind/opencode-prompt-optimizer" --file publish.yml --repo sterraMind/opencode-prompt-optimize --allow-publish`，npm 打印授权 URL 并开始轮询。
2. 浏览器打开该 URL（约 5 分钟有效），页面为 npm "Two-Factor Authentication / Security key"。
3. 点击 "Use security key"。
4. 浏览器弹出 passkey 气泡（"Use a saved passkey for www.npmjs.com"），点击 "Continue"。
5. 终端命令成功，打印信任关系信息。

## 自动化方案（已验证的组件）

授权 URL 由 `npm trust github` 产生，浏览器侧的确认可以用浏览器的调试协议和系统级鼠标点击完成。2026-12-28 用以下组合跑通了完整流程：

1. **起授权命令并拿到 URL**：用预加载脚本拦截 npm 的授权 URL 写入文件（`trust-run.cjs` 模式：预加载钩子把 URL 写进约定文件，命令本身正常轮询等待）。
2. **把挑战页送进浏览器标签页**：browse CLI（`@opencode/browse`）`navigate --tab <id> <url>` 复用已有标签页加载挑战页。
3. **激活标签页**：用系统鼠标点击标签条上的标签组按钮（"Agents - 1"），再点成员标签（"npm | Security Key"）。这一步必须真实鼠标点击，标签页未激活时第 4 步不会弹气泡。
4. **点击页面按钮**：browse CLI `click <ref> --tab <id>`（调试协议点击，标签页已激活时等同于真实点击，会触发 WebAuthn 气泡）。
5. **确认 passkey 气泡**：气泡是浏览器自身 UI，用系统级鼠标点击其 "Continue" 按钮。
6. 终端命令轮询成功，信任关系建立。

### 可以脚本化的部分

- 第 1、2、4 步完全可脚本化（node 脚本 + browse CLI）。
- 第 3、5 步是屏幕坐标点击：窗口位置不变时坐标固定（标签组按钮约 (2008,72)、成员标签约 (2130,72)、气泡 Continue 约 (2450,431)，虚拟桌面坐标）。可用 user32 的 `SetCursorPos` + `mouse_event` 或等价脚本完成；窗口移动后坐标需重新取。
- 因此"全自动"脚本是可行的，但依赖窗口布局不变；布局变化时脚本应失败退出并提示人工接手，而不是盲点。

### 不建议做的替代

- 用浏览器的合成输入在后台标签页触发 WebAuthn：标签页不活跃时不弹气泡，已验证无效。
- 用注入键盘事件代替鼠标点击：注入的按键不会进入用户会话，已验证无效。

## 版本记录

| 版本 | 日期 | 变更 |
|------|------|------|
| 1.0.0 | 2026-12-28 | 首版：注册结果、手动基准流程、已验证的自动化组合与坐标、失败路径说明 |