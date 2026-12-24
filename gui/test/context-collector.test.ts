import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { isExcluded } from "../src/context-collector.ts";
import { EXCLUDED_PATTERNS } from "../src/types.ts";

describe("context-collector", () => {
  describe("isExcluded", () => {
    it("excludes .env files", () => {
      assert.ok(isExcluded(".env"));
      assert.ok(isExcluded(".env.local"));
      assert.ok(isExcluded(".env.production"));
    });

    it("excludes key files", () => {
      assert.ok(isExcluded("private.key"));
      assert.ok(isExcluded("api_key.txt"));
      assert.ok(isExcluded("ssh-key"));
    });

    it("excludes secret files", () => {
      assert.ok(isExcluded("secrets.json"));
      assert.ok(isExcluded("my-secret.yaml"));
    });

    it("excludes credential files", () => {
      assert.ok(isExcluded("credentials.json"));
      assert.ok(isExcluded("credentials.json"));
    });

    it("excludes password files", () => {
      assert.ok(isExcluded("passwords.txt"));
    });

    it("excludes token files", () => {
      assert.ok(isExcluded("auth-token.json"));
    });

    it("excludes .git directory files", () => {
      assert.ok(isExcluded(".git/config"));
    });

    it("allows normal source files", () => {
      assert.ok(!isExcluded("src/main.ts"));
      assert.ok(!isExcluded("README.md"));
      assert.ok(!isExcluded("package.json"));
      assert.ok(!isExcluded("AGENTS.md"));
    });

    it("allows config files that are not secrets", () => {
      assert.ok(!isExcluded("tsconfig.json"));
      assert.ok(!isExcluded(".gitignore"));
    });
  });

  describe("EXCLUDED_PATTERNS", () => {
    it("contains expected patterns", () => {
      assert.ok(EXCLUDED_PATTERNS.length >= 5);
      // Should match .env, .git, key, secret, credential, password, token, auth
      const patternSources = EXCLUDED_PATTERNS.map((p) => p.source);
      assert.ok(patternSources.some((s) => s.includes("env")));
      assert.ok(patternSources.some((s) => s.includes("key")));
      assert.ok(patternSources.some((s) => s.includes("secret")));
    });
  });
});