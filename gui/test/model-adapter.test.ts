/**
 * Unit tests for ModelAdapter (contract 1.22 rewrite).
 *
 * Covers: empty catalog, unavailable models, distinct timeout messages,
 * composer-mode selection, custom-mode selection (never falls back to the
 * composer model), and unset/unavailable custom models.
 */

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  CustomModelNotConfiguredError,
  CustomModelUnavailableError,
  ModelAdapter,
  ModelNotSelectedError,
  ModelUnavailableError,
  NoModelsAvailableError,
  describeError,
  type CompletionRequest,
  type CompletionService,
  type ModelCatalogService,
} from "../src/model-adapter.ts";
import { DEFAULT_MODEL_CONFIG } from "../src/model-config.ts";
import type { OptimizerLogger } from "../src/debug-log.ts";
import type { ModelEntry } from "../src/types.ts";

const CATALOG: ModelEntry[] = [
  { providerId: "openai", modelId: "gpt-4", name: "GPT-4", free: false, paid: true },
  {
    providerId: "anthropic",
    modelId: "claude-sonnet-4-5",
    name: "Claude Sonnet 4.5",
    free: false,
    paid: true,
  },
];

function catalogOf(entries: ModelEntry[]): ModelCatalogService {
  return { List: () => entries };
}

function completionOf(impl: CompletionService["complete"]): CompletionService {
  return { complete: impl };
}

function adapterWith(
  entries: ModelEntry[] = CATALOG,
  impl?: CompletionService["complete"],
): ModelAdapter {
  return new ModelAdapter({
    catalog: catalogOf(entries),
    completion: completionOf(impl ?? (async () => "optimized text")),
  });
}

describe("ModelAdapter composer mode (default)", () => {
  test("uses the composer model", async () => {
    let seen: { providerId: string; modelId: string } | null = null;
    const adapter = new ModelAdapter({
      catalog: catalogOf(CATALOG),
      completion: {
        complete: async (request) => {
          seen = request.model;
          return "ok";
        },
      },
    });
    adapter.setComposerModel({ providerId: "anthropic", modelId: "claude-sonnet-4-5" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, true);
    assert.deepEqual(seen, { providerId: "anthropic", modelId: "claude-sonnet-4-5" });
  });

  test("getSelectedModel returns the composer model", () => {
    const adapter = adapterWith();
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    assert.deepEqual(adapter.getSelectedModel(), {
      providerId: "openai",
      modelId: "gpt-4",
    });
  });

  test("selection is null when nothing was chosen", () => {
    const adapter = adapterWith();
    assert.equal(adapter.getSelectedModel(), null);
  });

  test("no selection returns the ModelNotSelected message", async () => {
    const adapter = adapterWith();
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, false);
    assert.equal(result.error, new ModelNotSelectedError().message);
    assert.equal(result.error, "No model selected. Please choose a model first.");
  });

  test("model missing from the catalog returns the unavailable message", async () => {
    const adapter = adapterWith();
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-5-turbo" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, false);
    assert.equal(result.error, "Model gpt-5-turbo (openai) is no longer available.");
    assert.equal(result.error, new ModelUnavailableError("openai", "gpt-5-turbo").message);
  });
});

describe("ModelAdapter catalog errors", () => {
  test("empty catalog returns the NoModelsAvailable message", async () => {
    const adapter = adapterWith([]);
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, false);
    assert.equal(
      result.error,
      "No models available. Configure models in OpenCode settings.",
    );
  });

  test("empty catalog is reported even when no model is selected", async () => {
    const adapter = adapterWith([]);
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, false);
    assert.equal(result.error, new NoModelsAvailableError().message);
  });

  test("listModels and isModelAvailable read the catalog", async () => {
    const adapter = adapterWith();
    assert.deepEqual(await adapter.listModels(), CATALOG);
    assert.equal(await adapter.isModelAvailable("openai", "gpt-4"), true);
    assert.equal(await adapter.isModelAvailable("openai", "gpt-5"), false);
    assert.equal(await adapter.isModelAvailable("anthropic", "gpt-4"), false);
  });
});

describe("ModelAdapter custom mode", () => {
  test("uses the custom model even when the composer has another model", async () => {
    let seen: { providerId: string; modelId: string } | null = null;
    const adapter = new ModelAdapter({
      catalog: catalogOf(CATALOG),
      completion: {
        complete: async (request) => {
          seen = request.model;
          return "ok";
        },
      },
    });
    adapter.setComposerModel({ providerId: "anthropic", modelId: "claude-sonnet-4-5" });
    adapter.setConfig({ mode: "custom", customModel: "openai/gpt-4" });

    assert.equal(adapter.getMode(), "custom");
    assert.deepEqual(adapter.getSelectedModel(), {
      providerId: "openai",
      modelId: "gpt-4",
    });

    const result = await adapter.optimize("draft");
    assert.equal(result.ok, true);
    assert.deepEqual(seen, { providerId: "openai", modelId: "gpt-4" });
  });

  test("unset custom model is an explicit error and never falls back to the composer model", async () => {
    let called = false;
    const adapter = adapterWith(CATALOG, async () => {
      called = true;
      return "ok";
    });
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    adapter.setConfig({ ...DEFAULT_MODEL_CONFIG, mode: "custom", customModel: "" });

    const result = await adapter.optimize("draft");
    assert.equal(result.ok, false);
    assert.equal(called, false, "must not call the model");
    assert.equal(result.error, new CustomModelNotConfiguredError().message);
    assert.match(result.error ?? "", /custom model/i);
  });

  test("invalid custom model reference is treated as unset", async () => {
    const adapter = adapterWith();
    adapter.setConfig({ mode: "custom", customModel: "not-a-model-ref" });
    assert.equal(adapter.getSelectedModel(), null);
    const result = await adapter.optimize("draft");
    assert.equal(result.error, new CustomModelNotConfiguredError().message);
  });

  test("custom model missing from the catalog returns CustomModelUnavailableError", async () => {
    const adapter = adapterWith();
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    adapter.setConfig({ mode: "custom", customModel: "openai/gpt-5-turbo" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, false);
    assert.equal(
      result.error,
      new CustomModelUnavailableError("openai", "gpt-5-turbo").message,
    );
    assert.match(result.error ?? "", /Custom model gpt-5-turbo \(openai\) is not available/);
  });

  test("switching back to composer mode uses the composer model again", async () => {
    const adapter = adapterWith();
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    adapter.setConfig({ mode: "custom", customModel: "anthropic/claude-sonnet-4-5" });
    adapter.setConfig({ mode: "composer", customModel: "anthropic/claude-sonnet-4-5" });
    assert.deepEqual(adapter.getSelectedModel(), {
      providerId: "openai",
      modelId: "gpt-4",
    });
  });
});

describe("ModelAdapter call errors", () => {
  test("success returns the model text", async () => {
    const adapter = adapterWith(CATALOG, async () => "  Optimized prompt  ");
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, true);
    assert.equal(result.text, "  Optimized prompt  ");
  });

  test("timeout produces a distinct timeout message", async () => {
    const timeout = new Error("Model request timed out after 120s");
    timeout.name = "HostCompletionTimeoutError";
    const adapter = adapterWith(CATALOG, async () => {
      throw timeout;
    });
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /timed out/i);
    // Distinct from the unavailable and generic-failure messages.
    assert.notEqual(result.error, new ModelUnavailableError("openai", "gpt-4").message);
    assert.ok(!(result.error ?? "").startsWith("Model call failed:"));
  });

  test("abort produces the cancelled message", async () => {
    const abortErr = new Error("cancelled");
    abortErr.name = "AbortError";
    const adapter = adapterWith(CATALOG, async () => {
      throw abortErr;
    });
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    const result = await adapter.optimize("draft");
    assert.equal(result.error, "Model call was cancelled.");
  });

  test("generic failures are wrapped with 'Model call failed:'", async () => {
    const adapter = adapterWith(CATALOG, async () => {
      throw new Error("boom");
    });
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, false);
    assert.equal(result.error, "Model call failed: boom");
  });

  test("empty model response is an error", async () => {
    const adapter = adapterWith(CATALOG, async () => "   ");
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /empty response/i);
  });

  test("request failures are logged as errors with code, message and timeout flag", async () => {
    const events: Array<{ level: string; event: string; meta?: Record<string, unknown> }> = [];
    const log: OptimizerLogger = {
      error: (event, meta) => void events.push({ level: "error", event, meta }),
      warn: (event, meta) => void events.push({ level: "warn", event, meta }),
      info: () => {},
      debug: () => {},
      entries: () => [],
    };
    const timeout = new Error("Model request timed out after 120s");
    timeout.name = "HostCompletionTimeoutError";
    let attempt = 0;
    const adapter = adapterWith(CATALOG, async () => {
      attempt += 1;
      if (attempt === 1) throw new Error("boom");
      if (attempt === 2) throw timeout;
      throw new ModelUnavailableError("openai", "gpt-4");
    });
    adapter.setLogger(log);
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });

    const failed = await adapter.optimize("draft");
    const timedOut = await adapter.optimize("draft");
    const unavailable = await adapter.optimize("draft");

    // The error return path is unchanged...
    assert.equal(failed.ok, false);
    assert.equal(failed.error, "Model call failed: boom");
    assert.equal(timedOut.ok, false);
    assert.equal(unavailable.ok, false);

    // ...and every failure is recorded without the draft or model text.
    const errors = events.filter((e) => e.event === "model.requestFailed");
    assert.equal(errors.length, 3);
    assert.ok(errors.every((e) => e.level === "error"));
    assert.equal(errors[0].meta?.error, "Model call failed: boom");
    assert.equal(errors[0].meta?.timeout, false);
    assert.equal(errors[1].meta?.timeout, true);
    assert.equal(errors[2].meta?.code, "model-unavailable");
    for (const entry of errors) {
      assert.ok(!JSON.stringify(entry).includes("draft"), "logs must not contain the draft");
    }
  });

  test("successful calls are not logged as errors", async () => {
    const events: string[] = [];
    const log: OptimizerLogger = {
      error: (event) => void events.push(event),
      warn: () => {},
      info: () => {},
      debug: () => {},
      entries: () => [],
    };
    const adapter = adapterWith(CATALOG, async () => "optimized");
    adapter.setLogger(log);
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, true);
    assert.deepEqual(events, []);
  });

  test("forwards requestTimeoutMs to the completion request", async () => {
    let seen: CompletionRequest | undefined;
    const adapter = new ModelAdapter({
      catalog: catalogOf(CATALOG),
      completion: {
        complete: async (request) => {
          seen = request;
          return "ok";
        },
      },
    });
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    const result = await adapter.optimize("draft", { requestTimeoutMs: 45_000 });
    assert.equal(result.ok, true);
    assert.equal(seen?.requestTimeoutMs, 45_000);
  });

  test("leaves requestTimeoutMs unset when no timeout is configured", async () => {
    let seen: CompletionRequest | undefined;
    const adapter = new ModelAdapter({
      catalog: catalogOf(CATALOG),
      completion: {
        complete: async (request) => {
          seen = request;
          return "ok";
        },
      },
    });
    adapter.setComposerModel({ providerId: "openai", modelId: "gpt-4" });
    await adapter.optimize("draft");
    assert.equal(seen?.requestTimeoutMs, undefined);
  });

  test("describeError maps the known error classes", () => {
    assert.equal(
      describeError(new NoModelsAvailableError()),
      "No models available. Configure models in OpenCode settings.",
    );
    assert.equal(
      describeError(new ModelNotSelectedError()),
      "No model selected. Please choose a model first.",
    );
    assert.equal(
      describeError(new CustomModelNotConfiguredError()),
      new CustomModelNotConfiguredError().message,
    );
    assert.equal(
      describeError(new CustomModelUnavailableError("openai", "x")),
      new CustomModelUnavailableError("openai", "x").message,
    );
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    assert.match(describeError(timeout), /timed out/i);
  });
});
