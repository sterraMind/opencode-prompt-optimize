/**
 * Unit tests for the model configuration helpers (src/model-config.ts).
 */

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MODEL_CONFIG,
  configFromOptions,
  formatModelRef,
  normalizeModelConfig,
  parseModelRef,
  resolveModelConfig,
} from "../src/model-config.ts";

describe("parseModelRef / formatModelRef", () => {
  test("parses providerId/modelId", () => {
    assert.deepEqual(parseModelRef("openai/gpt-4"), {
      providerId: "openai",
      modelId: "gpt-4",
    });
    // Model ids may contain slashes (e.g. openrouter style).
    assert.deepEqual(parseModelRef("openrouter/anthropic/claude-sonnet-4-5"), {
      providerId: "openrouter",
      modelId: "anthropic/claude-sonnet-4-5",
    });
  });

  test("rejects malformed references", () => {
    for (const bad of ["", "openai", "/gpt-4", "openai/", " / ", null, undefined, 42, {}]) {
      assert.equal(parseModelRef(bad), null, `expected null for ${String(bad)}`);
    }
  });

  test("formatModelRef round-trips", () => {
    const ref = parseModelRef("anthropic/claude-sonnet-4-5");
    assert.ok(ref !== null);
    assert.equal(formatModelRef(ref), "anthropic/claude-sonnet-4-5");
  });
});

describe("normalizeModelConfig", () => {
  test("accepts valid configs and trims the custom model", () => {
    assert.deepEqual(normalizeModelConfig({ mode: "custom", customModel: " openai/gpt-4 " }), {
      mode: "custom",
      customModel: "openai/gpt-4",
    });
    assert.deepEqual(normalizeModelConfig({ mode: "composer", customModel: "" }), {
      mode: "composer",
      customModel: "",
    });
  });

  test("rejects invalid values", () => {
    for (const bad of [
      null,
      undefined,
      "custom",
      42,
      {},
      { mode: "auto" },
      { mode: "custom", customModel: 123 },
    ]) {
      assert.equal(normalizeModelConfig(bad), null);
    }
  });
});

describe("configFromOptions / resolveModelConfig", () => {
  test("options default to composer mode", () => {
    assert.deepEqual(configFromOptions(undefined), DEFAULT_MODEL_CONFIG);
    assert.deepEqual(configFromOptions({}), DEFAULT_MODEL_CONFIG);
  });

  test("options may set custom mode and a model", () => {
    assert.deepEqual(configFromOptions({ modelMode: "custom", model: "openai/gpt-4" }), {
      mode: "custom",
      customModel: "openai/gpt-4",
    });
  });

  test("stored config wins over options", () => {
    assert.deepEqual(
      resolveModelConfig(
        { modelMode: "custom", model: "openai/gpt-4" },
        { mode: "composer", customModel: "" },
      ),
      { mode: "composer", customModel: "" },
    );
  });

  test("invalid stored config falls back to options", () => {
    assert.deepEqual(
      resolveModelConfig({ modelMode: "custom", model: "openai/gpt-4" }, { mode: "bogus" }),
      { mode: "custom", customModel: "openai/gpt-4" },
    );
    assert.deepEqual(resolveModelConfig({}, undefined), DEFAULT_MODEL_CONFIG);
  });
});
