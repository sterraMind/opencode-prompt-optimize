/**
 * Single source of truth for the prompt optimizer's user settings.
 *
 * Each definition drives the Desktop settings page, the plugin-option
 * resolution (`opencode.json`) and the documentation settings table.
 * Every default equals the value the plugin used before settings were
 * extracted (version 1.1.0), except `sessionContextMessages`, whose default
 * is 6.
 */

import type { ContextConfig } from "./types.ts";

/** Setting control kind rendered on the settings page. */
export type SettingLabel =
  | "boolean"
  | "number"
  | "string-list"
  | "model-mode"
  | "model"
  | "choice";

/** Settings page group id. */
export type SettingGroup =
  | "model"
  | "projectContext"
  | "sessionContext"
  | "request"
  | "advanced";

/** Log levels accepted by the `logLevel` setting, most to least severe. */
export const LOG_LEVELS = ["off", "error", "warn", "info", "debug"] as const;

/** How a finished background optimization is applied when returning. */
export const RESULT_APPLY_MODES = ["manual", "auto"] as const;

export type LogLevelSetting = (typeof LOG_LEVELS)[number];
export type ResultApplyModeSetting = (typeof RESULT_APPLY_MODES)[number];

/** One user setting. */
export interface SettingDefinition {
  key: string;
  group: SettingGroup;
  label: SettingLabel;
  /** Default value (exact type depends on `label`). */
  default: boolean | number | string | string[];
  /** Range and step for `number` settings. */
  min?: number;
  max?: number;
  step?: number;
  /** Plugin option name in `opencode.json` (defaults to `key`). */
  optionKey?: string;
  /** Allowed values for `choice` settings. */
  choices?: readonly string[];
  /** I18n keys for the row title and description. */
  titleKey: string;
  descriptionKey: string;
  /** Settings row id; kept for the two pre-existing rows. */
  id?: string;
}

/** Resolved user settings. */
export interface PluginSettings {
  modelMode: "composer" | "custom";
  customModel: string;
  contextEnabled: boolean;
  contextMaxChars: number;
  contextMaxFileKb: number;
  contextIncludeMentions: boolean;
  contextDocDirectories: string[];
  contextExcludedKeywords: string[];
  sessionContextMessages: number;
  sessionContextMaxChars: number;
  requestTimeoutSeconds: number;
  logLevel: LogLevelSetting;
  logFullContent: boolean;
  resultApplyMode: ResultApplyModeSetting;
}

/** All user settings in page order. */
export const SETTINGS_SCHEMA: SettingDefinition[] = [
  {
    key: "modelMode",
    group: "model",
    label: "model-mode",
    default: "composer",
    optionKey: "modelMode",
    titleKey: "settings.useCustomModel.title",
    descriptionKey: "settings.useCustomModel.description",
    id: "prompt-optimizer.use-custom-model",
  },
  {
    key: "customModel",
    group: "model",
    label: "model",
    default: "",
    optionKey: "model",
    titleKey: "settings.customModel.title",
    descriptionKey: "settings.customModel.description",
    id: "prompt-optimizer.custom-model",
  },
  {
    key: "contextEnabled",
    group: "projectContext",
    label: "boolean",
    default: true,
    optionKey: "contextEnabled",
    titleKey: "settings.contextEnabled.title",
    descriptionKey: "settings.contextEnabled.description",
  },
  {
    key: "contextMaxChars",
    group: "projectContext",
    label: "number",
    default: 8000,
    min: 1000,
    max: 50000,
    step: 500,
    optionKey: "contextMaxChars",
    titleKey: "settings.contextMaxChars.title",
    descriptionKey: "settings.contextMaxChars.description",
  },
  {
    key: "contextMaxFileKb",
    group: "projectContext",
    label: "number",
    default: 32,
    min: 4,
    max: 1024,
    step: 4,
    optionKey: "contextMaxFileKb",
    titleKey: "settings.contextMaxFileKb.title",
    descriptionKey: "settings.contextMaxFileKb.description",
  },
  {
    key: "contextIncludeMentions",
    group: "projectContext",
    label: "boolean",
    default: true,
    optionKey: "contextIncludeMentions",
    titleKey: "settings.contextIncludeMentions.title",
    descriptionKey: "settings.contextIncludeMentions.description",
  },
  {
    key: "contextDocDirectories",
    group: "projectContext",
    label: "string-list",
    default: ["doc", "docs"],
    optionKey: "contextDocDirectories",
    titleKey: "settings.contextDocDirectories.title",
    descriptionKey: "settings.contextDocDirectories.description",
  },
  {
    key: "contextExcludedKeywords",
    group: "projectContext",
    label: "string-list",
    default: [".env", ".git/", "key", "secret", "credential", "password", "token", "auth"],
    optionKey: "contextExcludedKeywords",
    titleKey: "settings.contextExcludedKeywords.title",
    descriptionKey: "settings.contextExcludedKeywords.description",
  },
  {
    key: "sessionContextMessages",
    group: "sessionContext",
    label: "number",
    default: 6,
    min: 0,
    max: 40,
    step: 1,
    optionKey: "sessionContextMessages",
    titleKey: "settings.sessionContextMessages.title",
    descriptionKey: "settings.sessionContextMessages.description",
  },
  {
    key: "sessionContextMaxChars",
    group: "sessionContext",
    label: "number",
    default: 6000,
    min: 500,
    max: 50000,
    step: 500,
    optionKey: "sessionContextMaxChars",
    titleKey: "settings.sessionContextMaxChars.title",
    descriptionKey: "settings.sessionContextMaxChars.description",
  },
  {
    key: "requestTimeoutSeconds",
    group: "request",
    label: "number",
    default: 120,
    min: 5,
    max: 300,
    step: 5,
    optionKey: "requestTimeoutSeconds",
    titleKey: "settings.requestTimeoutSeconds.title",
    descriptionKey: "settings.requestTimeoutSeconds.description",
  },
  {
    key: "logLevel",
    group: "advanced",
    label: "choice",
    default: "warn",
    choices: LOG_LEVELS,
    optionKey: "logLevel",
    titleKey: "settings.logLevel.title",
    descriptionKey: "settings.logLevel.description",
  },
  {
    key: "logFullContent",
    group: "advanced",
    label: "boolean",
    default: false,
    optionKey: "logFullContent",
    titleKey: "settings.logFullContent.title",
    descriptionKey: "settings.logFullContent.description",
  },
  {
    key: "resultApplyMode",
    group: "advanced",
    label: "choice",
    default: "manual",
    choices: RESULT_APPLY_MODES,
    optionKey: "resultApplyMode",
    titleKey: "settings.resultApplyMode.title",
    descriptionKey: "settings.resultApplyMode.description",
  },
];

/** Default settings derived from the schema. */
export const DEFAULT_SETTINGS: PluginSettings = buildDefaults();

/** Legacy aliases: option name -> setting key. */
const LEGACY_OPTION_KEYS: Record<string, string> = {
  model: "customModel",
};

/** Legacy aliases: stored field -> setting key. */
const LEGACY_STORED_KEYS: Record<string, string> = {
  mode: "modelMode",
};

function buildDefaults(): PluginSettings {
  const defaults: Record<string, unknown> = {};
  for (const def of SETTINGS_SCHEMA) {
    defaults[def.key] = Array.isArray(def.default) ? [...def.default] : def.default;
  }
  return defaults as unknown as PluginSettings;
}

/**
 * Check whether a filename or path matches an exclusion keyword.
 * Case-insensitive substring match against any keyword; an empty keyword
 * list excludes nothing.
 */
export function isExcludedName(name: string, keywords: readonly string[]): boolean {
  const lower = name.toLowerCase();
  return keywords.some(
    (keyword) => keyword !== "" && lower.includes(keyword.toLowerCase()),
  );
}

/**
 * Parse a comma-separated list: trim items, drop empty items and de-duplicate
 * while preserving order. Accepts an already-parsed string array as well.
 */
export function parseStringList(value: unknown): string[] {
  const items = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : typeof value === "string"
      ? value.split(",")
      : [];
  const result: string[] = [];
  for (const raw of items) {
    const item = raw.trim();
    if (item !== "" && !result.includes(item)) {
      result.push(item);
    }
  }
  return result;
}

function clampNumber(value: number, def: SettingDefinition): number {
  const rounded = Math.round(value);
  const min = def.min ?? -Infinity;
  const max = def.max ?? Infinity;
  return Math.min(max, Math.max(min, rounded));
}

function coerceSetting(def: SettingDefinition, value: unknown): unknown {
  switch (def.label) {
    case "model-mode":
      return value === "custom" ? "custom" : "composer";
    case "model":
      return typeof value === "string" ? value.trim() : "";
    case "boolean":
      return typeof value === "boolean" ? value : undefined;
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
      return clampNumber(value, def);
    }
    case "string-list":
      if (typeof value === "string" || Array.isArray(value)) return parseStringList(value);
      return undefined;
    case "choice": {
      const choices = def.choices ?? [];
      return typeof value === "string" && choices.includes(value) ? value : undefined;
    }
  }
}

function readSource(source: Readonly<Record<string, unknown>> | undefined): Record<string, unknown> {
  return source ?? {};
}

/**
 * Resolve settings: defaults first, then plugin options, then the Desktop
 * stored value (stored wins, as in 1.1.0). Numbers outside their range are
 * clamped to the nearest bound. Legacy names are honoured: option `model`
 * maps to `customModel`, stored `mode` maps to `modelMode`.
 */
export function resolveSettings(
  options: Readonly<Record<string, unknown>> | undefined,
  stored: unknown,
): PluginSettings {
  const opts = readSource(options);
  const storedRecord =
    typeof stored === "object" && stored !== null && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : undefined;

  const result: Record<string, unknown> = {};
  for (const def of SETTINGS_SCHEMA) {
    let value: unknown = Array.isArray(def.default) ? [...def.default] : def.default;

    const optionKey = def.optionKey ?? def.key;
    const legacyOption = Object.keys(LEGACY_OPTION_KEYS).find(
      (alias) => LEGACY_OPTION_KEYS[alias] === def.key,
    );
    const optionValue =
      opts[optionKey] !== undefined
        ? opts[optionKey]
        : legacyOption !== undefined
          ? opts[legacyOption]
          : undefined;
    if (optionValue !== undefined) {
      const coerced = coerceSetting(def, optionValue);
      if (coerced !== undefined) value = coerced;
    }

    if (storedRecord !== undefined) {
      const legacyStored = Object.keys(LEGACY_STORED_KEYS).find(
        (alias) => LEGACY_STORED_KEYS[alias] === def.key,
      );
      const storedValue =
        storedRecord[def.key] !== undefined
          ? storedRecord[def.key]
          : legacyStored !== undefined
            ? storedRecord[legacyStored]
            : undefined;
      if (storedValue !== undefined) {
        const coerced = coerceSetting(def, storedValue);
        if (coerced !== undefined) value = coerced;
      }
    }

    result[def.key] = value;
  }
  return result as unknown as PluginSettings;
}

/** Build the context collector configuration from resolved settings. */
export function contextConfigFrom(settings: PluginSettings): ContextConfig {
  return {
    enabled: settings.contextEnabled,
    maxChars: settings.contextMaxChars,
    includeMentions: settings.contextIncludeMentions,
    maxFileBytes: settings.contextMaxFileKb * 1024,
    docDirectories: [...settings.contextDocDirectories],
    excludedKeywords: [...settings.contextExcludedKeywords],
  };
}
