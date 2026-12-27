/**
 * Server plugin tests — context collection, model override and result rendering.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import plugin, {
  collectServerContext,
  buildOptimizedText,
  renderOptimizedResult,
} from "../index.ts";
import { DEFAULT_SETTINGS } from "../src/settings-schema.ts";

async function withFixture(
  run: (dir: string) => Promise<void>,
): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "prompt-optimizer-server-"));
  try {
    await writeFile(join(dir, "AGENTS.md"), "Always run tests.");
    await writeFile(join(dir, "README.md"), "Fixture project.");
    await writeFile(join(dir, ".env"), "SECRET=do-not-read");
    await mkdir(join(dir, "doc"));
    await writeFile(join(dir, "doc", "architecture.md"), "Architecture notes.");
    await mkdir(join(dir, "src"));
    await writeFile(join(dir, "src", "main.ts"), "export const main = 1;");
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("collectServerContext includes AGENTS.md, README, architecture docs, structure and mentions", async () => {
  await withFixture(async (dir) => {
    const context = await collectServerContext(dir, ["src/main.ts"]);
    assert.match(context, /### AGENTS\.md\nAlways run tests\./);
    assert.match(context, /### README\.md\nFixture project\./);
    assert.match(context, /### Top-level entries\n/);
    assert.match(context, /doc/);
    assert.match(context, /### doc\/architecture\.md\nArchitecture notes\./);
    assert.match(context, /### Mentioned: src\/main\.ts\nexport const main = 1;/);
    assert.doesNotMatch(context, /SECRET=do-not-read/);
  });
});

test("collectServerContext honors settings: contextMaxChars collects more and contextEnabled false returns empty", async () => {
  const dir = await mkdtemp(join(tmpdir(), "prompt-optimizer-budget-"));
  try {
    await writeFile(join(dir, "AGENTS.md"), "Rules");
    await mkdir(join(dir, "docs"));
    await writeFile(join(dir, "docs", "guide.md"), "A".repeat(15000) + "TAIL-MARKER");

    const defaults = await collectServerContext(dir);
    const wide = await collectServerContext(dir, [], {
      ...DEFAULT_SETTINGS,
      contextMaxChars: 20000,
    });
    assert.ok(wide.length > defaults.length, "a larger budget must collect more characters");
    assert.ok(wide.includes("TAIL-MARKER"));
    assert.ok(!defaults.includes("TAIL-MARKER"));

    const disabled = await collectServerContext(dir, [], {
      ...DEFAULT_SETTINGS,
      contextEnabled: false,
    });
    assert.equal(disabled, "");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("buildOptimizedText reads project context and accepts a custom model option", async () => {
  await withFixture(async (dir) => {
    const result = await buildOptimizedText(
      "Add a health check endpoint",
      dir,
      { model: "magpie/group/orchestrator" },
    );
    assert.match(result.text, /## User Draft\nAdd a health check endpoint/);
    assert.match(result.text, /## Project Context/);
    assert.match(result.text, /Always run tests\./);
    assert.deepEqual(result.model, {
      providerID: "magpie",
      id: "group/orchestrator",
    });
  });
});

test("buildOptimizedText omits model when option is absent", async () => {
  await withFixture(async (dir) => {
    const result = await buildOptimizedText("Draft", dir);
    assert.equal(result.model, undefined);
  });
});

test("buildOptimizedText honors custom model mode and rejects invalid custom model", async () => {
  await withFixture(async (dir) => {
    const result = await buildOptimizedText("Draft", dir, {
      modelMode: "custom",
      model: "magpie/group/orchestrator",
    });
    assert.deepEqual(result.model, {
      providerID: "magpie",
      id: "group/orchestrator",
    });

    await assert.rejects(
      () => buildOptimizedText("Draft", dir, { modelMode: "custom" }),
      /custom model is invalid/,
    );
    await assert.rejects(
      () => buildOptimizedText("Draft", dir, { modelMode: "custom", model: "bad" }),
      /custom model is invalid/,
    );
    const composer = await buildOptimizedText("Draft", dir, {
      modelMode: "composer",
    });
    assert.equal(composer.model, undefined);
  });
});

interface OptimizeCommand {
  name: string;
  execute: (input: {
    sessionID: string;
    prompt: { text: string; files?: unknown[] };
    delivery?: unknown;
  }) => Promise<void>;
}

function fakeOptimizeContext(
  dir: string,
  sessionContext: (() => Promise<{ messages: unknown[] }>) | undefined,
) {
  const state: {
    commands: OptimizeCommand[];
    request?: { prompt: string; model?: unknown };
    reply?: Record<string, unknown>;
  } = { commands: [] };
  const ctx = {
    location: { directory: dir },
    options: {},
    command: {
      transform: async (callback: (editor: { add: (def: OptimizeCommand) => void }) => void) => {
        callback({
          add: (def) => {
            state.commands.push(def);
          },
        });
      },
    },
    experimental: {
      generate: {
        text: async (input: { prompt: string; model?: unknown }) => {
          state.request = input;
          return { text: "## Goal\nFixed" };
        },
      },
    },
    session: {
      get: async () => ({ location: { directory: dir } }),
      ...(sessionContext !== undefined ? { context: sessionContext } : {}),
      prompt: async (input: Record<string, unknown>) => {
        state.reply = input;
      },
    },
  };
  return { ctx, state };
}

test("/optimize includes recent session messages from ctx.session.context", async () => {
  await withFixture(async (dir) => {
    const { ctx, state } = fakeOptimizeContext(dir, async () => ({
      messages: [
        { role: "user", content: "The test fails" },
        { role: "assistant", content: "Let me check the test" },
      ],
    }));
    await plugin.setup(ctx as never);
    assert.equal(state.commands.length, 1);
    assert.equal(state.commands[0].name, "optimize");

    await state.commands[0].execute({
      sessionID: "ses-1",
      prompt: { text: "Fix the test above" },
      delivery: "steer",
    });

    const prompt = state.request?.prompt ?? "";
    assert.match(
      prompt,
      /## Recent Conversation\n\n\[user\] The test fails\n\n\[assistant\] Let me check the test/,
    );
    const sessionIndex = prompt.indexOf("## Recent Conversation");
    const contextIndex = prompt.indexOf("## Project Context");
    assert.ok(sessionIndex > 0, "session section must be present");
    assert.ok(contextIndex > sessionIndex, "session section sits before project context");
    assert.equal(state.reply?.text, "## Goal\nFixed");
  });
});

test("/optimize continues without session context when ctx.session.context fails or is missing", async () => {
  await withFixture(async (dir) => {
    const throwing = fakeOptimizeContext(dir, async () => {
      throw new Error("session store unavailable");
    });
    await plugin.setup(throwing.ctx as never);
    await throwing.state.commands[0].execute({
      sessionID: "ses-1",
      prompt: { text: "Fix the test" },
    });
    assert.ok(throwing.state.request !== undefined, "the model call must still run");
    assert.ok(!throwing.state.request!.prompt.includes("## Recent Conversation"));
    assert.equal(throwing.state.reply?.text, "## Goal\nFixed");

    const missing = fakeOptimizeContext(dir, undefined);
    await plugin.setup(missing.ctx as never);
    await missing.state.commands[0].execute({
      sessionID: "ses-1",
      prompt: { text: "Fix the test" },
    });
    assert.ok(missing.state.request !== undefined);
    assert.ok(!missing.state.request!.prompt.includes("## Recent Conversation"));
    assert.equal(missing.state.reply?.text, "## Goal\nFixed");
  });
});

test("renderOptimizedResult formats structured sections and falls back to raw text", () => {
  const structured = renderOptimizedResult(
    "## Goal\nBuild a thing\n## Constraints\n- Only HTML\n## Acceptance Criteria\n- Renders",
  );
  assert.equal(
    structured,
    "## Goal\nBuild a thing\n\n## Constraints\n- Only HTML\n\n## Acceptance Criteria\n- Renders",
  );

  const raw = "Plain paragraph without sections";
  assert.equal(renderOptimizedResult(raw), raw);
});
