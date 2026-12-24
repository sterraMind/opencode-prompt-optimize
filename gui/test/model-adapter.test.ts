/**
 * Unit tests for ModelAdapter (contract 1.22 rewrite).
 *
 * Covers the required cases: empty catalog (NoModelsAvailableError),
 * unavailable model, call timeout with a distinct message, and selection
 * precedence (Composer.Model() first, then explicit setModel).
 */

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  ModelAdapter,
  NoModelsAvailableError,
  ModelNotSelectedError,
  ModelUnavailableError,
  describeError,
  type CompletionService,
  type ModelCatalogService,
} from "../src/model-adapter.ts";
import type { ModelEntry } from "../src/types.ts";

const CATALOG: ModelEntry[] = [
  { id: "gpt-4", providerId: "openai", label: "GPT-4" },
  { id: "claude-sonnet-4-5", providerId: "anthropic" },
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

describe("ModelAdapter selection precedence", () => {
  test("composer model wins over explicit setModel", () => {
    const adapter = adapterWith();
    adapter.setModel("openai", "gpt-4");
    adapter.setComposerModel({ providerId: "anthropic", modelId: "claude-sonnet-4-5" });
    assert.deepEqual(adapter.getSelectedModel(), {
      providerId: "anthropic",
      modelId: "claude-sonnet-4-5",
    });
  });

  test("explicit setModel is used when the composer has no selection", () => {
    const adapter = adapterWith();
    adapter.setModel("openai", "gpt-4");
    adapter.setComposerModel(null);
    assert.deepEqual(adapter.getSelectedModel(), {
      providerId: "openai",
      modelId: "gpt-4",
    });
  });

  test("selection is null when nothing was chosen", () => {
    const adapter = adapterWith();
    assert.equal(adapter.getSelectedModel(), null);
  });

  test("optimize uses the composer model when both are set", async () => {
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
    adapter.setModel("openai", "gpt-4");
    adapter.setComposerModel({ providerId: "anthropic", modelId: "claude-sonnet-4-5" });
    const result = await adapter.optimize("draft");
    assert.equal(result.ok, true);
    assert.deepEqual(seen, { providerId: "anthropic", modelId: "claude-sonnet-4-5" });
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

  test("listModels and isModelAvailable read the catalog", async () => {
    const adapter = adapterWith();
    assert.deepEqual(await adapter.listModels(), CATALOG);
    assert.equal(await adapter.isModelAvailable("openai", "gpt-4"), true);
    assert.equal(await adapter.isModelAvailable("openai", "gpt-5"), false);
    assert.equal(await adapter.isModelAvailable("anthropic", "gpt-4"), false);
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

  test("describeError maps the known error classes", () => {
    assert.equal(
      describeError(new NoModelsAvailableError()),
      "No models available. Configure models in OpenCode settings.",
    );
    assert.equal(
      describeError(new ModelNotSelectedError()),
      "No model selected. Please choose a model first.",
    );
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    assert.match(describeError(timeout), /timed out/i);
  });
});