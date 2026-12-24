/**
 * Model adapter for the composer prompt optimizer.
 *
 * Responsibilities (task 3.2 of the contract-1.22 rewrite):
 * - Model selection precedence: the model selected in the composer
 *   (`Composer.Model()`, fed via `setComposerModel`) wins over an explicit
 *   `setModel()` selection.
 * - Empty model catalog is an explicit error (`NoModelsAvailableError`,
 *   message "No models available. Configure models in OpenCode settings.").
 * - Unavailable models and call timeouts produce distinct error messages.
 *
 * The actual model call is delegated to a swappable `CompletionService`;
 * the production wiring uses `host-completion.ts` (isolated session over
 * the host Server service). This module never reads credentials and never
 * logs draft text.
 */

import type { OptimizationResult, ModelEntry } from "./types.ts";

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
}

/** Swappable model-call channel (host server channel in production). */
export interface CompletionService {
  complete(request: CompletionRequest, signal?: AbortSignal): Promise<string>;
}

export interface ModelAdapterOptions {
  catalog: ModelCatalogService;
  completion: CompletionService;
}

/** Thrown when the host reports no configured models at all. */
export class NoModelsAvailableError extends Error {
  constructor() {
    super("No models available. Configure models in OpenCode settings.");
    this.name = "NoModelsAvailableError";
  }
}

/** Thrown when no model has been selected yet. */
export class ModelNotSelectedError extends Error {
  constructor() {
    super("No model selected. Please choose a model first.");
    this.name = "ModelNotSelectedError";
  }
}

/** Thrown when the selected model is no longer in the catalog. */
export class ModelUnavailableError extends Error {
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
  if (
    err instanceof NoModelsAvailableError ||
    err instanceof ModelNotSelectedError ||
    err instanceof ModelUnavailableError
  ) {
    return err.message;
  }
  if (isAbortError(err)) return "Model call was cancelled.";
  if (isTimeoutError(err)) {
    return "Model call timed out. Please try again, or raise the timeout in the plugin settings.";
  }
  const message = err instanceof Error ? err.message : String(err);
  return `Model call failed: ${message}`;
}

export class ModelAdapter {
  private readonly catalog: ModelCatalogService;
  private readonly completion: CompletionService;

  /** Model currently selected in the composer; takes precedence. */
  private composerModel: { providerId: string; modelId: string } | null = null;
  /** Explicit selection via setModel(); used when the composer has none. */
  private explicitModel: { providerId: string; modelId: string } | null = null;

  constructor(options: ModelAdapterOptions) {
    this.catalog = options.catalog;
    this.completion = options.completion;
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

  /** Explicitly select a model (fallback when the composer has none). */
  setModel(providerId: string, modelId: string): void {
    this.explicitModel = { providerId, modelId };
  }

  /** Selection precedence: composer selection first, then explicit setModel. */
  getSelectedModel(): { providerId: string; modelId: string } | null {
    return this.composerModel ?? this.explicitModel;
  }

  /** List the models configured in the host. */
  async listModels(): Promise<ModelEntry[]> {
    return Promise.resolve(this.catalog.List());
  }

  /** Check whether a model is present in the host catalog. */
  async isModelAvailable(providerId: string, modelId: string): Promise<boolean> {
    const models = await this.listModels();
    return models.some((m) => m.providerId === providerId && m.id === modelId);
  }

  /**
   * Run the optimization for `prompt` through the configured model.
   * Never throws for catalog/selection/availability/timeout problems —
   * those come back as `{ ok: false, error }` with distinct messages.
   */
  async optimize(
    prompt: string,
    options: { signal?: AbortSignal; directory?: string } = {},
  ): Promise<OptimizationResult> {
    try {
      const models = await this.listModels();
      if (models.length === 0) {
        throw new NoModelsAvailableError();
      }

      const model = this.getSelectedModel();
      if (model === null) {
        throw new ModelNotSelectedError();
      }

      const available = models.some(
        (m) => m.providerId === model.providerId && m.id === model.modelId,
      );
      if (!available) {
        throw new ModelUnavailableError(model.providerId, model.modelId);
      }

      const text = await this.completion.complete(
        { model, prompt, directory: options.directory, signal: options.signal },
        options.signal,
      );
      if (typeof text !== "string" || text.trim() === "") {
        throw new Error("Model returned an empty response");
      }
      return { ok: true, text };
    } catch (err) {
      return { ok: false, error: describeError(err) };
    }
  }
}