# 安装指南

**版本**: 1.0.0  
**最后更新**: 2026-12-24

## 概述

OpenCode Prompt Optimizer 是 OpenCode Desktop 的 GUI 插件，提供输入框提示词优化功能。插件使用最小权限原则，仅请求必要的读取和写入能力。

## 系统要求

- OpenCode Desktop 2.6.5 或更高版本
- Node.js 18+（开发测试用）
- TypeScript 5.7+（开发用）

## 临时试运行

开发阶段使用 `--plugin-dir` 参数临时加载插件：

```bash
opencode-desktop --plugin-dir /absolute/path/to/gui
```

**注意**：
- 使用绝对路径
- 每次启动都会重新加载插件
- 适合开发和测试，不适合日常使用

## 正式安装

### 1. 登记插件

编辑 OpenCode 配置文件 `~/.config/opencode/opencode.json`：

```json
{
  "plugins": {
    "prompt-optimizer": {
      "path": "/absolute/path/to/gui"
    }
  }
}
```

**Windows 用户**：配置路径为 `%USERPROFILE%\.config\opencode\opencode.json`

### 2. 重启 Desktop

关闭并重启 OpenCode Desktop，插件将自动加载。

### 3. 审批能力清单

首次加载时，Desktop 会显示权限请求弹窗：

| 能力 | 说明 | 必需 |
|------|------|------|
| 读取输入框文本 | 获取待优化的草稿 | 是 |
| 写入输入框 | 写回优化结果 | 是 |
| 读取模型列表 | 显示可用模型 | 是 |

点击"允许"完成安装。

## 验证安装

### 检查插件列表

```bash
opencode-desktop --plugin-index
```

应看到 `opencode-prompt-optimizer` 出现在列表中。

### 检查功能

1. 在任意会话中输入框上方应出现"✨ Optimize Prompt"按钮
2. 点击按钮后，输入框内容将被替换为结构化提示词
3. 按 `Ctrl+Z` 或点击撤销按钮可恢复原始文本

## 配置

插件默认启用最小化上下文收集。如需调整，编辑 `gui/src/types.ts` 中的 `DEFAULT_CONTEXT_CONFIG`：

```typescript
export const DEFAULT_CONTEXT_CONFIG: ContextConfig = {
  enabled: true,      // 是否启用上下文收集
  maxChars: 8000,    // 最大字符数
  includeMentions: true // 是否包含 @ 提及的文件
};
```

详细配置说明见 [configuration.md](configuration.md)。

## 回滚

### 方法 1：在 Desktop 中禁用

1. 打开 Settings → Extensions → Plugins
2. 找到 "Prompt Optimizer"
3. 关闭开关
4. 重启 Desktop

### 方法 2：从配置中移除

编辑 `~/.config/opencode/opencode.json`，删除插件条目：

```json
{
  "plugins": {}
}
```

重启 Desktop。

## 故障排查

### 插件未出现

- 确认 Desktop 版本 ≥ 2.6.5
- 检查配置文件路径是否正确
- 查看 Desktop 日志（Help → Toggle Developer Tools → Console）
- 确认 `plugin.toml` 语法正确

### 模型不可用

- 确认 Desktop 已配置模型（Settings → Models）
- 在插件 UI 中重新选择模型
- 检查模型提供商的 API 密钥是否有效

### 优化结果不理想

- 检查是否提供了足够的上下文
- 尝试调整 `maxChars` 参数
- 选择更强的模型进行优化

## 卸载

1. 按"回滚"章节移除配置
2. 删除插件目录（可选）：
   ```bash
   rm -rf /absolute/path/to/gui
   ```
3. 重启 Desktop

## 版本历史

| 版本 | 日期 | 变更 |
|------|------|------|
| 1.0.0 | 2026-12-24 | 初始版本，完整安装指南 |