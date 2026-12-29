/**
 * Model adapter for the composer prompt optimizer.
 *
 * Responsibilities (task 3.2 of the contract-1.22 rewrite):
 * - Model selection follows the configured mode:
 *   - "composer": the model selected in the composer (`Composer.Model()`,
 *     fed via `setComposerModel`).
 *   - "custom": the model configured in Settings -> Prompt Optimizer
 *     (fed via `setConfig`). When the custom model is unset or not in the
 *     host catalog, optimization fails with an explicit error and NEVER
 *     falls back to the composer model.
 * - Empty model catalog is an explicit error (`NoModelsAvailableError`,
 *   message "No models available. Configure models in OpenCode settings.").
 * - Unavailable models and call timeouts produce distinct error messages.
 *
 * The actual model call is delegated to a swappable `CompletionService`;
 * the production wiring uses `host-completion.ts` (stateless generate/text
 * request over the host Server service). This module never reads
 * credentials and never logs draft text.
 */

import type { OptimizationResult, ModelEntry } from "./types.ts";
import {
  parseModelRef,
  type ModelConfig,
  type ModelMode,
  type ModelRef,
} from "./model-config.ts";
import type { OptimizerLogger } from "./debug-log.ts";

/** Read-only view of the host "Models" service. */
export interface ModelCatalogService {
  List(): ModelEntry[] | Promise<ModelEntry[]>;
}

/** One optimization request, as understood by a CompletionService. */
export interface CompletionRequest {
  model: { providerId: string; modelId: string };
  /** Full request text (system prompt + draft + context). */
  prompt: string;
  directory?: string;
  signal?: AbortSignal;
  /** Per-request deadline in milliseconds; forwarded to the host channel. */
  requestTimeoutMs?: number;
}

/** Swappable model-call channel (host server channel in production). */
export interface CompletionService {
  complete(request: CompletionRequest, signal?: AbortSignal): Promise<string>;
}

export interface ModelAdapterOptions {
  catalog: ModelCatalogService;
  completion: CompletionService;
  /** Optional debug logger; failures are recorded instead of staying silent. */
  log?: OptimizerLogger;
}

/** Thrown when the host reports no configured models at all. */
export class NoModelsAvailableError extends Error {
  readonly code = "no-models";
  constructor() {
    super("No models available. Configure models in OpenCode settings.");
    this.name = "NoModelsAvailableError";
  }
}

/** Thrown when the composer mode is active and the composer has no model. */
export class ModelNotSelectedError extends Error {
  readonly code = "no-selection";
  constructor() {
    super("No model selected. Please choose a model first.");
    this.name = "ModelNotSelectedError";
  }
}

/** Thrown when the composer model is no longer in the catalog. */
export class ModelUnavailableError extends Error {
  readonly code = "model-unavailable";
  readonly providerId: string;
  readonly modelId: string;

  constructor(providerId: string, modelId: string) {
    super(`Model ${modelId} (${providerId}) is no longer available.`);
    this.name = "ModelUnavailableError";
    this.providerId = providerId;
    this.modelId = modelId;
  }
}

/** Legacy alias kept for callers that referenced the old error name. */
export const ModelNotFoundError = ModelUnavailableError;

/** Thrown when custom mode is active but no valid custom model is set. */
export class CustomModelNotConfiguredError extends Error {
  readonly code = "custom-not-configured";
  constructor() {
    super(
      "Custom model is enabled, but no valid custom model is selected. " +
        "Choose one in Settings -> Prompt Optimizer, or turn off \"Use a custom model\".",
    );
    this.name = "CustomModelNotConfiguredError";
  }
}

/** Thrown when the configured custom model is not in the host catalog. */
export class CustomModelUnavailableError extends Error {
  readonly code = "custom-unavailable";
  readonly providerId: string;
  readonly modelId: string;

  constructor(providerId: string, modelId: string) {
    super(
      `Custom model ${modelId} (${providerId}) is not available. ` +
        "Pick another custom model in Settings -> Prompt Optimizer.",
    );
    this.name = "CustomModelUnavailableError";
    this.providerId = providerId;
    this.modelId = modelId;
  }
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === "HostCompletionTimeoutError" ||
    err.name === "TimeoutError" ||
    /timed?\s?out|timeout/i.test(err.message)
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

/** Map an unknown error to the user-facing message. */
export function describeError(err: unknown): string {
  return describeErrorInfo(err).error;
}

/** User-facing message plus a stable code (for localization) and details. */
export function describeErrorInfo(err: unknown): {
  error: string;
  code: string;
  details?: { providerId?: string; modelId?: string; message?: string };
} {
  if (
    err instanceof NoModelsAvailableError ||
    err instanceof ModelNotSelectedError ||
    err instanceof CustomModelNotConfiguredError
  ) {
    return { error: err.message, code: err.code };
  }
  if (err instanceof ModelUnavailableError) {
    return {
      error: err.message,
      code: err.code,
      details: { providerId: err.providerId, modelId: err.modelId },
    };
  }
  if (err instanceof CustomModelUnavailableError) {
    return {
      error: err.message,
      code: err.code,
      details: { providerId: err.providerId, modelId: err.modelId },
    };
  }
  if (isAbortError(err)) {
    return { error: "Model call was cancelled.", code: "cancelled" };
  }
  if (isTimeoutError(err)) {
    return {
      error:
        "Model call timed out. Please try again, or raise the timeout in the plugin settings.",
      code: "timeout",
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  if (/empty response/i.test(message)) {
    return { error: message, code: "empty-response" };
  }
  return { error: `Model call failed: ${message}`, code: "failed", details: { message } };
}

export class ModelAdapter {
  private readonly catalog: ModelCatalogService;
  private readonly completion: CompletionService;
  private log?: OptimizerLogger;

  /** Model currently selected in the composer. */
  private composerModel: ModelRef | null = null;
  /** Selection mode; "composer" uses the composer model, "custom" uses customModel. */
  private mode: ModelMode = "composer";
  /** Parsed custom model; null when unset or unparseable. */
  private customModel: ModelRef | null = null;

  constructor(options: ModelAdapterOptions) {
    this.catalog = options.catalog;
    this.completion = options.completion;
    this.log = options.log;
  }

  /** Replace the debug logger (settings can change at runtime). */
  setLogger(log: OptimizerLogger | undefined): void {
    this.log = log;
  }

  /**
   * Record the model currently selected in the composer
   * (`Composer.Model()`). Called on every optimization run; passing
   * null/undefined clears the composer selection.
   */
  setComposerModel(model: { providerId: string; modelId: string } | null | undefined): void {
    this.composerModel =
      model !== null &&
      model !== undefined &&
      typeof model.providerId === "string" &&
      model.providerId !== ""
        ? { providerId: model.providerId, modelId: model.modelId }
        : null;
  }

  /** Apply the persisted model configuration (Settings page / plugin options). */
  setConfig(config: ModelConfig): void {
    this.mode = config.mode === "custom" ? "custom" : "composer";
    this.customModel = this.mode === "custom" ? parseModelRef(config.customModel) : null;
  }

  getMode(): ModelMode {
    return this.mode;
  }

  /**
   * Selected model for the active mode. In custom mode this is the
   * configured custom model (never the composer model); null when unset.
   */
  getSelectedModel(): ModelRef | null {
    return this.mode === "custom" ? this.customModel : this.composerModel;
  }

  /** List the models configured in the host. */
  async listModels(): Promise<ModelEntry[]> {
    return Promise.resolve(this.catalog.List());
  }

  /** Check whether a model is present in the host catalog. */
  async isModelAvailable(providerId: string, modelId: string): Promise<boolean> {
    const models = await this.listModels();
    return models.some((m) => m.providerId === providerId && m.modelId === modelId);
  }

  /**
   * Run the optimization for `prompt` through the configured model.
   * Never throws for catalog/selection/availability/timeout problems —
   * those come back as `{ ok: false, error }` with distinct messages.
   */
  async optimize(
    prompt: string,
    options: {
      signal?: AbortSignal;
      directory?: string;
      requestTimeoutMs?: number;
    } = {},
  ): Promise<OptimizationResult> {
    try {
      const models = await this.listModels();
      if (models.length === 0) {
        throw new NoModelsAvailableError();
      }

      let model: ModelRef | null;
      if (this.mode === "custom") {
        if (this.customModel === null) {
          throw new CustomModelNotConfiguredError();
        }
        model = this.customModel;
      } else {
        model = this.composerModel;
        if (model === null) {
          throw new ModelNotSelectedError();
        }
      }

      const available = models.some(
        (m) => m.providerId === model.providerId && m.modelId === model.modelId,
      );
      if (!available) {
        if (this.mode === "custom") {
          throw new CustomModelUnavailableError(model.providerId, model.modelId);
        }
        throw new ModelUnavailableError(model.providerId, model.modelId);
      }

      const text = await this.completion.complete(
        {
          model,
          prompt,
          directory: options.directory,
          signal: options.signal,
          requestTimeoutMs: options.requestTimeoutMs,
        },
        options.signal,
      );
      if (typeof text !== "string" || text.trim() === "") {
        throw new Error("Model returned an empty response");
      }
      return { ok: true, text };
    } catch (err) {
      const info = describeErrorInfo(err);
      this.log?.error("model.requestFailed", {
        code: info.code,
        error: info.error,
        timeout: isTimeoutError(err),
      });
      return { ok: false, error: info.error, code: info.code, details: info.details };
    }
  }
}
