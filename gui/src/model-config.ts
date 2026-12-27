/**
 * Model selection configuration for the prompt optimizer.
 *
 * Two modes:
 * - "composer" (default): the model currently selected in the composer is
 *   used for the optimization call.
 * - "custom": the model picked in Settings -> Prompt Optimizer is used.
 *   If that model is missing or unavailable, optimization fails with an
 *   explicit error; it never falls back to the composer model.
 *
 * Precedence: the value stored by the host (Settings page) wins over the
 * plugin options (`modelMode` / `model`), which act as defaults.
 */

export type ModelMode = "composer" | "custom";

export interface ModelConfig {
  mode: ModelMode;
  /** "providerId/modelId" or "" when unset. */
  customModel: string;
}

export interface ModelRef {
  providerId: string;
  modelId: string;
}

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  mode: "composer",
  customModel: "",
};

/** Parse "providerId/modelId"; returns null for anything else. */
export function parseModelRef(ref: unknown): ModelRef | null {
  if (typeof ref !== "string") return null;
  const slash = ref.indexOf("/");
  if (slash <= 0 || slash === ref.length - 1) return null;
  const providerId = ref.slice(0, slash).trim();
  const modelId = ref.slice(slash + 1).trim();
  if (providerId === "" || modelId === "") return null;
  return { providerId, modelId };
}

/** Format a model reference as "providerId/modelId". */
export function formatModelRef(ref: ModelRef): string {
  return `${ref.providerId}/${ref.modelId}`;
}

/**
 * Normalize a persisted value; returns null when it is not a valid config.
 * Accepts both the dedicated model config (`mode`) and a full settings object
 * stored under the same key (`modelMode`), so older and newer persisted
 * shapes both resolve.
 */
export function normalizeModelConfig(value: unknown): ModelConfig | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as { mode?: unknown; modelMode?: unknown; customModel?: unknown };
  const mode = raw.mode ?? raw.modelMode;
  if (mode !== "composer" && mode !== "custom") return null;
  if (raw.customModel !== undefined && typeof raw.customModel !== "string") return null;
  const customModel = typeof raw.customModel === "string" ? raw.customModel.trim() : "";
  return { mode, customModel };
}

/** Read the default configuration from plugin options. */
export function configFromOptions(
  options: Readonly<Record<string, unknown>> | undefined,
): ModelConfig {
  const opts = options ?? {};
  const mode: ModelMode = opts.modelMode === "custom" ? "custom" : "composer";
  const customModel = typeof opts.model === "string" ? opts.model.trim() : "";
  return { mode, customModel };
}

/** Stored configuration wins over plugin options; invalid stored values fall back. */
export function resolveModelConfig(
  options: Readonly<Record<string, unknown>> | undefined,
  stored: unknown,
): ModelConfig {
  return normalizeModelConfig(stored) ?? configFromOptions(options);
}
