import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

import {
  MESSAGES_EN,
  MESSAGES_ZH,
  MESSAGE_KEYS,
  createTranslator,
  errorMessageKey,
  interpolate,
  type I18nService,
} from "../src/i18n.ts";
import { SETTINGS_SCHEMA } from "../src/settings-schema.ts";

const readCatalog = (name: string): Record<string, string> =>
  JSON.parse(
    readFileSync(fileURLToPath(new URL(`../locales/${name}.json`, import.meta.url)), "utf8"),
  ) as Record<string, string>;

describe("i18n catalogs", () => {
  it("ships en.json and zh.json identical to the message maps", () => {
    const en = readCatalog("en");
    const zh = readCatalog("zh");
    assert.deepEqual(Object.keys(en).sort(), [...MESSAGE_KEYS].sort());
    assert.deepEqual(Object.keys(zh).sort(), [...MESSAGE_KEYS].sort());
    for (const key of MESSAGE_KEYS) {
      assert.equal(en[key], MESSAGES_EN[key], `en.json drifted for ${key}`);
      assert.equal(zh[key], MESSAGES_ZH[key], `zh.json drifted for ${key}`);
    }
  });

  it("keeps the placeholder sets identical across languages", () => {
    const placeholders = (value: string): string[] =>
      [...value.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((match) => match[1]).sort();
    for (const key of MESSAGE_KEYS) {
      assert.deepEqual(
        placeholders(MESSAGES_EN[key]),
        placeholders(MESSAGES_ZH[key]),
        `placeholders differ for ${key}`,
      );
    }
  });

  it("defines every settings key and group header in both catalogs and both locale files", () => {
    const en = readCatalog("en");
    const zh = readCatalog("zh");
    const keys = [
      "settings.sectionModel",
      "settings.sectionProjectContext",
      "settings.sectionSessionContext",
      "settings.sectionRequest",
    ];
    for (const def of SETTINGS_SCHEMA) {
      keys.push(def.titleKey, def.descriptionKey);
    }
    for (const key of keys) {
      assert.ok(MESSAGES_EN[key], `missing English text for ${key}`);
      assert.ok(MESSAGES_ZH[key], `missing Chinese text for ${key}`);
      assert.equal(en[key], MESSAGES_EN[key], `en.json drifted for ${key}`);
      assert.equal(zh[key], MESSAGES_ZH[key], `zh.json drifted for ${key}`);
    }
  });
});

describe("interpolate", () => {
  it("substitutes {{name}} placeholders", () => {
    assert.equal(
      interpolate("Model {{modelId}} ({{providerId}}) is gone.", {
        modelId: "group/orchestrator",
        providerId: "magpie",
      }),
      "Model group/orchestrator (magpie) is gone.",
    );
  });

  it("leaves an unknown placeholder empty", () => {
    assert.equal(interpolate("a {{missing}} b", {}), "a  b");
    assert.equal(interpolate("no placeholders"), "no placeholders");
  });
});

describe("createTranslator", () => {
  it("falls back to the English catalog when the host has no I18n service", () => {
    const t = createTranslator(undefined);
    assert.equal(t("pill.idle"), "Optimize Prompt");
  });

  it("prefers the host translation and falls back when it echoes the key", () => {
    const host: I18nService = {
      T: (key) => (key === "pill.idle" ? "优化提示词" : key),
    };
    const t = createTranslator(host);
    assert.equal(t("pill.idle"), "优化提示词");
    // A host that answers with the key itself must not be trusted.
    assert.equal(t("row.undo.label"), "Undo");
  });

  it("survives a throwing host service", () => {
    const t = createTranslator({
      T: () => {
        throw new Error("boom");
      },
    });
    assert.equal(t("pill.running"), "Optimizing...");
  });

  it("interpolates arguments through the host", () => {
    let seen: Record<string, unknown> | undefined;
    const t = createTranslator({
      T: (key, args) => {
        seen = args as Record<string, unknown> | undefined;
        return `${key}:${args?.["modelId"] ?? ""}`;
      },
    });
    assert.equal(t("error.modelUnavailable", { modelId: "m1" }), "error.modelUnavailable:m1");
    assert.deepEqual(seen, { modelId: "m1" });
  });
});

describe("errorMessageKey", () => {
  it("maps every adapter error code to a catalog key", () => {
    const cases: Array<[string | undefined, string]> = [
      ["no-models", "error.noModels"],
      ["no-selection", "error.noSelection"],
      ["model-unavailable", "error.modelUnavailable"],
      ["custom-not-configured", "error.customNotConfigured"],
      ["custom-unavailable", "error.customUnavailable"],
      ["timeout", "error.timeout"],
      ["cancelled", "error.cancelled"],
      ["empty-response", "error.emptyResponse"],
      ["something-new", "error.failed"],
      [undefined, "error.failed"],
    ];
    for (const [code, expected] of cases) {
      assert.equal(errorMessageKey(code), expected, `code ${String(code)}`);
    }
  });

  it("points every mapped key at a real catalog entry", () => {
    for (const code of [
      "no-models",
      "no-selection",
      "model-unavailable",
      "custom-not-configured",
      "custom-unavailable",
      "timeout",
      "cancelled",
      "empty-response",
      "whatever",
    ]) {
      const key = errorMessageKey(code);
      assert.ok(MESSAGES_EN[key] !== undefined, `missing English text for ${key}`);
      assert.ok(MESSAGES_ZH[key] !== undefined, `missing Chinese text for ${key}`);
    }
  });
});