import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { isExcluded, collectContext, formatContext, type WorkspaceFs } from "../src/context-collector.ts";
import { EXCLUDED_PATTERNS, DEFAULT_CONTEXT_CONFIG } from "../src/types.ts";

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

  describe("collectContext with host Workspace service", () => {
    function makeWorkspace(files: Record<string, string>): WorkspaceFs {
      const normalized: Record<string, string> = {};
      for (const [key, value] of Object.entries(files)) {
        normalized[key.replace(/\\/g, "/").replace(/^\/+/, "")] = value;
      }
      return {
        async StatAsync(path: string) {
          const key = path.replace(/\\/g, "/").replace(/^\/+/, "");
          const content = normalized[key];
          if (content === undefined) return { exists: false, isDir: false, size: 0 };
          return { exists: true, isDir: false, size: Buffer.byteLength(content, "utf-8") };
        },
        async ReadFileAsync(path: string) {
          const key = path.replace(/\\/g, "/").replace(/^\/+/, "");
          return { text: normalized[key] ?? null };
        },
        async ListDirAsync(path?: string) {
          const prefix = (path ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
          const names = new Set<string>();
          for (const key of Object.keys(normalized)) {
            const rel = prefix && key.startsWith(prefix + "/") ? key.slice(prefix.length + 1) : key;
            if (!rel.includes("/") && (!prefix || key.startsWith(prefix + "/"))) {
              names.add(rel);
            }
          }
          return [...names].map((name) => ({
            name,
            path: prefix ? `${prefix}/${name}` : name,
            isDir: false,
            size: Buffer.byteLength(normalized[name] ?? "", "utf-8"),
          }));
        },
      };
    }

    it("returns empty context without a Workspace service", async () => {
      const ctx = await collectContext("C:/project", ["src/main.ts"]);
      assert.deepEqual(ctx, { readmes: {}, topLevelEntries: [], mentionedFiles: {} });
    });

    it("reads AGENTS.md, README and mentioned files via the host service", async () => {
      const workspace = makeWorkspace({
        "C:/project/AGENTS.md": "Be concise",
        "C:/project/README.md": "Project readme",
        "C:/project/src/main.ts": "export const x = 1;",
      });
      const ctx = await collectContext("C:/project", ["src/main.ts"], DEFAULT_CONTEXT_CONFIG, workspace);
      assert.equal(ctx.agentsMd, "Be concise");
      assert.equal(ctx.readmes["README.md"], "Project readme");
      assert.equal(ctx.mentionedFiles["src/main.ts"], "export const x = 1;");
      assert.ok(ctx.topLevelEntries.includes("AGENTS.md"));
      assert.ok(ctx.topLevelEntries.includes("README.md"));
    });

    it("excludes sensitive mentioned files", async () => {
      const workspace = makeWorkspace({
        "C:/project/.env": "SECRET=1",
        "C:/project/src/main.ts": "export const x = 1;",
      });
      const ctx = await collectContext("C:/project", [".env", "src/main.ts"], DEFAULT_CONTEXT_CONFIG, workspace);
      assert.equal(ctx.mentionedFiles[".env"], undefined);
      assert.equal(ctx.mentionedFiles["src/main.ts"], "export const x = 1;");
    });

    it("formats collected context into sections", () => {
      const formatted = formatContext({
        agentsMd: "Rules",
        readmes: { "README.md": "Overview" },
        topLevelEntries: ["AGENTS.md", "README.md"],
        mentionedFiles: { "src/main.ts": "code" },
      });
      assert.ok(formatted.includes("### AGENTS.md\nRules"));
      assert.ok(formatted.includes("### README.md\nOverview"));
      assert.ok(formatted.includes("### Top-level entries\nAGENTS.md, README.md"));
      assert.ok(formatted.includes("### Mentioned: src/main.ts\ncode"));
    });
  });
});