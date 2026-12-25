/**
 * Server plugin tests — context collection, model override and result rendering.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  collectServerContext,
  buildOptimizedText,
  renderOptimizedResult,
} from "../index.ts";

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
