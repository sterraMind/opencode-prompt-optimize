import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { isExcluded, collectContext, formatContext, type WorkspaceFs } from "../src/context-collector.ts";
import { DEFAULT_CONTEXT_CONFIG } from "../src/types.ts";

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

    it("matches keywords case-insensitively as substrings", () => {
      assert.ok(isExcluded("My-SECRET-notes.md", ["secret"]));
      assert.ok(isExcluded("notes/PRIVATE.md", ["private"]));
      assert.ok(!isExcluded("notes/public.md", ["private"]));
    });

    it("excludes nothing when the keyword list is empty", () => {
      assert.ok(!isExcluded("secret.key", []));
      assert.ok(!isExcluded(".env", []));
    });

    it("ignores empty keywords", () => {
      assert.ok(!isExcluded("readme.md", ["", "key"]));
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

    it("reads markdown files from the configured doc directories sorted by name", async () => {
      const workspace = makeWorkspace({
        "C:/project/doc/b.md": "Doc B",
        "C:/project/doc/a.md": "Doc A",
        "C:/project/doc/notes.txt": "Not markdown",
        "C:/project/doc/secret-plan.md": "Secret plan",
        "C:/project/docs/guide.md": "Guide",
      });
      const ctx = await collectContext("C:/project", [], DEFAULT_CONTEXT_CONFIG, workspace);
      assert.deepEqual(Object.keys(ctx.docFiles ?? {}), [
        "doc/a.md",
        "doc/b.md",
        "docs/guide.md",
      ]);
      assert.equal(ctx.docFiles?.["doc/a.md"], "Doc A");
      assert.equal(ctx.docFiles?.["docs/guide.md"], "Guide");
      assert.equal(ctx.docFiles?.["doc/secret-plan.md"], undefined);

      const formatted = formatContext(ctx);
      assert.ok(formatted.includes("### doc/a.md\nDoc A"));
      assert.ok(formatted.includes("### docs/guide.md\nGuide"));
    });

    it("skips doc directories that do not exist", async () => {
      const workspace = makeWorkspace({ "C:/project/README.md": "Readme" });
      const ctx = await collectContext("C:/project", [], DEFAULT_CONTEXT_CONFIG, workspace);
      assert.deepEqual(ctx.docFiles ?? {}, {});
      assert.equal(ctx.readmes["README.md"], "Readme");
    });

    it("honors the configured per-file byte limit", async () => {
      const workspace = makeWorkspace({
        "C:/project/src/big.ts": "x".repeat(100),
        "C:/project/src/small.ts": "ok",
      });
      const config = { ...DEFAULT_CONTEXT_CONFIG, maxFileBytes: 50 };
      const ctx = await collectContext(
        "C:/project",
        ["src/big.ts", "src/small.ts"],
        config,
        workspace,
      );
      assert.equal(ctx.mentionedFiles["src/big.ts"], undefined);
      assert.equal(ctx.mentionedFiles["src/small.ts"], "ok");
    });

    it("uses the configured keyword list for exclusion", async () => {
      const workspace = makeWorkspace({
        "C:/project/src/private-notes.md": "private notes",
        "C:/project/src/main.ts": "export const x = 1;",
      });
      const config = { ...DEFAULT_CONTEXT_CONFIG, excludedKeywords: ["private"] };
      const ctx = await collectContext(
        "C:/project",
        ["src/private-notes.md", "src/main.ts"],
        config,
        workspace,
      );
      assert.equal(ctx.mentionedFiles["src/private-notes.md"], undefined);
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

    it("records file failures in the logger and still collects the rest", async () => {
      const workspace = makeWorkspace({
        "C:/project/AGENTS.md": "Be concise",
        "C:/project/src/small.ts": "ok",
      });
      const failing = {
        ...workspace,
        async ReadFileAsync(path: string) {
          const key = path.replace(/\\/g, "/").replace(/^\/+/, "");
          if (key === "C:/project/src/small.ts") {
            throw new Error("disk exploded");
          }
          return workspace.ReadFileAsync(path);
        },
      };
      const events: Array<{ level: string; event: string; meta?: Record<string, unknown> }> = [];
      const log = {
        error: (event: string, meta?: Record<string, unknown>) =>
          events.push({ level: "error", event, meta }),
        warn: (event: string, meta?: Record<string, unknown>) =>
          events.push({ level: "warn", event, meta }),
        info: () => {},
        debug: (event: string, meta?: Record<string, unknown>) =>
          events.push({ level: "debug", event, meta }),
        entries: () => [],
      };
      const ctx = await collectContext(
        "C:/project",
        ["src/small.ts"],
        DEFAULT_CONTEXT_CONFIG,
        failing,
        log,
      );
      // The read failure is logged with path and reason...
      const failure = events.find((e) => e.event === "context.readFileFailed");
      assert.ok(failure !== undefined, "read failure must be logged");
      assert.match(String(failure.meta?.error), /disk exploded/);
      assert.equal(failure.meta?.path, "C:/project/src/small.ts");
      // ...and collection continues: AGENTS.md is still read.
      assert.equal(ctx.agentsMd, "Be concise");
      assert.equal(ctx.mentionedFiles["src/small.ts"], undefined);
    });

    it("records oversized files as debug skips", async () => {
      const workspace = makeWorkspace({
        "C:/project/src/big.ts": "x".repeat(100),
      });
      const events: Array<{ level: string; event: string; meta?: Record<string, unknown> }> = [];
      const log = {
        error: () => {},
        warn: () => {},
        info: () => {},
        debug: (event: string, meta?: Record<string, unknown>) =>
          events.push({ level: "debug", event, meta }),
        entries: () => [],
      };
      const ctx = await collectContext(
        "C:/project",
        ["src/big.ts"],
        { ...DEFAULT_CONTEXT_CONFIG, maxFileBytes: 50 },
        workspace,
        log,
      );
      const skip = events.find(
        (e) => e.event === "context.fileSkipped" && e.meta?.reason === "tooLarge",
      );
      assert.ok(skip !== undefined, "oversized file must be logged");
      assert.equal(skip.meta?.path, "C:/project/src/big.ts");
      assert.equal(skip.meta?.maxFileBytes, 50);
      assert.equal(ctx.mentionedFiles["src/big.ts"], undefined);
    });
  });
});
