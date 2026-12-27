/**
 * Localization for the Prompt Optimizer plugin.
 *
 * The host exposes an `I18n` service (contract 1.22) that reads the plugin's
 * `locales/<locale>.json` catalogs and falls back to `locales/en.json`. The
 * catalogs shipped in `gui/locales/` are generated from the maps below, and
 * `gui/test/i18n.test.ts` asserts they stay identical, so this module is the
 * single source of truth for message text.
 *
 * When the host has no `I18n` service (older build), or a key is missing from
 * every catalog, `createTranslator` falls back to the English map here so the
 * interface never shows raw message keys.
 */

import type { HostSignal } from "./host-signals.ts";

/** Placeholder values substituted into a message template. */
export type MessageArgs = Record<string, string | number>;

/** Minimal shape of the host I18n service used by this plugin. */
export interface I18nService {
  T(key: string, args?: Record<string, unknown>): string;
  Has?(key: string): boolean;
  /** Fires when the interface language changes. */
  Changed?: HostSignal;
}

/** English catalog (source of truth for `locales/en.json`). */
export const MESSAGES_EN: Record<string, string> = {
  "settings.title": "Prompt Optimizer",
  "settings.description": "Choose which model rewrites your composer draft",
  "settings.sectionModel": "Model",
  "settings.useCustomModel.title": "Use a custom model",
  "settings.useCustomModel.description":
    "When off, optimization uses the model selected in the composer.",
  "settings.customModel.title": "Custom model",
  "settings.customModel.description":
    "Used only when the switch above is on. A missing model is reported as an error and never replaced by the composer model.",
  "settings.chooseModel": "Choose a model",

  "settings.sectionProjectContext": "Project Context",
  "settings.sectionSessionContext": "Session Context",
  "settings.sectionRequest": "Request",

  "settings.contextEnabled.title": "Include project context",
  "settings.contextEnabled.description":
    "Attach AGENTS.md, README files and documentation to the optimization request.",
  "settings.contextMaxChars.title": "Maximum context characters",
  "settings.contextMaxChars.description":
    "Rough upper limit for the collected project context.",
  "settings.contextMaxFileKb.title": "Maximum file size (KiB)",
  "settings.contextMaxFileKb.description":
    "Individual context files larger than this are skipped.",
  "settings.contextIncludeMentions.title": "Include mentioned files",
  "settings.contextIncludeMentions.description":
    "Read files mentioned with @ in the draft.",
  "settings.contextDocDirectories.title": "Documentation directories",
  "settings.contextDocDirectories.description":
    "Comma-separated directories whose Markdown files are collected.",
  "settings.contextExcludedKeywords.title": "Excluded keywords",
  "settings.contextExcludedKeywords.description":
    "Comma-separated keywords; files whose paths contain them are skipped.",

  "settings.sessionContextMessages.title": "Recent conversation messages",
  "settings.sessionContextMessages.description":
    "How many recent conversation messages to include. Set to 0 to disable.",
  "settings.sessionContextMaxChars.title": "Conversation character limit",
  "settings.sessionContextMaxChars.description":
    "Rough upper limit for the collected conversation text.",

  "settings.requestTimeoutSeconds.title": "Request timeout (seconds)",
  "settings.requestTimeoutSeconds.description":
    "How long to wait for the model before giving up.",

  "pill.idle": "Optimize Prompt",
  "pill.running": "Optimizing...",
  "pill.succeeded": "Optimized",
  "pill.failed": "Optimization failed",
  "pill.cancelled": "Cancelled",
  "pill.title": "Optimize the composer draft into a structured prompt",

  "row.optimize.label": "Optimize",
  "row.optimize.detail": "Rewrite the draft into a structured prompt",
  "row.cancel.label": "Cancel",
  "row.cancel.detail": "Stop the running optimization",
  "row.undo.label": "Undo",
  "row.undo.detail": "Restore the original draft",

  "command.group": "Prompt Optimizer",
  "command.optimize.title": "Optimize Prompt",
  "command.optimize.description": "Rewrite the composer draft into a structured prompt",
  "command.cancel.title": "Cancel Optimization",
  "command.cancel.description": "Cancel the running optimization",
  "command.undo.title": "Undo Optimization",
  "command.undo.description": "Restore the original draft text",

  "toast.failedTitle": "Optimization failed",
  "toast.emptyDraftTitle": "Nothing to optimize",
  "toast.emptyDraftDescription": "Type a draft prompt first.",

  "error.noModels": "No models available. Configure models in OpenCode settings.",
  "error.noSelection": "No model selected. Please choose a model first.",
  "error.modelUnavailable": "Model {{modelId}} ({{providerId}}) is no longer available.",
  "error.customNotConfigured":
    'Custom model is enabled, but no valid custom model is selected. Choose one in Settings -> Prompt Optimizer, or turn off "Use a custom model".',
  "error.customUnavailable":
    "Custom model {{modelId}} ({{providerId}}) is not available. Pick another custom model in Settings -> Prompt Optimizer.",
  "error.timeout":
    "Model call timed out. Please try again, or raise the timeout in the plugin settings.",
  "error.cancelled": "Model call was cancelled.",
  "error.emptyResponse": "Model returned an empty response.",
  "error.failed": "Model call failed: {{message}}",
};

/** Simplified Chinese catalog (source of truth for `locales/zh.json`). */
export const MESSAGES_ZH: Record<string, string> = {
  "settings.title": "提示词优化器",
  "settings.description": "选择用哪个模型改写输入框里的草稿",
  "settings.sectionModel": "模型",
  "settings.useCustomModel.title": "使用自定义模型",
  "settings.useCustomModel.description": "关闭时，优化使用输入框里选中的模型。",
  "settings.customModel.title": "自定义模型",
  "settings.customModel.description":
    "只在上面开关打开时生效。模型不存在时会明确报错，不会自动换用输入框里的模型。",
  "settings.chooseModel": "选择模型",

  "settings.sectionProjectContext": "项目上下文",
  "settings.sectionSessionContext": "会话上下文",
  "settings.sectionRequest": "请求",

  "settings.contextEnabled.title": "附带项目上下文",
  "settings.contextEnabled.description": "把 AGENTS.md、README 和文档附到优化请求里。",
  "settings.contextMaxChars.title": "上下文最大字符数",
  "settings.contextMaxChars.description": "收集的项目上下文的大致上限。",
  "settings.contextMaxFileKb.title": "单文件上限（KiB）",
  "settings.contextMaxFileKb.description": "超过这个大小的上下文文件会被跳过。",
  "settings.contextIncludeMentions.title": "包含提及的文件",
  "settings.contextIncludeMentions.description": "读取草稿里用 @ 提到的文件。",
  "settings.contextDocDirectories.title": "文档目录",
  "settings.contextDocDirectories.description": "用逗号分隔的目录，收集其中的 Markdown 文件。",
  "settings.contextExcludedKeywords.title": "排除关键词",
  "settings.contextExcludedKeywords.description": "用逗号分隔；路径包含任一关键词的文件会被跳过。",

  "settings.sessionContextMessages.title": "最近对话条数",
  "settings.sessionContextMessages.description": "附带最近多少条对话消息。设为 0 表示关闭。",
  "settings.sessionContextMaxChars.title": "对话字符上限",
  "settings.sessionContextMaxChars.description": "收集的对话文本的大致上限。",

  "settings.requestTimeoutSeconds.title": "请求超时（秒）",
  "settings.requestTimeoutSeconds.description": "等待模型响应的最长时间。",

  "pill.idle": "优化提示词",
  "pill.running": "正在优化……",
  "pill.succeeded": "已优化",
  "pill.failed": "优化失败",
  "pill.cancelled": "已取消",
  "pill.title": "把输入框草稿改写成结构化提示词",

  "row.optimize.label": "优化",
  "row.optimize.detail": "把草稿改写成结构化提示词",
  "row.cancel.label": "取消",
  "row.cancel.detail": "停止正在进行的优化",
  "row.undo.label": "撤销",
  "row.undo.detail": "恢复原始草稿",

  "command.group": "提示词优化器",
  "command.optimize.title": "优化提示词",
  "command.optimize.description": "把输入框草稿改写成结构化提示词",
  "command.cancel.title": "取消优化",
  "command.cancel.description": "取消正在进行的优化",
  "command.undo.title": "撤销优化",
  "command.undo.description": "恢复原始草稿文本",

  "toast.failedTitle": "优化失败",
  "toast.emptyDraftTitle": "没有可优化的内容",
  "toast.emptyDraftDescription": "请先输入草稿提示词。",

  "error.noModels": "没有可用模型。请先在 OpenCode 设置里配置模型。",
  "error.noSelection": "没有选中模型。请先选择一个模型。",
  "error.modelUnavailable": "模型 {{modelId}}（{{providerId}}）已不可用。",
  "error.customNotConfigured":
    "已开启自定义模型，但没有选到有效的模型。请在“设置 → 提示词优化器”里选一个，或关闭“使用自定义模型”。",
  "error.customUnavailable":
    "自定义模型 {{modelId}}（{{providerId}}）不可用。请在“设置 → 提示词优化器”里换一个模型。",
  "error.timeout": "模型调用超时。请重试，或在插件设置里调大超时时间。",
  "error.cancelled": "模型调用已取消。",
  "error.emptyResponse": "模型返回了空内容。",
  "error.failed": "模型调用失败：{{message}}",
};

/** The set of message keys both catalogs must define identically. */
export const MESSAGE_KEYS: string[] = Object.keys(MESSAGES_EN);

/** Substitute `{{name}}` placeholders; a missing argument reads empty. */
export function interpolate(template: string, args?: MessageArgs): string {
  if (args === undefined) return template;
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, name: string) => {
    const value = args[name];
    return value === undefined ? "" : String(value);
  });
}

/**
 * Build a translator backed by the host I18n service, falling back to the
 * English catalog and then to the key itself.
 */
export function createTranslator(
  host?: I18nService | undefined,
): (key: string, args?: MessageArgs) => string {
  return (key: string, args?: MessageArgs): string => {
    if (host !== undefined) {
      try {
        const localized = host.T(key, args as Record<string, unknown> | undefined);
        if (typeof localized === "string" && localized !== "" && localized !== key) {
          return localized;
        }
      } catch {
        // Fall through to the English map when the host lookup fails.
      }
    }
    const fallback = MESSAGES_EN[key];
    if (fallback === undefined) return key;
    return interpolate(fallback, args);
  };
}

/** Message key for a model-adapter error code. */
export function errorMessageKey(code: string | undefined): string {
  switch (code) {
    case "no-models":
      return "error.noModels";
    case "no-selection":
      return "error.noSelection";
    case "model-unavailable":
      return "error.modelUnavailable";
    case "custom-not-configured":
      return "error.customNotConfigured";
    case "custom-unavailable":
      return "error.customUnavailable";
    case "timeout":
      return "error.timeout";
    case "cancelled":
      return "error.cancelled";
    case "empty-response":
      return "error.emptyResponse";
    default:
      return "error.failed";
  }
}
