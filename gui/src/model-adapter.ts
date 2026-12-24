/**
 * Model adapter: wraps the host's model service for optimization calls.
 *
 * Uses the host's configured model connection — never reads or stores keys.
 */

import type { OptimizationResult, ModelEntry } from "./types.ts";

/**
 * Interface for the host's model service.
 * Matches the `Models` service from the OpenCode plugin API.
 */
export interface HostModelService {
  /** List all available models. */
  List(): Promise<ModelEntry[]>;
  /** Send a completion request using the host's configured connection. */
  Complete(options: {
    modelId: string;
    providerId: string;
    messages: Array<{ role: string; content: string }>;
    maxTokens?: number;
    temperature?: number;
  }): Promise<{ text: string }>;
}

/**
 * Model adapter that wraps the host model service.
 * Provides model selection, availability checking, and optimization calls.
 */
export class ModelAdapter {
  private service: HostModelService;
  private selectedModelId: string | null = null;
  private selectedProviderId: string | null = null;

  constructor(service: HostModelService) {
    this.service = service;
  }

  /**
   * Set the user's preferred model.
   */
  setModel(providerId: string, modelId: string): void {
    this.selectedProviderId = providerId;
    this.selectedModelId = modelId;
  }

  /**
   * Get the currently selected model.
   */
  getSelectedModel(): { providerId: string; modelId: string } | null {
    if (!this.selectedModelId || !this.selectedProviderId) return null;
    return { providerId: this.selectedProviderId, modelId: this.selectedModelId };
  }

  /**
   * List all available models from the host.
   */
  async listModels(): Promise<ModelEntry[]> {
    return this.service.List();
  }

  /**
   * Check if a specific model is available.
   */
  async isModelAvailable(providerId: string, modelId: string): Promise<boolean> {
    const models = await this.listModels();
    return models.some(
      (m) => m.providerId === providerId && m.id === modelId,
    );
  }

  /**
   * Run an optimization call using the selected model.
   *
   * @param systemPrompt - The system prompt for the optimization.
   * @param userContent - The user's draft and context.
   * @param options - Additional options.
   * @returns The optimization result.
   */
  async optimize(
    systemPrompt: string,
    userContent: string,
    options?: { maxTokens?: number; temperature?: number },
  ): Promise<OptimizationResult> {
    const model = this.getSelectedModel();
    if (!model) {
      return {
        ok: false,
        error: "No model selected. Please choose a model first.",
      };
    }

    // Verify model is still available
    const available = await this.isModelAvailable(model.providerId, model.modelId);
    if (!available) {
      return {
        ok: false,
        error: `Model ${model.modelId} (${model.providerId}) is no longer available.`,
      };
    }

    try {
      const response = await this.service.Complete({
        modelId: model.modelId,
        providerId: model.providerId,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
        maxTokens: options?.maxTokens ?? 2048,
        temperature: options?.temperature ?? 0.3,
      });

      return { ok: true, text: response.text };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: `Model call failed: ${message}`,
      };
    }
  }
}

/**
 * Error types for model operations.
 */
export class ModelNotFoundError extends Error {
  constructor(providerId: string, modelId: string) {
    super(`Model not found: ${providerId}/${modelId}`);
    this.name = "ModelNotFoundError";
  }
}

export class ModelUnavailableError extends Error {
  constructor(providerId: string, modelId: string) {
    super(`Model unavailable: ${providerId}/${modelId}`);
    this.name = "ModelUnavailableError";
  }
}

export class NoModelsAvailableError extends Error {
  constructor() {
    super("No models available. Configure models in OpenCode settings.");
    this.name = "NoModelsAvailableError";
  }
}