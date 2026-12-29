import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import {
  DEFAULT_SETTINGS,
  SETTINGS_SCHEMA,
  contextConfigFrom,
  isExcludedName,
  parseStringList,
  resolveSettings,
  type PluginSettings,
} from "../src/settings-schema.ts";
import { DEFAULT_CONTEXT_CONFIG } from "../src/types.ts";

describe("settings-schema", () => {
  describe("defaults", () => {
    it("keeps every default equal to the value used before settings existed", () => {
      assert.deepEqual(resolveSettings(undefined, undefined), {
        modelMode: "composer",
        customModel: "",
        contextEnabled: true,
        contextMaxChars: 8000,
        contextMaxFileKb: 32,
        contextIncludeMentions: true,
        contextDocDirectories: ["doc", "docs"],
        contextExcludedKeywords: [
          ".env",
          ".git/",
          "key",
          "secret",
          "credential",
          "password",
          "token",
          "auth",
        ],
        sessionContextMessages: 6,
        sessionContextMaxChars: 6000,
        requestTimeoutSeconds: 120,
        logLevel: "warn",
        logFullContent: false,
        resultApplyMode: "manual",
      });
    });

    it("defines one schema entry per setting with title and description keys", () => {
      assert.deepEqual(
        SETTINGS_SCHEMA.map((def) => def.key),
        Object.keys(DEFAULT_SETTINGS),
      );
      const titleKeys = new Set<string>();
      const descriptionKeys = new Set<string>();
      for (const def of SETTINGS_SCHEMA) {
        assert.ok(def.titleKey.startsWith("settings."), `titleKey of ${def.key}`);
        assert.ok(def.descriptionKey.startsWith("settings."), `descriptionKey of ${def.key}`);
        titleKeys.add(def.titleKey);
        descriptionKeys.add(def.descriptionKey);
        if (def.label === "boolean") assert.equal(typeof def.default, "boolean");
        if (def.label === "number") assert.equal(typeof def.default, "number");
        if (def.label === "string-list") assert.ok(Array.isArray(def.default));
        if (def.label === "model-mode" || def.label === "model") {
          assert.equal(typeof def.default, "string");
        }
      }
      assert.equal(titleKeys.size, SETTINGS_SCHEMA.length);
      assert.equal(descriptionKeys.size, SETTINGS_SCHEMA.length);
    });

    it("gives every number setting a range that contains its default", () => {
      const numbers = SETTINGS_SCHEMA.filter((def) => def.label === "number");
      assert.equal(numbers.length, 5);
      for (const def of numbers) {
        assert.equal(typeof def.default, "number", `default of ${def.key}`);
        assert.equal(typeof def.min, "number", `min of ${def.key}`);
        assert.equal(typeof def.max, "number", `max of ${def.key}`);
        assert.ok(def.max! > def.min!, `range of ${def.key}`);
        assert.ok(
          (def.default as number) >= def.min! && (def.default as number) <= def.max!,
          `default of ${def.key} inside range`,
        );
      }
    });

    it("keeps the two pre-existing settings row ids", () => {
      const byKey = new Map(SETTINGS_SCHEMA.map((def) => [def.key, def]));
      assert.equal(byKey.get("modelMode")?.id, "prompt-optimizer.use-custom-model");
      assert.equal(byKey.get("customModel")?.id, "prompt-optimizer.custom-model");
    });

    it("groups the settings into model, project context, session context, request and advanced", () => {
      const groups = [...new Set(SETTINGS_SCHEMA.map((def) => def.group))];
      assert.deepEqual(groups, [
        "model",
        "projectContext",
        "sessionContext",
        "request",
        "advanced",
      ]);
    });
  });

  describe("resolveSettings", () => {
    it("lets the stored value win over the plugin option", () => {
      const settings = resolveSettings(
        { contextMaxChars: 5000, contextEnabled: false },
        { contextMaxChars: 9000, contextEnabled: true },
      );
      assert.equal(settings.contextMaxChars, 9000);
      assert.equal(settings.contextEnabled, true);
    });

    it("lets the plugin option override the default when nothing is stored", () => {
      const settings = resolveSettings({ contextMaxChars: 5000, contextEnabled: false }, undefined);
      assert.equal(settings.contextMaxChars, 5000);
      assert.equal(settings.contextEnabled, false);
    });

    it("clamps numbers to the lower bound of their range", () => {
      const settings = resolveSettings(
        {
          contextMaxChars: 100,
          contextMaxFileKb: 2,
          sessionContextMessages: -5,
          sessionContextMaxChars: 10,
          requestTimeoutSeconds: 1,
        },
        undefined,
      );
      assert.equal(settings.contextMaxChars, 1000);
      assert.equal(settings.contextMaxFileKb, 4);
      assert.equal(settings.sessionContextMessages, 0);
      assert.equal(settings.sessionContextMaxChars, 500);
      assert.equal(settings.requestTimeoutSeconds, 5);
    });

    it("clamps numbers to the upper bound of their range", () => {
      const settings = resolveSettings(
        {
          contextMaxChars: 999999,
          contextMaxFileKb: 5000,
          sessionContextMessages: 999,
          sessionContextMaxChars: 999999,
          requestTimeoutSeconds: 1000,
        },
        undefined,
      );
      assert.equal(settings.contextMaxChars, 50000);
      assert.equal(settings.contextMaxFileKb, 1024);
      assert.equal(settings.sessionContextMessages, 40);
      assert.equal(settings.sessionContextMaxChars, 50000);
      assert.equal(settings.requestTimeoutSeconds, 300);
    });

    it("accepts the legacy stored `mode` field as modelMode", () => {
      const settings = resolveSettings(undefined, {
        mode: "custom",
        customModel: "openai/gpt-4",
      });
      assert.equal(settings.modelMode, "custom");
      assert.equal(settings.customModel, "openai/gpt-4");
    });

    it("prefers modelMode over the legacy stored `mode` field", () => {
      const settings = resolveSettings(undefined, { mode: "custom", modelMode: "composer" });
      assert.equal(settings.modelMode, "composer");
    });

    it("accepts the legacy plugin option `model` as customModel", () => {
      const settings = resolveSettings({ model: "magpie/group/orchestrator" }, undefined);
      assert.equal(settings.customModel, "magpie/group/orchestrator");
    });

    it("ignores unknown option names such as `customModel` (the option name is `model`)", () => {
      const settings = resolveSettings({ customModel: "c/d", model: "a/b" }, undefined);
      assert.equal(settings.customModel, "a/b");
    });

    it("parses comma-separated string lists from options and stored values", () => {
      const settings = resolveSettings(
        { contextDocDirectories: " notes , , docs , notes " },
        { contextExcludedKeywords: "private, .env" },
      );
      assert.deepEqual(settings.contextDocDirectories, ["notes", "docs"]);
      assert.deepEqual(settings.contextExcludedKeywords, ["private", ".env"]);
    });

    it("ignores values of the wrong type", () => {
      const settings = resolveSettings(
        { contextMaxChars: "big", contextEnabled: "yes", customModel: 42, contextDocDirectories: 7 },
        undefined,
      );
      assert.equal(settings.contextMaxChars, 8000);
      assert.equal(settings.contextEnabled, true);
      assert.equal(settings.customModel, "");
      assert.deepEqual(settings.contextDocDirectories, ["doc", "docs"]);
    });

    it("treats unknown model modes as composer", () => {
      assert.equal(resolveSettings({ modelMode: "weird" }, undefined).modelMode, "composer");
    });

    it("falls back to defaults when older stored settings lack the new fields", () => {
      const settings = resolveSettings(undefined, {
        modelMode: "composer",
        contextMaxChars: 9000,
        // logLevel / logFullContent / resultApplyMode absent (pre-1.2 storage)
      });
      assert.equal(settings.logLevel, "warn");
      assert.equal(settings.logFullContent, false);
      assert.equal(settings.resultApplyMode, "manual");
      assert.equal(settings.contextMaxChars, 9000);
    });

    it("corrects invalid logLevel and resultApplyMode values to the default", () => {
      const settings = resolveSettings(
        { logLevel: "verbose", resultApplyMode: "instant" },
        { logLevel: 42, resultApplyMode: true },
      );
      assert.equal(settings.logLevel, "warn");
      assert.equal(settings.resultApplyMode, "manual");
    });

    it("accepts valid logLevel and resultApplyMode values", () => {
      const settings = resolveSettings(
        { logLevel: "debug", resultApplyMode: "auto", logFullContent: true },
        undefined,
      );
      assert.equal(settings.logLevel, "debug");
      assert.equal(settings.resultApplyMode, "auto");
      assert.equal(settings.logFullContent, true);
    });

    it("tolerates non-object stored values", () => {
      assert.deepEqual(resolveSettings(undefined, "garbage"), DEFAULT_SETTINGS);
      assert.deepEqual(resolveSettings(undefined, null), DEFAULT_SETTINGS);
      assert.deepEqual(resolveSettings(undefined, [1, 2]), DEFAULT_SETTINGS);
    });

    it("returns an independent copy of the default lists", () => {
      const first = resolveSettings(undefined, undefined);
      first.contextDocDirectories.push("extra");
      const second = resolveSettings(undefined, undefined);
      assert.deepEqual(second.contextDocDirectories, ["doc", "docs"]);
    });
  });

  describe("parseStringList", () => {
    it("trims, drops empty entries and de-duplicates while preserving order", () => {
      assert.deepEqual(parseStringList(" doc , , docs , doc , DOC "), ["doc", "docs", "DOC"]);
    });

    it("accepts an array", () => {
      assert.deepEqual(parseStringList(["b", " a ", "", "b"]), ["b", "a"]);
    });

    it("returns an empty list for empty or non-string values", () => {
      assert.deepEqual(parseStringList(""), []);
      assert.deepEqual(parseStringList(" , , "), []);
      assert.deepEqual(parseStringList(undefined), []);
      assert.deepEqual(parseStringList(42), []);
    });
  });

  describe("isExcludedName", () => {
    it("matches keywords case-insensitively as substrings", () => {
      assert.equal(isExcludedName("My-Secret.json", ["secret"]), true);
      assert.equal(isExcludedName(".git/config", [".git/"]), true);
      assert.equal(isExcludedName("src/main.ts", [".env", "key"]), false);
    });

    it("excludes nothing when the keyword list is empty", () => {
      assert.equal(isExcludedName("secret.key", []), false);
      assert.equal(isExcludedName(".env", []), false);
    });

    it("ignores empty keywords", () => {
      assert.equal(isExcludedName("readme.md", ["", "key"]), false);
    });
  });

  describe("contextConfigFrom", () => {
    it("derives the default context config from the default settings", () => {
      assert.deepEqual(contextConfigFrom(DEFAULT_SETTINGS), DEFAULT_CONTEXT_CONFIG);
    });

    it("maps KiB to bytes and copies the lists", () => {
      const settings: PluginSettings = {
        ...DEFAULT_SETTINGS,
        contextMaxFileKb: 8,
        contextDocDirectories: ["notes"],
        contextExcludedKeywords: ["private"],
      };
      const config = contextConfigFrom(settings);
      assert.equal(config.maxFileBytes, 8 * 1024);
      assert.deepEqual(config.docDirectories, ["notes"]);
      assert.deepEqual(config.excludedKeywords, ["private"]);
      config.docDirectories.push("other");
      assert.deepEqual(settings.contextDocDirectories, ["notes"]);
    });
  });
});
